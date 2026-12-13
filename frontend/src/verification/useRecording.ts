import { useEffect, useRef, useState } from 'react'

type Phase = 'idle' | 'requesting' | 'recording' | 'paused' | 'finishing'
type Session = {
  recorder:MediaRecorder; stream:MediaStream; context?:AudioContext; frame:number
  elapsed:number; started:number; chunks:Blob[]; bytes:number; cutoff:number
}

export function useRecording(accept:(file:File)=>void, notify:(message:string)=>void, limit:number, maxSeconds:number) {
  const [phase,setPhase] = useState<Phase>('idle')
  const [seconds,setSeconds] = useState(0)
  const [level,setLevel] = useState(0)
  const session = useRef<Session|null>(null)
  const pending = useRef<AbortController|null>(null)
  const supported = typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.MediaRecorder === 'function'
  function release(item:Session) {
    cancelAnimationFrame(item.frame)
    window.clearTimeout(item.cutoff)
    item.recorder.ondataavailable=null
    item.recorder.onstop=null
    item.recorder.onerror=null
    if(item.recorder.state!=='inactive') item.recorder.stop()
    item.stream.getTracks().forEach(track=>track.stop())
    void item.context?.close().catch(()=>{})
  }
  function discard() {
    pending.current?.abort(); pending.current=null
    if(session.current) release(session.current)
    session.current=null
    setPhase('idle');setLevel(0);setSeconds(0)
  }
  useEffect(()=>()=>{
    pending.current?.abort()
    if(session.current) release(session.current)
    session.current=null
  },[])
  async function start() {
    if(!supported || pending.current || session.current) return
    notify('')
    const request=new AbortController()
    pending.current=request
    setPhase('requesting')
    let stream:MediaStream|undefined
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(request.signal.aborted){stream.getTracks().forEach(track=>track.stop());return}
      const mimeType=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type))
      const recorder=new MediaRecorder(stream,mimeType?{mimeType}:undefined)
      const item:Session={recorder,stream,frame:0,elapsed:0,started:performance.now(),chunks:[],bytes:0,cutoff:0}
      session.current=item
      let analyser:AnalyserNode|undefined
      try {
        item.context=new AudioContext()
        analyser=item.context.createAnalyser()
        item.context.createMediaStreamSource(stream).connect(analyser)
        void item.context.resume().catch(()=>{})
      } catch { /* Recording can continue without an audio level meter. */ }
      const samples=new Float32Array(analyser?.fftSize ?? 0)
      let lastUpdate=0
      function tick(now:number) {
        const elapsed = item.elapsed + (recorder.state==='recording' ? now-item.started : 0)
        if (elapsed >= maxSeconds * 1000) { stop(); return }
        if(now-lastUpdate>=90){
          lastUpdate=now
          setSeconds(Math.floor(elapsed/1000))
          if(analyser && recorder.state==='recording'){
            analyser.getFloatTimeDomainData(samples)
            setLevel(Math.min(1,Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/samples.length)*3))
          }
        }
        item.frame=requestAnimationFrame(tick)
      }
      recorder.ondataavailable=event=>{
        item.bytes+=event.data.size
        if(item.bytes>limit){discard();notify('The recording exceeded the local file size limit. Try a shorter recording.');return}
        if(event.data.size) item.chunks.push(event.data)
      }
      recorder.onerror=()=>{discard();notify('Recording was interrupted. Check your microphone and try again.')}
      recorder.onstop=()=>{
        const type=recorder.mimeType.split(';')[0] || item.chunks[0]?.type || 'audio/webm'
        const extension=type==='audio/mp4'?'m4a':type.split('/')[1]
        const file=new File(item.chunks,'Shruti recording.'+extension,{type})
        release(item);session.current=null;setPhase('idle');setLevel(0)
        if(file.size) accept(file)
        else notify('The recording was empty. Try again.')
      }
      recorder.start(250)
      // Leave one recorder timeslice for container padding at the end.
      item.cutoff=window.setTimeout(stop,maxSeconds*1000-250)
      item.frame=requestAnimationFrame(tick)
      setSeconds(0); setPhase('recording')
    } catch(error) {
      stream?.getTracks().forEach(track=>track.stop())
      if(!request.signal.aborted){
        discard()
        const name=error instanceof DOMException?error.name:''
        notify(name==='NotAllowedError'?'Microphone permission was denied. Allow access in your browser or browse for audio.':
          name==='NotFoundError'||name==='NotReadableError'?'No microphone is available. Connect a microphone or browse for audio.':'Recording could not start. Browse for a file or try again.')
      }
    } finally {if(pending.current===request)pending.current=null}
  }
  function togglePause() {
    const item=session.current
    if(!item) return
    if(item.recorder.state==='recording'){
      item.elapsed+=performance.now()-item.started
      window.clearTimeout(item.cutoff)
      item.recorder.pause();setPhase('paused');setLevel(0)
    } else if(item.recorder.state==='paused'){
      item.started=performance.now();item.recorder.resume();setPhase('recording')
      item.cutoff=window.setTimeout(stop,Math.max(0,maxSeconds*1000-250-item.elapsed))
    }
  }
  function stop(){
    const recorder=session.current?.recorder
    if(!recorder || recorder.state==='inactive') return
    window.clearTimeout(session.current?.cutoff)
    setPhase('finishing');recorder.stop()
    session.current?.stream.getTracks().forEach(track=>track.stop())
  }
  return {phase,seconds,level,supported,start,stop,togglePause,discard}
}
