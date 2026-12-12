import { useLayoutEffect, useRef, type RefObject } from 'react'
import gsap from 'gsap'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
gsap.registerPlugin(MotionPathPlugin)

export function useChoreography(root: RefObject<HTMLDivElement | null>, expanded: boolean, preview: boolean) {
  const master = useRef<gsap.core.Timeline | null>(null)
  const current = useRef(expanded)
  current.current = expanded
  useLayoutEffect(() => {
    if (preview) return
    const scene = root.current!
    const media = gsap.matchMedia()
    let enter = true
    try { enter = !sessionStorage.getItem('satyastra-intro-v2'); sessionStorage.setItem('satyastra-intro-v2','seen') } catch { /* Session storage is optional. */ }
    media.add({desktop:'(min-width: 901px)', mobile:'(max-width: 900px)', reduced:'(prefers-reduced-motion: reduce)'}, context => {
      const {desktop,reduced} = context.conditions!
      if (enter && !current.current && !reduced) {
        gsap.timeline({defaults:{duration:.72,ease:'power3.out'}})
          .from('.mountain-layer',{y:15,opacity:0},0)
          .from('.header > *, .header nav > *',{y:-5,opacity:0,stagger:.035},0)
          .from('h1',{clipPath:'inset(0 0 100% 0)',y:10},.08)
          .from('.motto,.lead,.start',{opacity:0,y:7,stagger:.09},.12)
          .from('.arc path',{strokeDashoffset:1,duration:1.12},.1)
          .from('.ribbons',{clipPath:'inset(0% 52% 0% 48%)',duration:1.1},.08)
          .from('.seal img',{opacity:0,scale:.85,stagger:.08},.16)
          .from('.capabilities li',{opacity:0,y:5,stagger:.07},.36)
      }
      enter=false
      const tl = gsap.timeline({paused:true,defaults:{ease:'power3.inOut'}})
      master.current=tl
      tl.to('.intro',{opacity:0,x:desktop?-30:0,y:-10,duration:.45},0)
        .fromTo('.instrument',{'--travel':desktop?'16vw':'0vw','--size':1},{'--travel':'0vw','--size':desktop?.78:.88,duration:.95},0)
        .to('.rotors',{scale:1.09,duration:.9},.03)
        .to('.ribbons',{rotation:-5,duration:.9},.04)
        .fromTo('.stage-title',{opacity:0,y:7},{opacity:1,y:0,duration:.4},.32)
      scene.querySelectorAll<HTMLElement>('.orbit-slot').forEach((slot,i) => {
        const center = scene.querySelector('.orbit-menu')!.getBoundingClientRect()
        const box = slot.getBoundingClientRect()
        const dx = desktop ? center.x+center.width/2-box.x-box.width/2 : 0
        const dy = desktop ? center.y+center.height/2-box.y-box.height/2 : 12
        const start=.29+i*.065
        tl.fromTo(slot,{x:dx,y:dy,scale:desktop?.78:1,opacity:0},{
          motionPath:{path:[{x:dx,y:dy},{x:dx*.48+dy*.15,y:dy*.48-dx*.13},{x:0,y:0}],curviness:1.3},
          opacity:1,scale:1,duration:desktop?.72:.32,ease:'power3.out'
        },start).from(slot.querySelectorAll('.tool-label,.tile-icon'),{clipPath:'inset(0 0 100% 0)',duration:.42},start+.12)
      })
      tl.progress(current.current?1:0)
      const resize = new ResizeObserver(() => {
        // Settle interrupted transitions on resize. Card endpoints are responsive CSS positions.
        if(tl.isActive()) tl.progress(current.current?1:0).pause()
      })
      resize.observe(scene)
      return () => {resize.disconnect(); master.current=null}
    },scene)
    return () => media.revert()
  },[root,preview])
  useLayoutEffect(() => {
    const tl=master.current
    if(!tl) return
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) tl.progress(expanded?1:0).pause()
    else if(expanded) tl.play()
    else tl.reverse()
  },[expanded,preview])
}
