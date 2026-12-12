import { ArrowUpRight, Check, CircleHelp, Minus, X } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import type { Tool } from '../data/tools'
import type { Claim, Evidence, Report, Verdict } from './types'
import { downloadReport, makeMarkdown } from './reportExport'
import { safeWebLink } from './websiteUrl'
import { ScamFindings } from './ScamFindings'
import { modeLabels } from './CheckOptions'
import emblem from '../assets/branding/emblem.svg'

const verdicts = {
  Supported:{Icon:Check,description:'Available evidence supports the claim.'},
  Contradicted:{Icon:X,description:'Available evidence contradicts the claim.'},
  Mixed:{Icon:Minus,description:'Evidence supports some aspects and challenges others.'},
  'Insufficient Evidence':{Icon:CircleHelp,description:'Available evidence does not resolve the claim.'},
}
const verdictOrder=Object.keys(verdicts) as Verdict[]
const confidenceLabel=(value:Claim['confidence'])=>value==='Moderate'?'Medium':value

function VerdictLabel({claim}:{claim:Claim}) {
  const {Icon,description}=verdicts[claim.verdict]
  return <span className="verdict" title={description}><Icon aria-hidden="true"/>
    <strong>{claim.verdict}</strong>{claim.confidence&&<span> · {confidenceLabel(claim.confidence)} confidence</span>}
  </span>
}

function EvidenceInspector({evidence,copy}:{evidence:Evidence[];copy:(value:string,label:string)=>void}) {
  const [selected,select]=useState(0)
  const [filter,setFilter]=useState('')
  const relationships=[...new Set(evidence.map(source=>source.relationship).filter(Boolean))]
  const available=evidence.filter(source=>!filter||source.relationship===filter)
  const source=available[selected]
  if(!source)return <p>No sources were supplied for this claim.</p>
  const url=safeWebLink(source.url)
  return <div className="claim-evidence">
    <h4>Evidence for this claim</h4>
    {relationships.length>1&&<label>Relationship <select value={filter} onChange={event=>{setFilter(event.target.value);select(0)}}>
      <option value="">All sources</option>{relationships.map(value=><option key={value} value={value}>{value}</option>)}
    </select></label>}
    {available.length>1&&<ul className="evidence-sources">{available.map((item,index)=>
      <li key={index}><button aria-pressed={index===selected} onClick={()=>select(index)}>{item.title}{item.relationship?' · '+item.relationship:''}</button></li>)}</ul>}
    <details key={source.url+selected} open className="evidence-excerpt">
      <summary>{source.title}</summary>
      <div className="evidence-meta">{[source.relationship,url?.hostname,source.published].filter(Boolean).join(' · ')}</div>
      <blockquote>{source.excerpt}</blockquote>
      {source.relevance&&<p>{source.relevance}</p>}
      <div className="editor-actions">
        {url&&<a href={url.href} target="_blank" rel="noopener noreferrer">Open source <ArrowUpRight aria-hidden="true"/></a>}
        <button onClick={()=>copy([source.title,url?.href,source.published,source.excerpt].filter(Boolean).join('\n'),'Citation')}>Copy citation</button>
      </div>
    </details>
  </div>
}

export function Results({report,mode,edit,another,source,claimReference,extraMarkdown=[]}:{
  report:Report;mode:Tool['id'];edit:()=>void;another:()=>void;source?:ReactNode
  claimReference?:(index:number)=>ReactNode;extraMarkdown?:string[]
}) {
  const root=useRef<HTMLElement>(null)
  const [verdict,setVerdict]=useState('')
  const [confidence,setConfidence]=useState('')
  const [query,setQuery]=useState('')
  const [selected,setSelected]=useState<number|null>(0)
  const [notice,setNotice]=useState('')
  const counts=useMemo(()=>{
    const totals=new Map<Verdict,number>()
    for(const claim of report.claims)totals.set(claim.verdict,(totals.get(claim.verdict)||0)+1)
    return totals
  },[report.claims])
  const visible=useMemo(()=>report.claims.map((claim,index)=>({claim,index})).filter(({claim})=>
    (!verdict||claim.verdict===verdict)&&(!confidence||confidenceLabel(claim.confidence)===confidence)&&
    claim.text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),[report.claims,verdict,confidence,query])
  const current=selected===null?null:(visible.find(item=>item.index===selected)||visible[0])
  useLayoutEffect(()=>{
    root.current?.querySelector<HTMLElement>('#report-title')?.focus({preventScroll:true})
    if (matchMedia('(max-width:900px)').matches && (mode==='granth'||mode==='sutra')) {
      root.current?.scrollIntoView({block:'start'})
    } else window.scrollTo(0,0)
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const context=gsap.context(()=>{
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('#report-title',{clipPath:'inset(0 0 100% 0)',y:8,duration:.48},0)
        .from('.report-reveal',{opacity:0,y:7,duration:.46,stagger:.05,clearProps:'opacity,transform'},.05)
    },root)
    return ()=>context.revert()
  },[])
  async function copy(value:string,label:string){
    try {await navigator.clipboard.writeText(value);setNotice(label+' copied.')}
    catch {setNotice('Clipboard access is unavailable. Use the Markdown download or select the text directly.')}
  }
  const markdown=()=>makeMarkdown(report,mode,extraMarkdown)
  const Heading=mode==='granth'||mode==='sutra'?'h2':'h1'
  function clearFilters(){setQuery('');setVerdict('');setConfidence('');setSelected(0)}
  return <section ref={root} className="report unified-report" aria-labelledby="report-title">
    <div className="report-heading report-reveal">
      <img src={emblem} alt=""/>
      <div><p className="section-label">{mode} · {modeLabels[report.analysis]}{report.depth?' · '+report.depth:''}</p>
        <Heading id="report-title" tabIndex={-1}>{report.analysis==='scam'?'Scam screening report':'Evidence and findings'}</Heading></div>
    </div>
    {report.partial&&<p className="report-disclosure">Partial report. Some assessments or evidence are unavailable.</p>}
    <div className="report-metrics">
      <span>Verified {report.verified}</span>
      {report.published&&<span>Published {report.published}</span>}
      {report.modified&&<span>Updated {report.modified}</span>}
      {report.distinct!=null&&<span>Distinct articles · {report.distinct}</span>}
      <span>{report.seconds.toFixed(2)} s</span><span>API requests · {report.requests}</span>
      {report.nli&&<span>NLI · {report.nli}</span>}
    </div>
    {report.partial&&report.limitations.map(note=><p key={note}>{note}</p>)}
    {report.scam&&<ScamFindings scam={report.scam}/>}
    <div className="report-reveal">{source||<details><summary>Original submitted text</summary><p dir="auto">{report.original}</p></details>}</div>
    {report.analysis!=='scam'&&<>
    <div className="report-summary report-reveal">
      <h3>{report.claims.length}{report.extracted!=null&&report.extracted>report.claims.length?' of '+report.extracted:''} {report.claims.length===1&&report.extracted===1?'claim':'claims'} assessed</h3>
      {report.claims.length>0&&<ul aria-label="Verdict distribution">{verdictOrder.map(label=>{
        const {Icon}=verdicts[label]
        return <li key={label}><Icon aria-hidden="true"/><strong>{counts.get(label)||0}</strong> {label}</li>
      })}</ul>}
    </div>
    {!report.claims.length ? <p className="report-disclosure">No claim assessments were returned. The submitted content and any limitations are still available.</p> : <>
      <div className="claim-filters report-reveal">
        <label>Search claims<input type="search" value={query} onChange={event=>{setQuery(event.target.value);setSelected(0)}}/></label>
        <label>Verdict<select value={verdict} onChange={event=>{setVerdict(event.target.value);setSelected(0)}}>
          <option value="">All verdicts</option>{verdictOrder.map(label=><option key={label}>{label}</option>)}
        </select></label>
        <label>Confidence<select value={confidence} onChange={event=>{setConfidence(event.target.value);setSelected(0)}}>
          <option value="">All confidence levels</option>{['Low','Medium','High'].map(label=><option key={label}>{label}</option>)}
        </select></label>
        <button className="back" disabled={!query&&!verdict&&!confidence} onClick={clearFilters}>Clear filters</button>
      </div>
      <div className="claim-explorer report-reveal">
        <div className="claim-index" aria-label="Claim list">
          <p className="claim-tally" role="status">{visible.length} of {report.claims.length} claims shown</p>
          {visible.map(({claim,index})=><button className="claim-choice" key={index}
            aria-expanded={current?.index===index} aria-controls="selected-claim"
            onClick={()=>setSelected(current?.index===index?null:index)}>
              <span className="section-label">Claim {index+1}</span><span>{claim.text}</span><VerdictLabel claim={claim}/>
          </button>)}
        </div>
        <div id="selected-claim" className="claim-panel">
          {current?<article key={current.index} className="claim-detail" aria-label={'Claim '+(current.index+1)+' and evidence'}>
            <h3>{current.claim.text}</h3><VerdictLabel claim={current.claim}/>
            <p className="claim-context">{[current.claim.priority,current.claim.validity].filter(Boolean).join(' · ')}</p>
            {current.claim.context&&current.claim.context!==current.claim.text&&<p>{current.claim.context}</p>}
            <p>{current.claim.explanation}</p>
            {current.claim.limitations?.map((value,index)=><p key={index}>{value}</p>)}
            <div className="editor-actions">
              <button onClick={()=>void copy(current.claim.text,'Claim')}>Copy claim</button>{claimReference?.(current.index)}
            </div>
            <EvidenceInspector evidence={current.claim.evidence} copy={(value,label)=>void copy(value,label)}/>
          </article>:<p>{visible.length?'Select a claim to inspect its explanation and evidence.':'No claims match your filters.'}</p>}
        </div>
      </div>
    </>}
    </>}
    <section className="report-limitations report-reveal"><h3>Limitations and uncertainty</h3>
      {report.analysis!=='scam'&&<p>Verdicts apply to individual claims and reflect the evidence available for this report.</p>}
      {[...(report.partial?[]:report.limitations),...(report.scam?.limitations||[])].map((item,index)=><p key={index}>{item}</p>)}
      <p>Downloads and copied reports include your input. Remove private details before sharing.</p>
    </section>
    <p className="copy-status" role="status">{notice}</p>
    <div className="editor-actions report-reveal">
      <button onClick={edit}>Back to editor</button><button onClick={another}>Verify another item</button>
      <button onClick={()=>downloadReport(report,mode,'json','')}>Download JSON</button>
      <button onClick={()=>downloadReport(report,mode,'md',markdown())}>Download Markdown</button>
      <button onClick={()=>void copy(markdown(),'Report')}>Copy report</button>
    </div>
  </section>
}

