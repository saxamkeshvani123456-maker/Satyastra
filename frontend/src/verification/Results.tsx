import { ArrowUpRight, Check, CircleHelp, Minus, X } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FilePenLine } from 'lucide-react'
import gsap from 'gsap'
import type { Tool } from '../data/tools'
import { isIncompleteClaim, type Claim, type Evidence, type Report, type ReviewExtracted, type Verdict } from './types'
import { safeWebLink } from './websiteUrl'
import { ScamFindings } from './ScamFindings'
import { modeLabels } from './CheckOptions'
import { ShareReport } from './ShareReport'
import emblem from '../assets/branding/emblem.svg'

const verdicts = {
  Supported:{Icon:Check,description:'Available evidence supports the claim.'},
  Contradicted:{Icon:X,description:'Available evidence contradicts the claim.'},
  Mixed:{Icon:Minus,description:'Evidence supports some aspects and challenges others.'},
  'Insufficient Evidence':{Icon:CircleHelp,description:'Available evidence does not resolve the claim.'},
}
const verdictOrder=Object.keys(verdicts) as Verdict[]

function VerdictLabel({claim}:{claim:Claim}) {
  if(isIncompleteClaim(claim))return <span className="verdict"><CircleHelp aria-hidden="true"/><strong>Check incomplete</strong></span>
  const {Icon,description}=verdicts[claim.verdict]
  return <span className="verdict" title={description}><Icon aria-hidden="true"/>
    <strong>{claim.verdict}</strong>{claim.confidence&&<span> · {claim.confidence} confidence</span>}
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
  return <div className="claim-evidence evidence-ledger">
    <h4>Evidence for this claim</h4>
    {relationships.length>1&&<label>Relationship <select value={filter} onChange={event=>{setFilter(event.target.value);select(0)}}>
      <option value="">All sources</option>{relationships.map(value=><option key={value} value={value}>{value}</option>)}
    </select></label>}
    {available.length>1&&<ul className="evidence-sources">{available.map((item,index)=>
      <li key={index}><button aria-pressed={index===selected} onClick={()=>select(index)}><span>{item.title}</span>{item.relationship&&<small>{item.relationship}</small>}</button></li>)}</ul>}
    <details key={source.url+selected} open className="evidence-excerpt">
      <summary>{source.title}</summary>
      <div className="evidence-meta">{[source.relationship,url?.hostname,source.published&&`Published ${source.published}`].filter(Boolean).join(' · ')}</div>
      <blockquote dir="auto">{source.excerpt}</blockquote>
      {source.relevance&&<p><strong>Source role</strong> · {source.relevance}</p>}
      <p className="evidence-address"><bdi>{source.url}</bdi></p>
      <div className="editor-actions">
        {url&&<a href={url.href} target="_blank" rel="noopener noreferrer">Open source <ArrowUpRight aria-hidden="true"/></a>}
        <button onClick={()=>copy([source.title,url?.href,source.published,source.excerpt].filter(Boolean).join('\n'),'Citation')}>Copy citation</button>
      </div>
    </details>
  </div>
}

export function Results({report,mode,edit,another,source,addressOnly=false,browserSeconds,review}:{
  report:Report;mode:Tool['id'];edit:()=>void;another:()=>void;source?:ReactNode
  addressOnly?:boolean;browserSeconds:number
  review?:{text?:string; onReview:ReviewExtracted}
}) {
  const root=useRef<HTMLElement>(null)
  const [verdict,setVerdict]=useState('')
  const [confidence,setConfidence]=useState('')
  const [query,setQuery]=useState('')
  const [selected,setSelected]=useState<number|null>(0)
  const [notice,setNotice]=useState('')
  const incompleteCount=report.claims.filter(isIncompleteClaim).length
  const assessed=report.claims.length-incompleteCount
  const counts=useMemo(()=>{
    const totals=new Map<Verdict,number>()
    for(const claim of report.claims)if(!isIncompleteClaim(claim))totals.set(claim.verdict,(totals.get(claim.verdict)||0)+1)
    return totals
  },[report.claims])
  const visible=useMemo(()=>report.claims.map((claim,index)=>({claim,index})).filter(({claim})=>
    (!verdict||(isIncompleteClaim(claim)?verdict==='incomplete':claim.verdict===verdict))&&
    (!confidence||(!isIncompleteClaim(claim)&&claim.confidence===confidence))&&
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
  const Heading=mode==='granth'||mode==='sutra'?'h2':'h1'
  function clearFilters(){setQuery('');setVerdict('');setConfidence('');setSelected(0)}
  return <section ref={root} className="report unified-report" aria-labelledby="report-title">
    <div className="report-heading report-reveal">
      <img src={emblem} alt=""/>
      <div><p className="section-label">{mode} · {modeLabels[report.analysis]}{report.depth?' · '+report.depth:''}</p>
        <Heading id="report-title" tabIndex={-1}>{addressOnly?'Address screening report':report.analysis==='scam'?'Scam screening report':'Evidence and findings'}</Heading></div>
    </div>
    <p className="report-disclosure">{addressOnly
      ? report.analysis==='scam'?'Address screened. The page was left unopened.':'Address screened. Article verification could not proceed.'
      : report.partial?assessed?'Partial investigation. Completed findings are shown below. Check the limitations before retrying.':'Partial investigation. No completed claim assessments were returned.'
      : report.analysis==='scam'?'Scam screening complete.'
      : report.claims.length?'Investigation complete.'
      : report.analysis==='combined'?'Scam screening complete. No factual claims were assessed.':'No factual claims were assessed.'}</p>
    <details className="investigation-fold report-reveal run-details"><summary>Investigation details</summary>
      <dl className="report-metrics">
        <div><dt>Verification date</dt><dd>{report.verified}</dd></div>
        {report.published&&<div><dt>Input published</dt><dd>{report.published}</dd></div>}
        {report.modified&&<div><dt>Input revised</dt><dd>{report.modified}</dd></div>}
        <div><dt>Requested mode</dt><dd>{modeLabels[report.analysis]}</dd></div>
        {report.depth&&<div><dt>Requested depth</dt><dd>{report.depth}</dd></div>}
        {report.analysis!=='scam'&&<div><dt>Claim results returned</dt><dd>{report.claims.length}{report.extracted!=null?` of ${report.extracted} extracted`:''}</dd></div>}
        {report.distinct!=null&&<div><dt>Evidence registry count</dt><dd>{report.distinct}</dd></div>}
        <div><dt>Server processing</dt><dd>{report.seconds.toFixed(2)} s</dd></div>
        <div><dt>Browser elapsed</dt><dd>{browserSeconds.toFixed(2)} s</dd></div>
        <div><dt>Provider request attempts</dt><dd>{report.requests}</dd></div>
        {report.nli&&<div><dt>Local passage comparison (NLI)</dt><dd>{report.nli}</dd></div>}
      </dl>
    </details>
    {report.scam&&<ScamFindings scam={report.scam}/>}
    <div className="report-reveal">{source||<details><summary>Original submitted text</summary><p dir="auto">{report.original}</p></details>}</div>
    {review&&<div className="report-reveal review-input">
      <p>{review.text?'Edit the extracted text in VACHAN to use it in a new investigation.':'Paste article text in VACHAN to investigate it directly.'}</p>
      <button className="back" onClick={event=>review.onReview(review.text,event.currentTarget)}><FilePenLine aria-hidden="true"/>{review.text?'Review or verify extracted text':'Paste article text in VACHAN'}</button>
    </div>}
    {report.analysis!=='scam'&&!addressOnly&&<>
    <div className="report-summary report-reveal">
      <h3>{assessed}{report.extracted!=null&&report.extracted>assessed?' of '+report.extracted:''} {assessed===1&&report.extracted===1?'claim':'claims'} assessed</h3>
      {report.claims.length>0&&<ul aria-label="Verdict distribution">{verdictOrder.map(label=>{
        const {Icon}=verdicts[label]
        return <li key={label}><Icon aria-hidden="true"/><strong>{counts.get(label)||0}</strong> {label}</li>
      })}{incompleteCount>0&&<li><CircleHelp aria-hidden="true"/><strong>{incompleteCount}</strong> incomplete</li>}</ul>}
    </div>
    {report.claims.length>0&&<>
      <div className="claim-filters report-reveal">
        <label>Search claims<input type="search" value={query} onChange={event=>{setQuery(event.target.value);setSelected(0)}}/></label>
        <label>Verdict<select value={verdict} onChange={event=>{setVerdict(event.target.value);setSelected(0)}}>
          <option value="">All verdicts</option>{verdictOrder.map(label=><option key={label}>{label}</option>)}
          {incompleteCount>0&&<option value="incomplete">Check incomplete</option>}
        </select></label>
        <label>Confidence<select value={confidence} onChange={event=>{setConfidence(event.target.value);setSelected(0)}}>
          <option value="">All confidence levels</option>{[...new Set(report.claims.filter(claim=>!isIncompleteClaim(claim)).map(claim=>claim.confidence).filter(Boolean))].map(label=><option key={label}>{label}</option>)}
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
            <h3 dir="auto">{current.claim.text}</h3><VerdictLabel claim={current.claim}/>
            <p dir="auto">{current.claim.explanation}</p>
            {(current.claim.context||current.claim.validity||current.claim.priority)&&<details className="investigation-fold claim-context">
              <summary>Context and temporal validity</summary>
              <dl>
                {current.claim.context&&<><dt>Contextualized claim</dt><dd dir="auto">{current.claim.context}</dd></>}
                {current.claim.validity&&<><dt>Validity</dt><dd dir="auto">{current.claim.validity}</dd></>}
                {current.claim.priority&&<><dt>Priority</dt><dd>{current.claim.priority}</dd></>}
              </dl>
            </details>}
            {Boolean(current.claim.limitations?.length)&&<details className="investigation-fold"><summary>Claim limitations</summary>
              {current.claim.limitations?.map((value,index)=><p key={index} dir="auto">{value}</p>)}
            </details>}
            <div className="editor-actions">
              <button onClick={()=>void copy(current.claim.text,'Claim')}>Copy claim</button>
            </div>
            <EvidenceInspector evidence={current.claim.evidence} copy={(value,label)=>void copy(value,label)}/>
          </article>:<p>{visible.length?'Select a claim to inspect its explanation and evidence.':'No claims match your filters.'}</p>}
        </div>
      </div>
    </>}
    </>}
    <section className="report-limitations report-reveal"><h3>Limitations and uncertainty</h3>
      {report.analysis!=='scam'&&<p>Verdicts apply to individual claims and reflect the evidence available for this report.</p>}
      {report.limitations.map((item,index)=><p key={index}>{item}</p>)}
    </section>
    <p className="copy-status" role="status">{notice}</p>
    <div className="editor-actions report-reveal">
      <button onClick={edit}>Back to editor</button><button onClick={another}>Verify another item</button>
      <ShareReport report={report} tool={mode}/>
    </div>
  </section>
}

