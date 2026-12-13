import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { tools } from '../data/tools'
import emblem from '../assets/branding/emblem.svg'
import ribbons from '../assets/artwork/ribbons.svg'
import { Editorial, EditorialClose, EditorialHero, goToSection } from './Editorial'
import { followRoute, type Navigate } from './navigation'

export function About({navigate}:{navigate:Navigate}) {
  const [index,select]=useState(0)
  const tool=tools[index]
  const Icon=tool.icon
  const hash='#/workspace/'+tool.id
  return <Editorial kind="about">
    <EditorialHero label="About Satyastra" title="Truth deserves more than assumption." jump={()=>goToSection(document.getElementById('information'))}>
      Satyastra brings claims, sources and evidence together to help people judge the information they encounter.
    </EditorialHero>
    <section className="editorial-chapter" id="information" tabIndex={-1} data-editorial-reveal>
      <p className="section-label">The problem</p>
      <div><h2>Information travels. Context gets lost.</h2>
      <p>A message gets forwarded, a screenshot is cropped, and a recording is cut short. A factual statement can travel through each of these formats while the source and circumstances that gave it meaning fall away.</p></div>
    </section>
    <section className="editorial-chapter evidence-chapter" data-editorial-reveal>
      <p className="section-label">The approach</p>
      <div><h2>Evidence gives a claim something to stand on.</h2>
      <p>Start with what was said. Follow it back to the relevant sources. Look for evidence that supports or challenges the claim, and account for what is still unknown.</p></div>
      <img src={ribbons} alt="" aria-hidden="true"/>
    </section>
    <section className="showcase" aria-labelledby="showcase-title" data-editorial-reveal>
      <p className="section-label">The instruments</p><h2 id="showcase-title">Five ways to investigate.</h2>
      <div className="showcase-layout">
        <div className="showcase-index" role="group" aria-label="Choose a verification method">
          {tools.map((item,i)=><button key={item.id} aria-pressed={i===index} aria-controls="showcase-detail" onClick={()=>select(i)}>
            <item.icon aria-hidden="true"/><strong>{item.name}</strong><span>{item.label}</span></button>)}
        </div>
        <div className="showcase-paper" id="showcase-detail" aria-live="polite">
          <img className="paper-ribbon" src={ribbons} alt=""/>
          <div className="showcase-content" key={tool.id}>
            <span className="tile-icon"><Icon aria-hidden="true"/></span>
            <h3>{tool.name}</h3><p>{tool.detail}</p>
            <a className="back" href={hash} onClick={event=>followRoute(event,navigate,hash)}>Open {tool.name} <ArrowUpRight aria-hidden="true"/></a>
          </div>
        </div>
      </div>
    </section>
    <section className="editorial-chapter" data-editorial-reveal>
      <p className="section-label">One evidence-first approach</p>
      <div><h2>Assess one claim at a time.</h2><p>A document can make several claims with different levels of support. Satyastra’s reports keep those assessments separate and show the sources, explanations and limitations behind each finding.</p></div>
    </section>
    <section className="editorial-chapter trust-chapter" data-editorial-reveal>
      <p className="section-label">Judgment and uncertainty</p>
      <div><h2>Leave room for what you don’t know.</h2><p>Evidence can be incomplete and assessments can contain errors. Insufficient evidence is a meaningful finding. Confidence describes the strength of an assessment, and the original sources still deserve your attention.</p></div>
      <img src={emblem} alt=""/>
    </section>
    <section className="editorial-chapter" data-editorial-reveal>
      <p className="section-label">Sharing and access</p>
      <div><h2>Choose what you share.</h2><p>Preview a summary with counts and scores, or select the complete investigation to share the underlying material. Reports are copied or downloaded directly from this browser.</p>
      <p>The messaging channel is under development. Use the browser workspaces for current investigations.</p></div>
    </section>
    <EditorialClose navigate={navigate} title="Start with a claim."/>
  </Editorial>
}
