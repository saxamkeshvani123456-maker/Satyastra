import { useLayoutEffect, useRef, useState } from 'react'
import { Check, CircleHelp, Minus, X } from 'lucide-react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { Instrument } from '../components/Instrument'
import { tools } from '../data/tools'
import { Editorial, EditorialClose, EditorialHero, goToSection } from './Editorial'
import type { Navigate } from './navigation'

const stages=[
  {title:'Content submission', description:'Choose the instrument that fits your source. You can submit text, an image, an audio recording, a PDF or a website address.'},
  {title:'Content extraction', description:'Submitted text can be read directly. Images use optical character recognition, audio is transcribed, and PDF or webpage content is extracted when it can be read.'},
  {title:'Claim identification',description:'Identify specific factual statements in the text. Each claim needs enough surrounding context to preserve its meaning.'},
  {title:'Evidence discovery',description:'Look for sources that directly address each claim. Inspect the origin, relevance and context of the evidence.'},
  {title:'Claim assessment',description:'Consider whether the sources support or contradict the statement and where uncertainty remains. A claim can contain parts that have different levels of support.'},
  {title:'Verification report',description:'Present a verdict and explanation for each assessed claim, alongside its available sources, confidence category and limitations.'},
]

const verdicts=[
  {name:'Supported', icon:Check, text:'Available evidence supports the factual claim.'},
  {name:'Contradicted', icon:X, text:'Available evidence challenges the factual claim.'},
  {name:'Mixed', icon:Minus, text:'Some parts are supported while others are contradicted, or the available sources disagree.'},
  {name:'Insufficient Evidence', icon:CircleHelp, text:'The available sources do not adequately resolve the claim.'},
]

const technology=[
  ['Extraction','Tesseract reads English image text and supports Hindi with the Hindi language data installed. Whisper can transcribe Hindi, English or automatically detected speech. PyMuPDF reads selectable PDF text. Trafilatura or Beautiful Soup extract article text.'],
  ['Scam screening','Local rules distinguish direct requests from quoted warnings and flag suspicious links.'],
  ['Discovery','Tavily finds relevant sources for individual claims.'],
  ['Assessment','Gemini helps identify claims in context and assess them against retrieved evidence. Optional local language inference (NLI) compares selected passages with claims when enabled on the server.'],
]
const extraction=['Vachan uses the submitted text.','Drishti reads image text with OCR.','Shruti transcribes speech.','Granth extracts PDF text.','Sutra extracts article content.']

function Pipeline(){
  const [active,setActive]=useState(0)
  const region=useRef<HTMLDivElement>(null)
  const items=useRef<(HTMLElement|null)[]>([])
  useLayoutEffect(()=>{
    const scope=gsap.context(()=>{
      items.current.forEach((element,index)=>{
        if(element)ScrollTrigger.create({trigger:element,start:'top 50%',end:'bottom 50%',
          onEnter:()=>setActive(index),onEnterBack:()=>setActive(index)})
      })
    },region)
    return ()=>scope.revert()
  },[])
  return <section className="pipeline-section" id="pipeline" tabIndex={-1} aria-labelledby="pipeline-heading" data-editorial-reveal>
    <p className="section-label">Workflow</p><h2 id="pipeline-heading">The verification pipeline.</h2>
    <p className="editorial-lead">Fact-check investigates claims against published evidence. Scam-check screens for warning signs with local rules. Combined presents both findings. Quick prioritizes up to three claims, while Deep investigates up to ten and can make follow-up searches.</p>
    <div ref={region} className="pipeline-layout">
      <aside className="pipeline-guide">
        <div className="pipeline-art" data-stage={active} aria-hidden="true">
          <Instrument expanded={false} position={active} shared={false}/>
          <svg viewBox="0 0 400 220" className="pipeline-trace"><path pathLength="1" d="M0 190C85 190 115 160 156 121S280 65 400 64"/></svg>
        </div>
        <nav aria-label="Pipeline stages">{stages.map((stage,index)=><button key={stage.title}
          aria-current={index===active?'step':undefined} onClick={()=>{setActive(index);goToSection(items.current[index],'center')}}>
          <span>{String(index+1).padStart(2,'0')}</span>{stage.title}</button>)}</nav>
      </aside>
      <div className="pipeline-stages">{stages.map((stage,index)=><section key={stage.title} ref={element=>{items.current[index]=element}} tabIndex={-1} className="pipeline-step">
        <span className="step-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
        <h3>{stage.title}</h3><p>{stage.description}</p>
        {index===0&&<ul className="pipeline-inputs">{tools.map(item=><li key={item.id}><item.icon aria-hidden="true"/>{item.name}</li>)}</ul>}
        {index===1&&<ul className="extraction-list">{extraction.map(item=><li key={item}>{item}</li>)}</ul>}
      </section>)}</div>
    </div>
  </section>
}

export function Methodology({navigate}:{navigate:Navigate}){
  const [verdict,select]=useState(0)
  const illustrated=verdicts[verdict]
  return <Editorial kind="methodology">
    <EditorialHero label="Methodology" title="From information to evidence." position={2} jump={()=>goToSection(document.getElementById('pipeline'))}>
      Follow submitted content as it becomes factual claims, source evidence and a report you can inspect.
    </EditorialHero>
    <Pipeline/>
    <section className="verdict-editorial" data-editorial-reveal>
      <p className="section-label">Reading a report</p><h2>What each verdict tells you.</h2>
      <div className="verdict-buttons" role="group" aria-label="Explore verdicts">{verdicts.map((item,index)=><button key={item.name}
        aria-pressed={index===verdict} aria-controls="verdict-explanation" onClick={()=>select(index)}>
        <item.icon aria-hidden="true"/>{item.name}</button>)}</div>
      <div className="verdict-paper" id="verdict-explanation" aria-live="polite"><div key={illustrated.name} className="showcase-content">
        <h3>{illustrated.name}</h3><p>{illustrated.text}</p></div></div>
      <p className="editorial-lead">Low, Medium and High are qualitative confidence categories. They express how strongly the available material supports the assessment. Any assessment can be mistaken.</p>
    </section>
    <section className="editorial-chapter" data-editorial-reveal>
      <p className="section-label">Technical approach</p>
      <div><h2>Tools with distinct roles.</h2><p>The Python pipeline runs extraction and scam rules locally. Online fact checks send text to Gemini and queries to Tavily.</p>
        <dl className="architecture-list">{technology.map(([label,detail])=><div key={label}><dt>{label}</dt><dd>{detail}</dd></div>)}</dl></div>
    </section>
    <section className="editorial-chapter" data-editorial-reveal>
      <p className="section-label">Limitations</p>
      <div><h2>What a report can tell you.</h2>
        <p>OCR and transcription can misread content. Scanned pages can be unreadable, and some websites restrict access. Sources can change, evidence can be incomplete, and context can change the interpretation of a claim.</p>
        <p>Fact-check evaluates the claims it can extract. Scam-check scores observed patterns and distinguishes quoted warnings from active requests. Confirm sender identity and media authenticity independently.</p>
        <p>Review the exact contents of a summary or full report before copying or downloading it. Full reports can include the submitted material, extracted text and cited passages.</p></div>
    </section>
    <EditorialClose navigate={navigate} title="Bring your own source."/>
  </Editorial>
}
