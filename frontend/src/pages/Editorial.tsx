import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { ArrowDown, ArrowUpRight } from 'lucide-react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import emblem from '../assets/branding/emblem.svg'
import { Instrument } from '../components/Instrument'
import { editorialLinks, followRoute, type Navigate } from './navigation'

gsap.registerPlugin(ScrollTrigger)

export function Editorial({kind,children}:{kind:string;children:ReactNode}) {
  const root=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{
    const media=gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)',()=>{
      const select=gsap.utils.selector(root)
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from(select('.editorial-hero h1'),{clipPath:'inset(0 0 100% 0)',y:12,duration:.67,clearProps:'clipPath,transform'},0)
        .from(select('.hero-note'),{y:8,opacity:0,duration:.5,stagger:.075,clearProps:'opacity,transform'},.17)
        .from(select('.hero-art .rotors'),{scale:kind==='methodology'?.76:.88,duration:.9,clearProps:'scale'},.02)
        .from(select('.hero-art .ribbons'),{scaleX:.84,skewY:kind==='methodology'?7:-4,duration:.9,clearProps:'transform'},.08)
      for(const section of select<HTMLElement>('[data-editorial-reveal]')){
        const heading=section.querySelector('h2')
        if(heading)gsap.from(heading,{clipPath:'inset(0 0 95% 0)',y:8,duration:.62,ease:'power3.out',clearProps:'clipPath,transform',
          scrollTrigger:{trigger:section,start:'top 82%',once:true}})
      }
      gsap.to(select('.hero-art'),{yPercent:8,ease:'none',scrollTrigger:{trigger:root.current,start:'top top',end:'+=650',scrub:.55}})
    },root)
    return ()=>media.revert()
  },[kind])
  return <main className={'editorial editorial-'+kind} ref={root}>{children}</main>
}

export function EditorialHero({label,title,children,jump,position=0}:{label:string;title:string;children:ReactNode;jump?:()=>void;position?:number}) {
  return <section className="editorial-hero" aria-labelledby="editorial-title">
    <div className="hero-copy"><p className="section-label hero-note">{label}</p>
      <h1 id="editorial-title" tabIndex={-1}>{title}</h1>
      <p className="hero-note editorial-lead">{children}</p>
      {jump&&<button className="jump-link hero-note" onClick={jump}>Explore <ArrowDown aria-hidden="true"/></button>}
    </div>
    <div className="hero-art" aria-hidden="true"><Instrument expanded={false} position={position}/></div>
  </section>
}

export function goToSection(element:HTMLElement|null,block:ScrollLogicalPosition='start') {
  element?.focus({preventScroll:true})
  element?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block})
}

export function EditorialClose({navigate,title}:{navigate:Navigate;title:string}) {
  return <section className="editorial-close" data-editorial-reveal>
    <img src={emblem} alt=""/>
    <h2>{title}</h2>
    <a className="start" href="#/tools" onClick={event=>followRoute(event,navigate,'#/tools')}>Start Verification <span><ArrowUpRight aria-hidden="true"/></span></a>
  </section>
}

export function EditorialFooter({navigate}:{navigate:Navigate}) {
  return <footer className="editorial-footer">
    <div><a className="brand" href="#home" onClick={event=>followRoute(event,navigate,'#home')}><img src={emblem} alt=""/>Satyastra</a>
      <p className="section-label">Truth. Verify. Trust.</p></div>
    <nav aria-label="Footer navigation">{[...editorialLinks,{label:'Verification tools',hash:'#/tools'}].map(link=>
      <a key={link.hash} href={link.hash} onClick={event=>followRoute(event,navigate,link.hash)}>{link.label}</a>)}</nav>
    <p>Assessments reflect the available evidence. Read the original sources before drawing a conclusion.</p>
  </footer>
}
