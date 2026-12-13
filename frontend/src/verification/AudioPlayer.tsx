import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'

export function timecode(seconds:number) {
  const total=Number.isFinite(seconds)?Math.max(0,Math.floor(seconds)):0
  return Math.floor(total/60)+':'+String(total%60).padStart(2,'0')
}

export function AudioPlayer({file,url,segments,transcript,transcriptNote,onPlayable,onDuration}:{
  file:File;url:string;segments?:{start:number;end:number;text:string}[];transcript?:string;transcriptNote?:string;onPlayable?:(ready:boolean)=>void;onDuration?:(seconds:number)=>void
}) {
  const audio=useRef<HTMLAudioElement>(null)
  const [duration,setDuration]=useState(0)
  const [current,setCurrent]=useState(0)
  const [playing,setPlaying]=useState(false)
  const [volume,setVolume]=useState(1)
  const [muted,setMuted]=useState(false)
  const [rate,setRate]=useState(1)
  const [peaks,setPeaks]=useState<number[]>([])
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!window.AudioContext) return
    let disposed=false
    let context:AudioContext|undefined
    async function decode(){
      try {
        const data=await file.arrayBuffer()
        if(disposed)return
        // Decode a lower-rate copy for the overview only. The audio element plays the original.
        context=new AudioContext({sampleRate:12000})
        const buffer=await context.decodeAudioData(data)
        if(disposed)return
        const bins=96
        const samples=buffer.getChannelData(0)
        const values=Array.from({length:bins},(_,i)=>{
          const start=Math.floor(samples.length*i/bins), end=Math.floor(samples.length*(i+1)/bins)
          let peak=0
          for(let j=start;j<end;j++) peak=Math.max(peak,Math.abs(samples[j]))
          return peak
        })
        setPeaks(values)
        setDuration(seconds=>seconds||buffer.duration)
      } catch { /* Browser-native playback can work without decoded waveform data. */ }
      finally {if(context?.state!=='closed') void context?.close().catch(()=>{})}
    }
    void decode()
    return ()=>{disposed=true;if(context?.state!=='closed')void context?.close().catch(()=>{})}
  },[file])
  useEffect(()=>{if(duration)onDuration?.(duration)},[duration,onDuration])
  useEffect(()=>{
    if(!playing)return
    let frame=0
    let last=0
    function tick(now:number){
      if(now-last>40 && audio.current){setCurrent(audio.current.currentTime);last=now}
      frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(frame)
  },[playing])
  const seek=(value:number)=>{if(audio.current&&duration){audio.current.currentTime=value;setCurrent(value)}}
  async function play(){
    try {await audio.current?.play();setError('')}
    catch {setError('Playback could not start. Try another file or press Play again.')}
  }
  const progress=duration?Math.min(1,current/duration):0
  return <div className="audio-player">
    <audio ref={audio} src={url} preload="metadata"
      onLoadedMetadata={event=>{if(Number.isFinite(event.currentTarget.duration))setDuration(event.currentTarget.duration);onPlayable?.(true)}}
      onDurationChange={event=>{if(Number.isFinite(event.currentTarget.duration))setDuration(event.currentTarget.duration)}}
      onCanPlay={()=>onPlayable?.(true)}
      onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)}
      onTimeUpdate={event=>setCurrent(event.currentTarget.currentTime)}
      onError={()=>{setError('This browser could not play the audio. Try another format.');onPlayable?.(false)}}/>
    <div className="wave-seek">
      {peaks.length>0 && <svg aria-hidden="true" viewBox="0 0 384 72" preserveAspectRatio="none">{peaks.map((peak,index)=>{
        const half=Math.max(1,peak*33)
        return <line key={index} x1={index*4+2} x2={index*4+2} y1={36-half} y2={36+half} opacity={index/peaks.length<=progress?.95:.35}/>
      })}</svg>}
      <input type="range" aria-label="Seek audio" aria-valuetext={timecode(current)} min={0} max={duration||1} value={Math.min(current,duration)} step={.01} disabled={!duration} onChange={event=>seek(event.target.valueAsNumber)}/>
    </div>
    <div className="audio-controls">
      <button className="audio-round" aria-label={playing?'Pause':'Play'} onClick={()=>playing?audio.current?.pause():void play()}>{playing?<Pause/>:<Play/>}</button>
      <button className="audio-round" aria-label="Replay" onClick={()=>{if(audio.current)audio.current.currentTime=0;void play()}}><RotateCcw/></button>
      <span className="audio-time">{timecode(current)} / {duration?timecode(duration):'—'}</span>
      <button className="audio-round" aria-label={muted?'Unmute':'Mute'} onClick={()=>{if(audio.current)audio.current.muted=!muted;setMuted(!muted)}}>{muted?<VolumeX/>:<Volume2/>}</button>
      <input aria-label="Volume" type="range" min={0} max={1} step={.05} value={volume} onChange={event=>{if(audio.current)audio.current.volume=event.target.valueAsNumber;setVolume(event.target.valueAsNumber)}}/>
      <select aria-label="Playback speed" value={rate} onChange={event=>{const value=Number(event.target.value);if(audio.current)audio.current.playbackRate=value;setRate(value)}}>
        {[.75,1,1.25,1.5].map(value=><option key={value} value={value}>{value}×</option>)}
      </select>
    </div>
    {error&&<p role="alert">{error}</p>}
    {transcript!==undefined&&(transcript ? <Transcript text={transcript} segments={segments} current={current} seek={seek}/> :
      <p>{transcriptNote || 'No transcript was returned. Try a clearer recording with audible speech.'}</p>)}
  </div>
}

function Transcript({text,segments,current,seek}:{text:string;segments?:{start:number;end:number;text:string}[];current:number;seek:(value:number)=>void}){
  const [notice,setNotice]=useState('')
  return <details className="transcript" open={text.length<700}>
    <summary>Transcript</summary>
    {segments?.length ? segments.map((segment,index)=><p key={index} dir="auto" className={current>=segment.start&&current<segment.end?'spoken':''}>
      <button className="back" onClick={()=>seek(segment.start)}>{timecode(segment.start)}</button> {segment.text}
    </p>) : <p dir="auto">{text}</p>}
    <button className="back" onClick={async()=>{try{await navigator.clipboard.writeText(text);setNotice('Transcript copied.')}catch{setNotice('Clipboard unavailable. Select and copy the transcript above.')}}}>Copy transcript</button>
    {notice&&<p role="status">{notice}</p>}
  </details>
}
