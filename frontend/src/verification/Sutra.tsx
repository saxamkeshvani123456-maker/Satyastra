import { CheckOptions, plan } from './CheckOptions'
import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Clipboard, Globe, RotateCcw } from 'lucide-react'
import gsap from 'gsap'
import { ToolIdentity } from '../components/ToolPicker'
import { tools } from '../data/tools'
import { Results } from './Results'
import { Analysis } from './Analysis'
import { WebsitePreview } from './WebsitePreview'
import { WorkspaceMethod } from './WorkspaceMethod'
import { useVerification } from './useVerification'
import { parseWebsite, safeWebLink } from './websiteUrl'
import { sampleUrl, type WebsiteReport } from './sutraDemo'
import type { Verify } from './types'

const steps=['Submit URL','Retrieve website content','Extract article','Identify factual claims','Discover evidence','Assess claims','Prepare report']

export function Sutra({draft,change,back,verify}:{
  draft:string;change:(value:string)=>void;back:()=>void;verify:Verify<{original:string;url:string},WebsiteReport>
}) {
  const {options,setOptions,state,submit,cancel,reset}=useVerification(verify)
  const [notice,setNotice]=useState('')
  const [focused,setFocused]=useState(false)
  const [passage,setPassage]=useState<string|null>(null)
  const root=useRef<HTMLElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const parsed=parseWebsite(draft)
  const valid=parsed && 'url' in parsed ? parsed : null
  const invalid=parsed && 'error' in parsed ? parsed.error : ''
  const busy=state.phase==='loading'||state.phase==='submitting'
  const retry=state.phase==='cancelled'||state.phase==='error'
  const report=state.phase==='success'?state.report:null
  useLayoutEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const context=gsap.context(()=>{
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.vachan-reveal',{opacity:0,y:9,duration:.48,stagger:.06,clearProps:'opacity,transform'})
        .from('h1',{clipPath:'inset(0 0 100% 0)',duration:.56,clearProps:'clipPath'},0)
        .from('.vachan-art .rotors',{scale:.77,duration:.86,clearProps:'scale'},.05)
        .from('.vachan-art .ribbons',{skewY:4,scaleX:.94,duration:.77,clearProps:'transform'},.08)
    },root)
    return ()=>context.revert()
  },[])
  useLayoutEffect(()=>{if(report)root.current?.querySelector<HTMLElement>('#report-title')?.focus()},[report])
  useLayoutEffect(()=>{if(passage)document.getElementById('article-'+passage)?.focus()},[passage])
  function update(value:string){
    change(value);setNotice('');reset();setPassage(null)
  }
  async function paste(){
    try {const text=await navigator.clipboard.readText();if(text.trim())update(text.trim());else setNotice('The clipboard contains no URL.')}
    catch {setNotice('Clipboard access is unavailable. Paste into the URL field directly.')}
    finally {input.current?.focus()}
  }
  function showPassage(id:string){
    if(!report?.article?.passages?.some(item=>item.id===id))return
    if(passage===id)document.getElementById('article-'+id)?.focus()
    else setPassage(id)
  }
  if(busy) return <Analysis mode="sutra" preview={valid?.original || draft} steps={plan(steps,options,true)} cancel={cancel} back={back} options={options}/>
  return <main ref={root} className="vachan sutra" data-active={Boolean(valid)||focused||busy} data-busy={busy}>
    <section className="vachan-body">
      <button className="back vachan-reveal" onClick={back}><ArrowLeft/>Verification tools</button>
      <div className="vachan-identity"><ToolIdentity tool={tools[4]}/></div>
      <h1 tabIndex={-1} className="vachan-reveal">Website and<br/>URL Verification</h1>
      {report ? <WebsitePreview report={report} activePassage={passage}/> : <>
        <p className="intro-note vachan-reveal">Enter a public article to verify its claims, or choose Scam-check to inspect just the address.</p>
        <form className="vachan-reveal" onSubmit={event=>{event.preventDefault();if(valid&&!busy)void submit({original:valid.original,url:valid.url.href})}}>
          <div className="editor-frame sutra-sheet">
            <div className="editor-bar"><label htmlFor="website-url">Website address</label>
              <div className="editor-actions">
                <button type="button" disabled={busy} onClick={()=>void paste()}><Clipboard/>Paste</button>
                <button type="button" disabled={!draft||busy} onClick={()=>{update('');input.current?.focus()}}><RotateCcw/>Clear</button>
              </div>
            </div>
            <div className="sutra-field"><Globe aria-hidden="true"/><input id="website-url" ref={input} type="text" inputMode="url" spellCheck={false} autoCapitalize="none" autoComplete="off"
              placeholder="example.org/article" value={draft} readOnly={busy} aria-invalid={invalid?true:undefined} aria-describedby="sutra-feedback sutra-domain"
              onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} onChange={event=>update(event.target.value)}/></div>
            <div className="editor-bar editor-footer">
              <button type="button" className="example-action" disabled={busy} onClick={()=>{update(sampleUrl);input.current?.focus()}}>Insert example URL <ArrowUpRight/></button>
            </div>
          </div>
          <div id="sutra-domain" className="sutra-domain">{valid&&<div key={valid.url.hostname}><span className="section-label">Domain</span><strong>{valid.url.hostname}</strong></div>}</div>
          <div id="sutra-feedback" className="image-feedback" role="status">{invalid||notice||(state.phase==='error'?state.message:state.phase==='cancelled'?'Stopped waiting. The URL is ready to retry.':'')}</div>
          <CheckOptions options={options} setOptions={setOptions} website/>
          <button className="start" disabled={!valid}>{retry?'Retry check':'Run analysis'}<span><ArrowUpRight/></span></button>
        </form>
      </>}
    </section>
    {report ? <div className="document-report"><Results report={report} mode="sutra" another={()=>{update('');requestAnimationFrame(()=>input.current?.focus())}} edit={()=>{reset();setPassage(null);requestAnimationFrame(()=>input.current?.focus())}}
      source={<p>{report.article ? "Findings apply to the extracted article." : "Address screening only."}</p>}
      claimReference={index=>report.claims[index].passageIds?.filter(id=>report.article?.passages?.some(item=>item.id===id)).map((id,position,ids)=>
        <button className="back" key={id} onClick={()=>showPassage(id)}>Read article passage{ids.length>1?' '+(position+1):''}</button>)}
      extraMarkdown={['## Article',report.article?.headline||report.article?.pageTitle||'Website content',
        safeWebLink(report.url)?.href,
        report.article?.author,report.article?.published,report.article?.description,
        report.article?.content||report.article?.passages?.map(item=>item.text).join('\n\n')||'Article text unavailable.'].filter((value):value is string=>typeof value==='string')}/>
    </div> : <div className="sutra-method">
      <svg className="source-trace" viewBox="0 0 480 230" aria-hidden="true">
        <path pathLength="1" d="M0 170C146 170 132 68 278 109S369 175 480 130M15 196C195 201 174 129 278 109S391 79 458 40"/>
        <circle cx="278" cy="109" r="3.2"/>
      </svg>
      <WorkspaceMethod back={back} busy={busy} position={focused?3:4} steps={plan(steps,options,true)}
        mode={options.mode} description="Sutra retrieves article text and checks individual claims against relevant source evidence."/>
    </div>}
  </main>
}
