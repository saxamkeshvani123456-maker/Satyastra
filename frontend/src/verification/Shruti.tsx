import { CheckOptions, plan } from './CheckOptions'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, AudioLines, Mic, Upload } from 'lucide-react'
import gsap from 'gsap'
import { ToolIdentity } from '../components/ToolPicker'
import { tools } from '../data/tools'
import { AudioPlayer, timecode } from './AudioPlayer'
import { Results } from './Results'
import { Analysis } from './Analysis'
import { WorkspaceMethod } from './WorkspaceMethod'
import { audioRules, loadAudioSample, type AudioReport } from './shrutiDemo'
import { useRecording } from './useRecording'
import { useVerification } from './useVerification'
import type { ReviewExtracted, Verify } from './types'

const steps=['Process audio','Transcribe speech','Extract factual claims','Discover evidence','Assess claims','Prepare report']
const maxMB=audioRules.maxBytes/(1024*1024)

export function Shruti({back,verify,reviewExtracted}:{back:()=>void;verify:Verify<File,AudioReport>;reviewExtracted:ReviewExtracted}) {
  const [upload,setUpload]=useState<{file:File;url:string}|null>(null)
  const [ready,setReady]=useState(false)
  const [duration,setDuration]=useState(0)
  const [notice,setNotice]=useState('')
  const [drag,setDrag]=useState(false)
  const [sampling,setSampling]=useState(false)
  const [hidden,setHidden]=useState(document.hidden)
  const root=useRef<HTMLElement>(null)
  const picker=useRef<HTMLInputElement>(null)
  const browse=useRef<HTMLButtonElement>(null)
  const sample=useRef<AbortController|null>(null)
  const objectUrl=useRef('')
  const {options,setOptions,state,submit,cancel,reset,retrySeconds}=useVerification(verify)
  const busy=state.phase==='loading'||state.phase==='submitting'
  function remove(){
    if(objectUrl.current)URL.revokeObjectURL(objectUrl.current)
    objectUrl.current=''
    setUpload(null);setReady(false);setDuration(0);setNotice('');reset()
  }
  function accept(file?:File){
    if(!file)return
    const extension=file.name.split('.').at(-1)?.toLowerCase() ?? ''
    if(!audioRules.extensions.includes(extension)||(!file.type.startsWith('audio/') && !['','application/octet-stream','video/webm','video/mp4'].includes(file.type))){
      setNotice('Choose an MP3, WAV, M4A, OGG, or WebM audio file.');return
    }
    if(!file.size||file.size>audioRules.maxBytes){setNotice('Choose a nonempty file up to '+maxMB+' MB.');return}
    remove()
    const url=URL.createObjectURL(file)
    objectUrl.current=url
    setUpload({file,url})
  }
  const recording=useRecording(accept,setNotice,audioRules.maxBytes,audioRules.maxSeconds)
  const tooLong=duration>audioRules.maxSeconds
  const capturing=recording.phase!=='idle'
  const locked=busy||capturing||sampling
  useEffect(()=>()=>{sample.current?.abort();if(objectUrl.current)URL.revokeObjectURL(objectUrl.current)},[])
  useEffect(()=>{
    const update=()=>setHidden(document.hidden)
    document.addEventListener('visibilitychange',update)
    return ()=>document.removeEventListener('visibilitychange',update)
  },[])
  useLayoutEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const scope=gsap.context(()=>{
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.vachan-reveal',{opacity:0,y:10,duration:.48,stagger:.06,clearProps:'opacity,transform'})
        .from('h1',{clipPath:'inset(0 0 100% 0)',duration:.56,clearProps:'clipPath'},.05)
        .from('.vachan-art .rotors',{scale:.78,duration:.82,clearProps:'scale'},.08)
        .from('.vachan-art .ribbons',{scaleX:.88,duration:.72,clearProps:'transform'},.1)
    },root)
    return ()=>scope.revert()
  },[])
  useLayoutEffect(()=>{if(state.phase==='success')root.current?.querySelector<HTMLElement>('#report-title')?.focus()},[state.phase])
  async function getSample(){
    if(sample.current)return
    const controller=new AbortController()
    sample.current=controller
    setSampling(true)
    try {const file=await loadAudioSample(controller.signal);if(!controller.signal.aborted)accept(file)}
    catch {if(!controller.signal.aborted)setNotice('The sample audio could not be loaded. Try again.')}
    finally {if(!controller.signal.aborted){sample.current=null;setSampling(false)}}
  }
  const retry=state.phase==='error'||state.phase==='cancelled'
  if(busy) return <Analysis mode="shruti" preview={upload?.file.name || 'Audio'} steps={plan(steps,options)} cancel={cancel} back={back} options={options}/>
  return <main ref={root} className="vachan shruti" data-dragging={drag} data-hidden={hidden}>
    <section className="vachan-body">
      <button className="back vachan-reveal" onClick={back}><ArrowLeft/>Verification tools</button>
      <div className="vachan-identity"><ToolIdentity tool={tools[2]}/></div>
      <h1 tabIndex={-1} className="vachan-reveal">Audio Verification</h1>
      {state.phase==='success'&&upload ? <Results report={state.report} mode="shruti" browserSeconds={state.browserSeconds}
        review={{text:state.report.transcript,onReview:reviewExtracted}}
        another={()=>{remove();requestAnimationFrame(()=>browse.current?.focus())}} edit={()=>{reset();requestAnimationFrame(()=>browse.current?.focus())}}
        source={<section className="shruti-source"><p>{state.report.original}</p>
          <p>Findings use the transcript shown here. Automatic transcription can mishear words or change a warning into a question. Compare it with the recording before relying on the findings.</p>
          <AudioPlayer {...upload} transcript={state.report.transcript} transcriptNote={state.report.transcriptNote} segments={state.report.segments}/></section>}/> : <>
        <p className="intro-note vachan-reveal">Upload or record speech to check the transcript for factual claims and scam patterns.</p>
        <div className="drishti-controls vachan-reveal">
          <div className="sound-tray" role="group" aria-label="Audio submission"
            onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect=locked?'none':'copy';if(!locked)setDrag(true)}}
            onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDrag(false)}}
            onDrop={event=>{event.preventDefault();setDrag(false);if(!locked)accept(event.dataTransfer.files[0])}}>
            {capturing ? <div className="capture">
              <p className="section-label" role="status">{{idle:'',requesting:'Waiting for microphone permission',recording:'Microphone recording',paused:'Recording paused',finishing:'Finishing recording'}[recording.phase]}</p>
              <strong className="capture-time">{timecode(recording.seconds)}</strong>
              <meter aria-label="Microphone level" min={0} max={1} value={recording.level}/>
              <div className="editor-actions">
                {['paused','recording'].includes(recording.phase)&&<>
                  <button onClick={recording.togglePause}>{recording.phase==='paused'?'Resume recording':'Pause recording'}</button>
                  <button onClick={recording.stop}>Stop recording</button>
                </>}
                <button onClick={recording.discard}>Discard recording</button>
              </div>
            </div> : upload ? <div className="sound-loaded">
              <div className="image-file"><strong>{upload.file.name}</strong><span>{(upload.file.size/1024).toFixed(1)} KB</span></div>
              <AudioPlayer key={upload.url} {...upload} onPlayable={setReady} onDuration={setDuration}/>
            </div> : <div className="sound-empty">
              <AudioLines aria-hidden="true"/><h2>{drag?'Release to add audio':'Drop an audio file here'}</h2>
              <p>MP3, WAV, M4A, OGG, or WebM · Up to {maxMB} MB · 3 minutes</p>
            </div>}
            <div className="editor-actions image-actions">
              <input ref={picker} type="file" hidden accept={audioRules.extensions.map(extension=>'.'+extension).join(',')} onChange={event=>{accept(event.target.files?.[0]);event.target.value=''}}/>
              <button ref={browse} disabled={locked} onClick={()=>picker.current?.click()}><Upload/>{upload?'Replace audio':'Browse files'}</button>
              {recording.supported&&<button disabled={locked} onClick={()=>void recording.start()}><Mic/>{upload?'Record again':'Record audio'}</button>}
              {upload&&<button disabled={locked} onClick={()=>{remove();browse.current?.focus()}}>Remove audio</button>}
            </div>
          </div>
          {!recording.supported&&<p className="demo-note">Microphone recording is unavailable in this browser. You can still upload audio.</p>}
          <button className="example-action" disabled={locked} onClick={()=>void getSample()}>Load sample recording <ArrowUpRight/></button>
          <div className="image-feedback" role="status">{sampling?'Loading sample…':notice || (state.phase==='error'?state.message:state.phase==='cancelled'?'Stopped waiting. Your audio is ready to retry.':'')}</div>
          <CheckOptions options={options} setOptions={setOptions} retrySeconds={retrySeconds} audio/>
          {tooLong&&<p role="status">Choose or record audio up to 3 minutes.</p>}
          <button className="start" disabled={!upload||!ready||locked||tooLong||retrySeconds>0} onClick={()=>{if(upload){root.current?.querySelector('audio')?.pause();void submit(upload.file)}}}>{retry?'Retry check':'Run analysis'}<span><ArrowUpRight/></span></button>
        </div>
      </>}
    </section>
    <WorkspaceMethod back={back} busy={busy||recording.phase==='recording'} position={2} steps={plan(steps,options)}
      mode={options.mode} description="Shruti turns speech into text and checks factual claims against source evidence."/>
  </main>
}
