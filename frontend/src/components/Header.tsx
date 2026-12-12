import { useLayoutEffect, useRef } from 'react'
import { ArrowUpRight } from 'lucide-react'
import emblem from '../assets/branding/emblem.svg'
import { editorialLinks, followRoute, type Navigate } from '../pages/navigation'

export function Header({ route, navigate, enter }: {route:string; navigate:Navigate; enter:()=>void}) {
  const nav=useRef<HTMLElement>(null)
  const home=!editorialLinks.some(link=>link.hash===route)
  useLayoutEffect(()=>{
    const bar=nav.current!
    const active=bar.querySelector<HTMLElement>('[aria-current]')!
    function align(){
      bar.style.setProperty('--left',active.offsetLeft+'px')
      bar.style.setProperty('--width',active.offsetWidth+'px')
      bar.style.setProperty('--height',active.offsetHeight+'px')
    }
    align()
    const observer=new ResizeObserver(align)
    observer.observe(bar);observer.observe(active)
    return ()=>observer.disconnect()
  },[route])
  return <header className="header">
    <a href="#home" className="brand" onClick={event=>followRoute(event,navigate,'#home')}><img src={emblem} alt=""/>Satyastra</a>
    <span className="suite">AI fact verification suite</span>
    <nav ref={nav} aria-label="Main navigation">
      <a href="#home" className="home" onClick={event=>followRoute(event,navigate,'#home')} aria-current={home?'page':undefined}>Home</a>
      {editorialLinks.map(link=><a href={link.hash} aria-current={route===link.hash?'page':undefined} key={link.hash}
        onClick={event=>followRoute(event,navigate,link.hash)}>{link.label}</a>)}
    </nav>
    <button className="workspace" onClick={enter}>Open Workspace <ArrowUpRight aria-hidden="true"/></button>
  </header>
}
