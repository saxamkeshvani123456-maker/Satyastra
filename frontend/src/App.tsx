import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, ArrowUpRight, Layers3, Share2, ShieldCheck } from 'lucide-react'
import { Header } from './components/Header'
import { editorialLinks, followRoute, type Navigate } from './pages/navigation'
import { Instrument } from './components/Instrument'
import { ToolPicker } from './components/ToolPicker'
import { useChoreography } from './components/useChoreography'
import { useSceneMotion } from './components/useSceneMotion'
import { tools, type Tool } from './data/tools'
import './styles/vachan.css'
import './styles/drishti.css'
import './styles/shruti.css'
import './styles/granth.css'
import './styles/sutra.css'
import './styles/verification-report.css'
import './styles/editorial.css'
import './styles/checks.css'

type Secondary = typeof import('./pages/SecondaryPages')['SecondaryPages']
const scamWorkspace = '#/workspace/vachan?mode=scam'
let loaded:Secondary|undefined
let loading:Promise<Secondary>|undefined

function loadSecondary(){
  return loading??=import('./pages/SecondaryPages').then(module=>{
    loaded=module.SecondaryPages
    return loaded
  }).catch(error=>{loading=undefined;throw error})
}

function RouteNotice({missing=false,failed=false,retry,navigate}:{
  missing?:boolean;failed?:boolean;retry?:()=>void;navigate?:Navigate
}){
  return <main className="vachan"><section className="vachan-body">
    <h1 tabIndex={-1}>{missing?'Page unavailable':failed?'Unable to load this page':'Opening page'}</h1>
    {missing&&<p>That address doesn’t match a Satyastra page.</p>}
    {failed&&<button className="back" onClick={retry}>Retry loading</button>}
    {(missing||failed)&&<a className="back" href="#home"
      onClick={event=>{if(navigate)followRoute(event,navigate,'#home')}}>Return home</a>}
  </section></main>
}

const capabilities = [
  { label: 'Evidence Analysis', icon: Layers3 },
  { label: 'Source Discovery', icon: Share2 },
  { label: 'Credibility Check', icon: ShieldCheck },
]

export default function App() {
  const [route,setRoute] = useState(location.hash)
  const transition=useRef<ViewTransition|null>(null)
  const revision=useRef(0)
  const [active,hover] = useState<Tool | null>(null)
  const [draft, setDraft] = useState('')
  const [websiteDraft, setWebsiteDraft] = useState('')
  const [reviewingText, setReviewingText] = useState(false)
  const restore = useRef('')
  const scene = useSceneMotion()
  const workspace = route === scamWorkspace ? '#/workspace/vachan' : route
  const tool = tools.find(item => workspace === '#/workspace/'+item.id)
  const expanded = route === '#/tools'
  const editorial=editorialLinks.find(link=>link.hash===route)
  const away=Boolean(tool||editorial)
  const missing=!away&&!expanded&&route!==''&&route!=='#home'
  const [Secondary,setSecondary]=useState<Secondary|undefined>(()=>loaded)
  const [loadFailed,setLoadFailed]=useState(false)
  const [loadAttempt,setLoadAttempt]=useState(0)
  const retry=()=>{setLoadFailed(false);setLoadAttempt(value=>value+1)}
  useEffect(()=>{
    if(!away || Secondary)return
    let cancelled=false
    void loadSecondary().then(component=>{if(!cancelled)setSecondary(()=>component)})
      .catch(()=>{if(!cancelled)setLoadFailed(true)})
    return ()=>{cancelled=true}
  },[away,route,Secondary,loadAttempt])
  useChoreography(scene,expanded,away||missing)
  const [hidden,setHidden]=useState(document.hidden)
  useEffect(()=>{
    const update=()=>setHidden(document.hidden)
    document.addEventListener('visibilitychange',update)
    return ()=>document.removeEventListener('visibilitychange',update)
  },[])
  useEffect(() => {
    const sync = () => {revision.current++;transition.current?.skipTransition();setReviewingText(false);setRoute(location.hash)}
    window.addEventListener('hashchange',sync)
    return () => window.removeEventListener('hashchange',sync)
  },[])
  const navigate = useCallback(async (hash:string, shared=false, extracted?:{text?:string; trigger:HTMLButtonElement}) => {
    const version=++revision.current
    transition.current?.skipTransition()
    if(hash===location.hash) {window.scrollTo(0,0);return}
    const needsSecondary=hash===scamWorkspace||editorialLinks.some(link=>link.hash===hash)||tools.some(item=>hash==='#/workspace/'+item.id)
    let component=loaded
    let failed=false
    if(needsSecondary&&!component){
      try{component=await loadSecondary()}catch{failed=true}
    }
    if(version!==revision.current)return
    const update=()=>{
      if(version!==revision.current)return
      history.pushState(null,'',hash)
      flushSync(()=>{
        if(component)setSecondary(()=>component)
        if(extracted?.text!==undefined)setDraft(extracted.text)
        setReviewingText(Boolean(extracted))
        setLoadFailed(failed)
        setRoute(hash)
      })
    }
    if(shared&&document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      if(extracted)extracted.trigger.style.viewTransitionName='verification-input'
      const pending=document.startViewTransition(update)
      transition.current=pending
      void pending.ready.catch(()=>{})
      void pending.finished.catch(()=>{}).finally(()=>{
        if(extracted)extracted.trigger.style.removeProperty('view-transition-name')
        if(transition.current===pending)transition.current=null
      })
    }else update()
  },[])
  const first = useRef(true)
  useLayoutEffect(() => {
    const title=tool?.name || editorial?.label || (expanded?'Verification tools':missing?'Page unavailable':'')
    document.title=title ? title+' · Satyastra' : 'Satyastra'
    if(first.current) {first.current=false; return}
    const target = reviewingText ? '#claim' : away || missing ? 'main h1' : expanded ? (restore.current || '.stage-title h2') : '.seal'
    scene.current?.querySelector<HTMLElement>(target)?.focus({preventScroll:true})
    window.scrollTo(0,0)
    if(!expanded) restore.current=''
  },[route,scene,tool,editorial,expanded,away,missing,Secondary,reviewingText])
  const enter = () => navigate('#/tools',away)
  const leave = () => navigate('#home',away)
  const visit = (item:Tool) => { hover(item); navigate('#/workspace/'+item.id,true) }
  const back = () => { restore.current=tool ? '[data-method='+tool.id+']' : ''; enter() }
  return <div ref={scene} className="scene" id="home" data-expanded={expanded} data-preview={Boolean(tool)} data-editorial={Boolean(editorial)} data-page-hidden={hidden}>
    <div className="mountain-layer" aria-hidden="true"/>
    <button className="skip" onClick={enter}>Choose a verification tool</button>
    <Header route={route} navigate={navigate} enter={enter}/>
    {away ? (Secondary ? <Secondary route={route} tool={tool} navigate={navigate} back={back}
      initialMode={route===scamWorkspace?'scam':'combined'} reviewingText={reviewingText}
      reviewExtracted={(text,trigger)=>void navigate('#/workspace/vachan',true,{text,trigger})}
      draft={draft} setDraft={setDraft} websiteDraft={websiteDraft} setWebsiteDraft={setWebsiteDraft}/> :
      <RouteNotice failed={loadFailed} retry={retry} navigate={navigate}/>) : missing ? <RouteNotice missing navigate={navigate}/> : <main className="experience">
      <section className="intro" inert={expanded} aria-labelledby="title">
        <div className="motto"><strong>Truth</strong><i>·</i>Verify<i>·</i>Trust</div>
        <h1 id="title">Satyastra</h1>
        <p className="lead">Check claims against published evidence and spot scam patterns in messages, images, audio, PDFs and websites.</p>
        <button className="start" onClick={enter}>Start Verification <span><ArrowUpRight /></span></button>
        <button className="scam-shortcut" onClick={()=>void navigate(scamWorkspace,true)}>Screen a forwarded message <ArrowUpRight aria-hidden="true"/></button>
        <div className="capabilities"><h2>Our capabilities</h2><ul>{capabilities.map(({label,icon:Icon}) =>
          <li key={label}><Icon aria-hidden="true"/><span>{label}</span></li>)}</ul></div>
      </section>
      <Instrument expanded={expanded} toggle={expanded?leave:enter} position={active?tools.indexOf(active):0}/>
      <section className="selection" aria-hidden={!expanded} inert={!expanded} aria-label="Verification tools">
        <div className="stage-title"><button className="back" onClick={leave}><ArrowLeft/> Back</button><h2 tabIndex={-1}>Choose a verification tool</h2></div>
        <ToolPicker hover={hover} active={active} visit={visit}/>
      </section>
    </main>}
    {!editorial && <div className="status"><span className="bars" aria-hidden="true"/>{tool?.name || 'Ready to verify'}</div>}
  </div>
}

