import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Maximize, Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

function PageCanvas({doc,page,width,height,thumbnail=false}:{
  doc:PDFDocumentProxy;page:number;width:number;height?:number;thumbnail?:boolean
}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const [state,setState]=useState<'loading'|'ready'|'error'>('loading')
  useEffect(()=>{
    let cancelled=false
    let task:RenderTask|undefined
    const target=canvas.current!
    setState('loading')
    async function render(){
      try {
        const pdfPage=await doc.getPage(page)
        if(cancelled)return
        const base=pdfPage.getViewport({scale:1})
        const scale=Math.min(width/base.width,height?height/base.height:Infinity)
        const pixelRatio=thumbnail?1:Math.min(devicePixelRatio||1,2)
        const rasterScale=Math.min(scale*pixelRatio,4096/Math.max(base.width,base.height),Math.sqrt(8_000_000/(base.width*base.height)))
        const viewport=pdfPage.getViewport({scale:rasterScale})
        target.width=Math.ceil(viewport.width);target.height=Math.ceil(viewport.height)
        target.style.width=Math.round(scale*base.width)+'px'
        task=pdfPage.render({canvas:target,viewport})
        await task.promise
        if(!cancelled)setState('ready')
      }catch{if(!cancelled)setState('error')}
    }
    void render()
    return ()=>{cancelled=true;task?.cancel();target.width=0;target.height=0}
  },[doc,page,width,height,thumbnail])
  return <div className="pdf-sheet" data-render={state}>
    <canvas ref={canvas} role="img" aria-label={'PDF page '+page}/>
    {!thumbnail&&state!=='ready'&&<p role="status">{state==='loading'?'Rendering page…':'This page could not be rendered. Try another page or document.'}</p>}
  </div>
}

export function PdfReader({doc,page,go}:{doc:PDFDocumentProxy;page:number;go:(page:number)=>void}) {
  const viewport=useRef<HTMLDivElement>(null)
  const reader=useRef<HTMLDivElement>(null)
  const [size,setSize]=useState({width:420,height:310})
  const [zoom,setZoom]=useState<number|'page'|'width'>('page')
  const [entry,setEntry]=useState<string|null>(null)
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    const el=viewport.current!
    const observer=new ResizeObserver(([box])=>{
      setSize({width:Math.max(80,Math.round(box.contentRect.width)-30),height:Math.max(100,Math.round(box.contentRect.height)-30)})
    })
    observer.observe(el)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{setEntry(null);viewport.current?.scrollTo(0,0)},[page])
  const max=doc.numPages
  const scale=typeof zoom==='number'?zoom:1
  const nearby=Array.from({length:Math.min(3,max)},(_,index)=>Math.max(1,Math.min(max-2,page-1))+index)
  function navigate(value:number){if(Number.isInteger(value))go(Math.max(1,Math.min(max,value)))}
  return <div ref={reader} className="pdf-reader" aria-label="PDF preview" role="region">
    <div className="pdf-tools">
      <button aria-label="Previous page" disabled={page<=1} onClick={()=>go(page-1)}><ChevronLeft/></button>
      <form onSubmit={event=>{event.preventDefault();if(entry?.trim())navigate(Number(entry));setEntry(null)}}>
        <input aria-label="Page number" inputMode="numeric" value={entry??String(page)} onFocus={event=>event.target.select()} onChange={event=>setEntry(event.target.value)}/>
        <span aria-live="polite">of {max}</span>
      </form>
      <button aria-label="Next page" disabled={page>=max} onClick={()=>go(page+1)}><ChevronRight/></button>
      <div className="pdf-zoom">
        <button aria-label="Zoom out" disabled={scale<=.5} onClick={()=>setZoom(Math.max(.5,scale-.25))}><Minus/></button>
        <button aria-label="Zoom in" disabled={scale>=3} onClick={()=>setZoom(Math.min(3,scale+.25))}><Plus/></button>
        <button aria-pressed={zoom==='width'} onClick={()=>setZoom('width')}>Fit width</button>
        <button aria-pressed={zoom==='page'} onClick={()=>setZoom('page')}>Fit page</button>
        {document.fullscreenEnabled&&<button aria-label="Toggle fullscreen" onClick={async()=>{
          try {if(document.fullscreenElement===reader.current)await document.exitFullscreen();else await reader.current?.requestFullscreen()}
          catch{setNotice('Fullscreen is unavailable for this preview.')}
        }}><Maximize/></button>}
      </div>
    </div>
    {notice&&<p role="status">{notice}</p>}
    <div className="pdf-viewport" ref={viewport} tabIndex={0} aria-label="Scrollable page">
      <PageCanvas doc={doc} page={page} width={size.width*scale} height={zoom==='page'?size.height:undefined}/>
    </div>
    {max>1&&<nav className="pdf-thumbs" aria-label="Nearby PDF pages">{nearby.map(number=><button key={number} aria-current={number===page?'page':undefined} aria-label={'Open page '+number} onClick={()=>go(number)}>
      <PageCanvas doc={doc} page={number} width={37} height={45} thumbnail/><span>{number}</span>
    </button>)}</nav>}
  </div>
}
