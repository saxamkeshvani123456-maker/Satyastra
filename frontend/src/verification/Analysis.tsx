import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import gsap from 'gsap'
import { Instrument } from '../components/Instrument'
import { ToolIdentity } from '../components/ToolPicker'
import { tools } from '../data/tools'
import type { Options } from './types'
import { modeLabels } from './CheckOptions'
import type { Tool } from '../data/tools'

const traces:Record<Tool['id'],string>={
  vachan:'M53 171h92m-92 12h70m-70 12h46',
  drishti:'M57 167v-13h16m58 0h16v13m0 25v14h-16m-58 0H57v-14',
  shruti:'M53 180h12l6-8 7 16 8-30 8 40 8-24 7 11 7-5h26',
  granth:'M54 164h79v37H54zm7-8h79v37m-72-45h79v37',
  sutra:'M51 197c33 0 25-35 58-35h38m-96 14h22c28 0 24 23 46 23h28',
}
export function Analysis({mode,preview,steps,cancel,back,options}:{
  mode:Tool['id'];preview:string;steps:string[];cancel:()=>void;back:()=>void;options:Options
}) {
  const [elapsed,setElapsed]=useState(0)
  useEffect(()=>{
    const started=Date.now()
    const timer=window.setInterval(()=>setElapsed(Math.floor((Date.now()-started)/1000)),1000)
    return ()=>window.clearInterval(timer)
  },[])
  const root=useRef<HTMLElement>(null)
  const heading=useRef<HTMLHeadingElement>(null)
  const tool=tools.find(item=>item.id===mode)!
  const [hidden,setHidden]=useState(document.hidden)
  useEffect(()=>{
    function update(){setHidden(document.hidden)}
    document.addEventListener('visibilitychange',update)
    return ()=>document.removeEventListener('visibilitychange',update)
  },[])
  useLayoutEffect(()=>{
    heading.current?.focus({preventScroll:true})
    window.scrollTo(0,0)
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const context=gsap.context(()=>{
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.analysis-copy h1',{clipPath:'inset(0 0 100% 0)',y:9,duration:.48},0)
        .from('.analysis-reveal',{opacity:0,y:8,stagger:.07,duration:.45},.06)
        .from('.analysis-core .rotors',{scale:.77,duration:.85},.04)
        .from('.analysis-core .ribbons',{skewY:4,duration:.74},.02)
    },root)
    return ()=>context.revert()
  },[])
  return <main ref={root} className="vachan verification-analysis" data-mode={mode} data-hidden={hidden}>
    <section className="analysis-copy">
      <button className="back" onClick={back}><ArrowLeft/>Verification tools</button>
      <div className="vachan-identity"><ToolIdentity tool={tool}/></div>
      <h1 ref={heading} tabIndex={-1}>Analysis in progress</h1>
      <p role="status" className="analysis-reveal">{modeLabels[options.mode]}{options.mode!=='scam'&&' · '+options.depth+' check'} · {elapsed}s</p>
      <div className="analysis-submission analysis-reveal"><span className="section-label">Submitted input</span><p>{preview}</p></div>
      <div className="analysis-actions analysis-reveal"><button className="back" onClick={cancel}>Stop waiting</button></div>
    </section>
    <aside className="analysis-instrument">
      <div className="vachan-art analysis-core" aria-hidden="true">
        <Instrument expanded={false} position={tools.indexOf(tool)}/>
        <svg className="analysis-trace" viewBox="0 0 200 250"><path pathLength="1" d={traces[mode]}/></svg>
      </div>
      <section className="analysis-plan analysis-reveal" aria-label="Verification pipeline">
        <h2>Verification pipeline</h2><p>Stopping the wait leaves any running server work to finish.</p>
        <ol>{steps.map(step=><li key={step}>{step}</li>)}</ol>
      </section>
    </aside>
  </main>
}
