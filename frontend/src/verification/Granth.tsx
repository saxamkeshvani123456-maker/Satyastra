import { CheckOptions, plan } from './CheckOptions'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, FileText, Upload } from 'lucide-react'
import gsap from 'gsap'
import { ToolIdentity } from '../components/ToolPicker'
import { tools } from '../data/tools'
import { Results } from './Results'
import { Analysis } from './Analysis'
import { WorkspaceMethod } from './WorkspaceMethod'
import { useVerification } from './useVerification'
import { loadPdfSample, pdfRules, type DocumentReport } from './granthDemo'
import { openLocalPdf, type PDFDocumentProxy } from './localPdf'
import { PdfReader } from './PdfReader'
import type { ReviewExtracted, Verify } from './types'

const steps=['Process document','Extract text','Identify factual claims','Discover evidence','Assess claims','Prepare report']
const maxMB=pdfRules.maxBytes/1024/1024
type Selection={file:File;doc:PDFDocumentProxy}

function ExtractedContent({report,openPage}: {report:DocumentReport;openPage:(page:number)=>void}) {
  const [status,setStatus]=useState('')
  if(!report.extractedText.trim())return <p>{report.extractionNote || 'No text was returned. If this is a scan, try a PDF with selectable text.'}</p>
  return <details className="pdf-extracted" open={report.extractedText.length<800}>
    <summary>Extracted document text</summary>
    {report.pages?.length ? report.pages.map((section,index)=><section key={index}>
      <button className="back" onClick={()=>openPage(section.page)}>View page {section.page}</button>
      <p dir="auto">{section.text}</p>
    </section>) : <p dir="auto">{report.extractedText}</p>}
    <button className="back" onClick={async()=>{
      try {await navigator.clipboard.writeText(report.extractedText);setStatus('Document text copied.')}
      catch {setStatus('Clipboard access is unavailable. Select and copy the text above.')}
    }}>Copy extracted text</button>
    <p role="status">{status}</p>
  </details>
}

export function Granth({back,verify,reviewExtracted}:{back:()=>void;verify:Verify<File,DocumentReport>;reviewExtracted:ReviewExtracted}) {
  const {options,setOptions,state,submit,cancel,reset,retrySeconds}=useVerification(verify)
  const [selection,setSelection]=useState<Selection|null>(null)
  const [page,setPage]=useState(1)
  const [note,setNote]=useState('')
  const [loading,setLoading]=useState(false)
  const [drag,setDrag]=useState(false)
  const root=useRef<HTMLElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const browse=useRef<HTMLButtonElement>(null)
  const job=useRef<AbortController|null>(null)
  const documentRef=useRef<PDFDocumentProxy|null>(null)
  const busy=state.phase==='loading'||state.phase==='submitting'
  const locked=busy||loading
  const report=state.phase==='success'?state.report:null
  useEffect(()=>()=>{job.current?.abort();void documentRef.current?.destroy().catch(()=>{})},[])
  useLayoutEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
    const scope=gsap.context(()=>{
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.vachan-reveal',{opacity:0,y:10,duration:.45,stagger:.06,clearProps:'opacity,transform'})
        .from('h1',{clipPath:'inset(0 0 100% 0)',duration:.54,clearProps:'clipPath'},.04)
        .from('.vachan-art .rotors',{scale:.76,duration:.85,clearProps:'scale'},.05)
        .from('.vachan-art .ribbons',{skewY:-4,scaleX:.93,duration:.75,clearProps:'transform'},.08)
    },root)
    return ()=>scope.revert()
  },[])
  useLayoutEffect(()=>{if(report)root.current?.querySelector<HTMLElement>('#report-title')?.focus()},[report])
  async function select(read:(signal:AbortSignal)=>Promise<File>){
    if(busy)return
    job.current?.abort()
    const controller=new AbortController()
    job.current=controller
    setLoading(true);setNote('')
    let task:Awaited<ReturnType<typeof openLocalPdf>>|undefined
    const destroy=()=>{void task?.destroy().catch(()=>{})}
    try{
      const file=await read(controller.signal)
      if(!file.name.toLowerCase().endsWith('.pdf')&&file.type!=='application/pdf')throw new Error('Choose a PDF document.')
      if(!file.size||file.size>pdfRules.maxBytes)throw new Error('Choose a nonempty PDF up to '+maxMB+' MB.')
      task=await openLocalPdf(file,controller.signal)
      controller.signal.addEventListener('abort',destroy,{once:true})
      controller.signal.throwIfAborted()
      const doc=await task.promise
      controller.signal.throwIfAborted()
      if(pdfRules.maxPages&&doc.numPages>pdfRules.maxPages)throw new Error('Choose a PDF with no more than '+pdfRules.maxPages+' pages.')
      let hasText=false
      for(let page=1;page<=doc.numPages&&!hasText;page++){
        const data=await (await doc.getPage(page)).getTextContent()
        controller.signal.throwIfAborted()
        hasText=data.items.some(item=>'str' in item && item.str.trim().length>0)
      }
      if(!hasText)throw new Error('Choose a PDF with selectable text. For a scanned page, try uploading an image in DRISHTI.')
      void documentRef.current?.destroy().catch(()=>{})
      documentRef.current=doc
      setSelection({file,doc});setPage(1);reset()
      task=undefined
    }catch(error){
      destroy()
      if(!controller.signal.aborted){
        const message=error instanceof Error?error.message:''
        setNote(error instanceof Error&&error.name==='PasswordException'?'This PDF is password protected. Open an unlocked copy to preview it.':
          message.startsWith('Choose')||message.startsWith('This file')||message.startsWith('The sample')?message:'This PDF could not be opened. It may be damaged or use an unsupported format.')
      }
    }finally{
      controller.signal.removeEventListener('abort',destroy)
      if(job.current===controller&&!controller.signal.aborted){job.current=null;setLoading(false)}
    }
  }
  const selectFile=(file?:File)=>{if(file)void select(async()=>file)}
  function remove(){
    const previous=documentRef.current
    documentRef.current=null
    setSelection(null);setPage(1);setNote('');reset()
    void previous?.destroy().catch(()=>{})
    browse.current?.focus()
  }
  function showPage(number:number){
    if(!selection||!Number.isInteger(number)||number<1||number>selection.doc.numPages)return
    setPage(number)
    root.current?.querySelector<HTMLElement>('.pdf-viewport')?.focus()
  }
  if(busy) return <Analysis mode="granth" preview={selection?.file.name || 'PDF'} steps={plan(steps,options)} cancel={cancel} back={back} options={options}/>
  return <main ref={root} className="vachan granth" data-dragging={drag} data-report={Boolean(report)}>
    <section className="vachan-body">
      <button className="back vachan-reveal" onClick={back}><ArrowLeft/>Verification tools</button>
      <div className="vachan-identity"><ToolIdentity tool={tools[3]}/></div>
      <h1 tabIndex={-1} className="vachan-reveal">PDF Verification</h1>
      {!report&&<p className="intro-note vachan-reveal">Check an unlocked PDF with selectable text, up to 30 pages. For scanned pages, try DRISHTI.</p>}
      <div className="drishti-controls vachan-reveal">
        <div className="document-tray" role="group" aria-label="Document submission"
          onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect=locked||report?'none':'copy';if(!locked&&!report)setDrag(true)}}
          onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDrag(false)}}
          onDrop={event=>{event.preventDefault();setDrag(false);if(!locked&&!report)selectFile(event.dataTransfer.files[0])}}>
          {selection ? <>
            <div className="image-file"><strong>{selection.file.name}</strong><span>{(selection.file.size/1024).toFixed(1)} KB · {selection.doc.numPages} {selection.doc.numPages===1?'page':'pages'}</span></div>
            <PdfReader key={selection.doc.fingerprints.join(':')} doc={selection.doc} page={page} go={setPage}/>
          </> : <div className="document-empty">
            <div className="document-stack" aria-hidden="true"><span/><span/><span><FileText/></span></div>
            <h2>{drag?'Release to open PDF':'Drop a PDF here'}</h2><p>PDF · Up to {maxMB} MB · 30 pages · Selectable text</p>
          </div>}
          {!report&&<div className="editor-actions image-actions">
            <input ref={input} type="file" hidden accept=".pdf,application/pdf" onChange={event=>{selectFile(event.target.files?.[0]);event.target.value=''}}/>
            <button ref={browse} disabled={locked} onClick={()=>input.current?.click()}><Upload/>{selection?'Replace document':'Browse files'}</button>
            {selection&&<button disabled={locked} onClick={remove}>Remove document</button>}
          </div>}
        </div>
        {!report&&<>
          <button disabled={locked} className="example-action" onClick={()=>void select(loadPdfSample)}>Load sample PDF <ArrowUpRight/></button>
          <div className="image-feedback" role="status">{loading?'Opening PDF…':note||(state.phase==='error'?state.message:state.phase==='cancelled'?'Stopped waiting. The document is ready to retry.':'')}</div>
          <CheckOptions options={options} setOptions={setOptions} retrySeconds={retrySeconds}/>
          <button className="start" disabled={!selection||locked||retrySeconds>0} onClick={()=>selection&&void submit(selection.file)}>{state.phase==='error'||state.phase==='cancelled'?'Retry check':'Run analysis'}<span><ArrowUpRight/></span></button>
        </>}
      </div>
    </section>
    {state.phase==='success' ? <div className="document-report"><Results report={state.report} mode="granth" browserSeconds={state.browserSeconds}
      review={{text:state.report.extractedText,onReview:reviewExtracted}}
      another={()=>{remove();requestAnimationFrame(()=>browse.current?.focus())}} edit={()=>{reset();requestAnimationFrame(()=>browse.current?.focus())}}
      source={<ExtractedContent report={state.report} openPage={showPage}/>}/></div> :
      <WorkspaceMethod back={back} busy={busy} position={drag?4:3} steps={plan(steps,options)} mode={options.mode} description="Granth checks claims from PDF content by comparing extracted text with source evidence."/>}
  </main>
}
