import { useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { ArrowUpRight } from 'lucide-react'
import type { Scam } from './types'
import { safeWebLink } from './websiteUrl'

const graduations = Array.from({length:40}, (_, index) => index * 9)
const bands = [['Low','0–24'],['Moderate','25–49'],['High','50–74'],['Severe','75–100']]

function RiskInstrument({score, level}:{score:number;level:Scam['risk_level']}) {
  const value = useRef<HTMLElement>(null)
  const arc = useRef<SVGCircleElement>(null)
  useLayoutEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timeline = gsap.timeline({defaults:{duration:.92,ease:'power3.out'}})
      .fromTo(arc.current,{strokeDashoffset:100},{strokeDashoffset:100-score},0)
      .fromTo(value.current,{textContent:0},{textContent:score,snap:{textContent:1}},0)
    return () => { timeline.revert() }
  },[score])
  return <figure className="risk-instrument" aria-label={`${score} out of 100, ${level} risk`}>
    <div className="risk-orbit" aria-hidden="true">
      <svg viewBox="0 0 200 200" fill="none" focusable="false">
        <circle cx="100" cy="100" r="98" className="risk-bezel"/>
        {graduations.map((angle,index)=><path key={angle} d={`M100 7V${index%10===0?20:index%5===0?16:12}`} transform={`rotate(${angle} 100 100)`} className="risk-graduation"/>)}
        <circle cx="100" cy="100" r="76" className="risk-bands" pathLength="100" transform="rotate(-90 100 100)"/>
        <circle ref={arc} cx="100" cy="100" r="76" className="risk-reading" pathLength="100" strokeDasharray="100" strokeDashoffset={100-score} transform="rotate(-90 100 100)"/>
        <circle cx="100" cy="100" r="65" className="risk-bezel"/>
      </svg>
      <div className="risk-grade"><strong ref={value}>{score}</strong><small>/ 100</small><span>{level} risk</span></div>
    </div>
    <figcaption>Observed scam warning signs</figcaption>
  </figure>
}

export function ScamFindings({scam}:{scam:Scam}) {
  return <section className="scam-findings report-reveal" aria-label="Scam screening" data-risk={scam.risk_level}>
    <div className="risk-overview">
      <div className="risk-copy">
        <p className="section-label">Scam screening</p>
        <h3>{scam.score ? scam.conclusion : 'No direct indicators found'}</h3>
        <p className="scam-context">{[scam.document_context,scam.language,scam.score===0?scam.conclusion:null].filter(Boolean).join(' · ')}</p>
        <p>{scam.score===0?'A score of zero leaves sender identity and safety unverified.':'The score reflects the rules triggered by this input. It measures warning signs on a 100-point scale.'}</p>
        {scam.categories.length>0&&<p><strong>Detected patterns</strong> · {scam.categories.join(' · ')}</p>}
      </div>
      <RiskInstrument score={scam.score} level={scam.risk_level}/>
    </div>
    <dl className="risk-legend" aria-label="Scam risk bands">{bands.map(([label,range])=><div key={label} data-current={label===scam.risk_level}>
      <dt>{label}</dt><dd>{range}</dd>
    </div>)}</dl>
    <div className="scam-actions">
      <h4>What to do next</h4>
      <ul>{scam.actions.map((action,index)=><li key={index} dir="auto">{action}</li>)}</ul>
    </div>
    {scam.indicators.length>0&&<details className="investigation-fold" open>
      <summary>Active warning signs <span>{scam.indicators.length}</span></summary>
      <ul className="signal-list">{scam.indicators.map(signal=><li key={signal.id}>
        <span className="signal-points">+{signal.points}</span><div><strong>{signal.id.replaceAll('_',' ')}</strong><q dir="auto">{signal.phrase}</q></div>
      </li>)}</ul>
    </details>}
    {scam.suspicious_urls.length>0&&<details className="investigation-fold" open>
      <summary>Flagged addresses</summary>
      <ul>{scam.suspicious_urls.map((link,index)=><li key={index}><bdi>{link.url}</bdi> · {link.indicators.join(', ')}</li>)}</ul>
    </details>}
    {(Boolean(scam.referenced_mentions?.length)||scam.referenced_categories.length>0)&&<details className="investigation-fold">
      <summary>Warnings and references in the input</summary>
      {scam.referenced_categories.length>0&&<p>{scam.referenced_categories.join(' · ')}</p>}
      {scam.referenced_mentions?.map((item,index)=><div className="referenced-mention" key={index}>
        <p className="section-label">{[item.quoted?'Quoted mention':'Reported context',item.negated?'Negated wording':null].filter(Boolean).join(' · ')}</p>
        <blockquote dir="auto">{item.context}</blockquote>
        {item.categories.length>0&&<p>{item.categories.join(' · ')}</p>}
      </div>)}
    </details>}
    <details className="investigation-fold">
      <summary>How this screening was assessed</summary>
      <p>Each matched rule contributes once. The score is capped at 100.</p>
      {scam.ai_context&&<p>{scam.ai_context}</p>}
      {(scam.processing_seconds!=null||scam.api_requests!=null)&&<p>{[
        scam.processing_seconds!=null?`${scam.processing_seconds.toFixed(3)} s screening time`:null,
        scam.api_requests!=null?`${scam.api_requests} screening provider attempts`:null,
      ].filter(Boolean).join(' · ')}</p>}
      {scam.references?.map((reference,index)=>{
        const url=safeWebLink(reference)
        return url&&!scam.suspicious_urls.some(link=>safeWebLink(link.url)?.href===url.href)
          ? <p key={index}><a href={url.href} target="_blank" rel="noopener noreferrer">{url.hostname} <ArrowUpRight aria-hidden="true"/></a></p>
          : <p key={index}>{reference}</p>
      })}
      {scam.limitations.map((limit,index)=><p key={index}>{limit}</p>)}
    </details>
  </section>
}
