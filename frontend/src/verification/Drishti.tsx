import { CheckOptions, plan } from './CheckOptions'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Clipboard, Image, Upload } from 'lucide-react'
import gsap from 'gsap'
import { ToolIdentity } from '../components/ToolPicker'
import { tools } from '../data/tools'
import { Results } from './Results'
import { Analysis } from './Analysis'
import { WorkspaceMethod } from './WorkspaceMethod'
import { useVerification } from './useVerification'
import { imageRules, loadSample } from './drishtiDemo'
import type { ImageReport, ReviewExtracted, Verify } from './types'

const steps = ['Process image','Extract text through OCR','Identify factual claims','Discover evidence','Assess claims','Prepare report']
const maxMegabytes = imageRules.maxBytes / (1024 * 1024)

function ImageEvidence({ report, url }: {report:ImageReport; url:string}) {
  const [notice,setNotice] = useState('')
  return <section className="ocr-source" aria-label="Image and extracted text">
    <figure>
      <div className="ocr-image"><img src={url} alt="Original submitted image"/>
        {report.regions?.map((region,index)=><span key={index} aria-hidden="true" style={{
          left:region.x*100+'%',top:region.y*100+'%',width:region.width*100+'%',height:region.height*100+'%',
        }}/>)}
      </div>
      <figcaption>{report.original}</figcaption>
    </figure>
    <h3>Extracted text</h3>
    <p className="ocr-text" dir="auto">{report.extractedText || report.extractionNote || 'No readable text was extracted. Try a sharper image with clearly visible text.'}</p>
    {report.extractedText && <button className="back" onClick={async()=>{
      try {await navigator.clipboard.writeText(report.extractedText);setNotice('Extracted text copied.')}
      catch {setNotice('Clipboard access is unavailable. Select and copy the text above.')}
    }}><Clipboard/>Copy extracted text</button>}
    <p role="status">{notice}</p>
  </section>
}

export function Drishti({back, verify, reviewExtracted}: {back:()=>void; verify:Verify<File,ImageReport>; reviewExtracted:ReviewExtracted}) {
  const {options,setOptions,state, submit, cancel, reset, retrySeconds} = useVerification(verify)
  const [upload,setUpload] = useState<{file:File; url:string} | null>(null)
  const [feedback,setFeedback] = useState('')
  const [dragging,setDragging] = useState(false)
  const [checking,setChecking] = useState(false)
  const root = useRef<HTMLElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const browse = useRef<HTMLButtonElement>(null)
  const job = useRef<AbortController | null>(null)
  const previewUrl = useRef('')
  const busy = state.phase === 'loading' || state.phase === 'submitting'
  const locked = busy || checking
  useEffect(() => () => {job.current?.abort(); if(previewUrl.current) URL.revokeObjectURL(previewUrl.current)}, [])
  useLayoutEffect(()=>{
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const scope=gsap.context(()=>{
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.vachan-reveal',{opacity:0,y:9,duration:.48,stagger:.055,clearProps:'opacity,transform'})
        .from('.drishti h1',{clipPath:'inset(0 0 100% 0)',duration:.55,clearProps:'clipPath'},0)
    },root)
    return ()=>scope.revert()
  },[])
  useLayoutEffect(()=>{
    if(state.phase==='success') root.current?.querySelector<HTMLElement>('#report-title')?.focus()
  },[state.phase])
  async function choose(read: (signal:AbortSignal)=>Promise<File>) {
    if(busy) return
    job.current?.abort()
    const controller = new AbortController()
    job.current=controller
    setChecking(true)
    setFeedback('')
    let url=''
    try {
      const file=await read(controller.signal)
      controller.signal.throwIfAborted()
      if(!imageRules.mimeTypes.includes(file.type)) throw new Error('Use a JPEG, PNG, or WebP image.')
      if(!file.size || file.size>imageRules.maxBytes) throw new Error('Choose a nonempty image up to '+maxMegabytes+' MB.')
      url=URL.createObjectURL(file)
      const image=new window.Image()
      image.src=url
      try {await image.decode()} catch {throw new Error('This image could not be opened. Try another copy or file format.')}
      controller.signal.throwIfAborted()
      if(image.naturalWidth * image.naturalHeight > 16_000_000) throw new Error('Choose an image up to 16 megapixels or resize a copy before submitting.')
      if(previewUrl.current) URL.revokeObjectURL(previewUrl.current)
      previewUrl.current=url
      setUpload({file,url})
      url=''
      reset()
    } catch(error) {
      if(!controller.signal.aborted) setFeedback(error instanceof Error?error.message:'The image could not be opened.')
    } finally {
      if(url) URL.revokeObjectURL(url)
      if(job.current===controller && !controller.signal.aborted) {job.current=null;setChecking(false)}
    }
  }
  const chooseFile=(file?:File)=>{if(file) void choose(async()=>file)}
  function remove() {
    if(previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current=''
    setUpload(null);setFeedback('');reset()
    browse.current?.focus()
  }
  async function pasteImage() {
    await choose(async()=>{
      let items:ClipboardItems
      try {items=await navigator.clipboard.read()}
      catch {throw new Error('Clipboard access is unavailable. Paste directly in the upload area or browse for a file.')}
      for(const item of items) {
        const type=item.types.find(value=>imageRules.mimeTypes.includes(value))
        if(type) return new File([await item.getType(type)],'Clipboard image.'+type.split('/')[1],{type})
      }
      throw new Error('The clipboard does not contain a supported image.')
    })
  }
  if(busy) return <Analysis mode="drishti" preview={upload?.file.name || 'Image'} steps={plan(steps,options)} cancel={cancel} back={back} options={options}/>
  return <main ref={root} className="vachan drishti" data-dragging={dragging}>
    <section className="vachan-body">
      <button className="back vachan-reveal" onClick={back}><ArrowLeft/>Verification tools</button>
      <div className="vachan-identity"><ToolIdentity tool={tools[1]}/></div>
      <h1 tabIndex={-1} className="vachan-reveal">Image Verification</h1>
      {state.phase==='success' && upload ? <Results report={state.report} mode="drishti" browserSeconds={state.browserSeconds}
        review={{text:state.report.extractedText,onReview:reviewExtracted}}
        another={()=>{remove();requestAnimationFrame(()=>browse.current?.focus())}} edit={()=>{reset();requestAnimationFrame(()=>browse.current?.focus())}} source={<ImageEvidence report={state.report} url={upload.url}/>}/> : <>
        <p className="intro-note vachan-reveal">Upload a screenshot, poster or photo to check its text for factual claims and scam patterns.</p>
        <div className="vachan-reveal drishti-controls">
          <div className="image-tray" aria-label="Image upload" aria-describedby={upload ? undefined : 'image-rules'} role="group"
            onDragOver={event=>{event.preventDefault();event.dataTransfer.dropEffect=locked?'none':'copy';if(!locked)setDragging(true)}}
            onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false)}}
            onDrop={event=>{event.preventDefault();setDragging(false);if(!locked)chooseFile(event.dataTransfer.files[0])}}
            onPaste={event=>{const file=Array.from(event.clipboardData.files).find(item=>item.type.startsWith('image/'));if(file&&!locked){event.preventDefault();chooseFile(file)}}}>
            <div className="image-stage">
              <div className="image-frame" aria-hidden="true"><i/><i/><i/><i/></div>
              {upload ? <img key={upload.url} src={upload.url} alt="Selected image preview"/> :
                <div className="image-empty"><Image aria-hidden="true"/><h2>{dragging?'Release to add image':'Drop an image here'}</h2><p id="image-rules">JPEG, PNG, or WebP · Up to {maxMegabytes} MB</p></div>}
            </div>
            {upload && <div className="image-file"><strong>{upload.file.name}</strong><span>{new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(upload.file.size/1024)} KB</span></div>}
            <div className="editor-actions image-actions">
              <input hidden ref={input} type="file" accept={imageRules.mimeTypes.join(',')} onChange={event=>{chooseFile(event.target.files?.[0]);event.target.value=''}}/>
              <button ref={browse} disabled={locked} onClick={()=>input.current?.click()}><Upload/>{upload?'Replace image':'Browse files'}</button>
              <button disabled={locked} onClick={()=>void pasteImage()}><Clipboard/>Paste image</button>
              {upload && <button disabled={locked} onClick={remove}>Remove image</button>}
            </div>
          </div>
          <button className="example-action" disabled={locked} onClick={()=>void choose(loadSample)}>Load sample image <ArrowUpRight/></button>
          <div className="image-feedback" role="status">
            {checking?'Checking image…':feedback || (state.phase==='error'?state.message:state.phase==='cancelled'?'Stopped waiting. Your image is ready to retry.':'')}
          </div>
          <CheckOptions options={options} setOptions={setOptions} retrySeconds={retrySeconds}/>
          <button className="start" disabled={!upload||checking||retrySeconds>0} onClick={()=>upload&&void submit(upload.file)}>{state.phase==='error'||state.phase==='cancelled'?'Retry check':'Run analysis'}<span><ArrowUpRight/></span></button>
        </div>
      </>}
    </section>
    <WorkspaceMethod back={back} busy={busy} position={dragging?2:1} steps={plan(steps,options)}
      mode={options.mode} description="Drishti reads text from images with OCR, then assesses factual claims against source evidence."/>
  </main>
}
