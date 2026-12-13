import { CheckOptions, plan } from './CheckOptions'
import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Clipboard, RotateCcw } from 'lucide-react'
import gsap from 'gsap'
import { WorkspaceMethod } from './WorkspaceMethod'
import { ToolIdentity } from '../components/ToolPicker'
import { tools } from '../data/tools'
import { example } from './demo'
import { sampleTexts } from './textDemoFixtures'
import { useVerification } from './useVerification'
import { Results } from './Results'
import { Analysis } from './Analysis'
import type { Options, Verify } from './types'

const pipeline = ['Process content', 'Extract factual claims', 'Discover evidence', 'Assess claims', 'Prepare report']
export const textLimit = 12000

export function Vachan({ draft, change, back, verify, initialMode, reviewingText }: {
  draft:string; change:(text:string)=>void; back:()=>void; verify:Verify; initialMode:Options['mode']; reviewingText:boolean
}) {
  const {options,setOptions,state, submit, cancel, reset, retrySeconds} = useVerification(verify, initialMode)
  const [notice,setNotice] = useState('')
  const editor = useRef<HTMLTextAreaElement>(null)
  const root = useRef<HTMLElement>(null)
  const busy = state.phase === 'loading' || state.phase === 'submitting'
  const content = draft.trim()
  const wordCount = content ? content.split(/\s+/u).length : 0
  const characterCount = [...content].length
  const tooLong = characterCount > textLimit
  const valid = Boolean(content) && !tooLong
  const shownReport = state.phase === 'success'
  useLayoutEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const context = gsap.context(() => {
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.vachan-reveal',{ opacity:0, y:12, duration:.44, stagger:.065, clearProps:'opacity,transform' },0)
        .from('h1',{clipPath:'inset(0 0 100% 0)',duration:.54,clearProps:'clipPath'},.04)
    },root)
    return () => context.revert()
  },[])
  useLayoutEffect(() => {
    if (shownReport) root.current?.querySelector<HTMLElement>('#report-title')?.focus()
    else if (state.phase === 'error' || state.phase === 'cancelled') editor.current?.focus({preventScroll:true})
  },[state.phase,shownReport])
  function update(value:string) {
    change(value)
    setNotice('')
    reset()
  }
  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      if(!text) {setNotice('The clipboard contains no text.'); return}
      if(editor.current) {
        const { selectionStart, selectionEnd, value } = editor.current
        update(value.slice(0,selectionStart)+text+value.slice(selectionEnd))
        requestAnimationFrame(() => editor.current?.setSelectionRange(selectionStart+text.length,selectionStart+text.length))
      }
    } catch {
      setNotice('Clipboard access is unavailable. Paste directly into the editor using your keyboard or device menu.')
    } finally { editor.current?.focus() }
  }
  if(busy) return <Analysis mode="vachan" preview={draft} steps={plan(pipeline,options)} cancel={cancel} back={back} options={options}/>
  return <main ref={root} className="vachan">
    <section className="vachan-body">
      <button className="back vachan-reveal" onClick={back}><ArrowLeft/>Verification tools</button>
      <div className="vachan-identity"><ToolIdentity tool={tools[0]}/></div>
      <h1 tabIndex={-1} className="vachan-reveal">Text Verification</h1>
      {state.phase === 'success' ? <Results report={state.report} mode="vachan" browserSeconds={state.browserSeconds} another={()=>{update('');requestAnimationFrame(()=>editor.current?.focus())}} edit={()=>{reset();requestAnimationFrame(()=>editor.current?.focus())}}/> : <>
        <p className="vachan-reveal intro-note">{reviewingText?'Review or paste the text below. Submitting it starts a new investigation.':'Enter a claim or message to check the facts, screen for scams, or both.'}</p>
        <form className="vachan-reveal" onSubmit={event=>{event.preventDefault();if(valid && !busy) void submit(draft)}}>
          <div className="editor-frame" data-reviewing={reviewingText}>
            <div className="editor-bar"><label htmlFor="claim">Text to verify</label>
              <div className="editor-actions">
                <button type="button" onClick={()=>void paste()} disabled={busy}><Clipboard/>Paste</button>
                <button type="button" disabled={!draft || busy} onClick={()=>{update('');editor.current?.focus()}}><RotateCcw/>Clear</button>
              </div>
            </div>
            <textarea id="claim" ref={editor} value={draft} readOnly={busy} required aria-invalid={tooLong || undefined} aria-describedby="text-count editor-feedback" placeholder="Type or paste text here…" onChange={event=>update(event.target.value)}/>
            <div className="editor-bar editor-footer">
              <button type="button" className="example-action" disabled={busy} onClick={()=>{update(example);editor.current?.focus()}}>Insert example <ArrowUpRight/></button>
              <output id="text-count" htmlFor="claim">{wordCount.toLocaleString()} {wordCount===1?'word':'words'} · {characterCount.toLocaleString()} / {textLimit.toLocaleString()} characters</output>
            </div>
          </div>
          <div id="editor-feedback" aria-live="polite">
            {tooLong && <p>Remove {characterCount-textLimit} characters to continue.</p>}
            {!content && draft && <p>Enter text other than spaces to continue.</p>}
            {notice && <p>{notice}</p>}
            {state.phase==='error' && <p>{state.message}</p>}
            {state.phase==='cancelled' && <p>Stopped waiting. Your draft is ready to edit or retry.</p>}
          </div>
          <CheckOptions options={options} setOptions={setOptions} retrySeconds={retrySeconds}/>
          <button className="start" disabled={!valid||retrySeconds>0}>{state.phase==='error'||state.phase==='cancelled'?'Retry check':'Run analysis'}<span><ArrowUpRight/></span></button>
          <details className="more-demos"><summary>More examples</summary>
            <div className="editor-actions">{sampleTexts.map(sample=><button key={sample.label} type="button" onClick={()=>{
              update(sample.text);editor.current?.focus()
            }}>{sample.label}</button>)}</div>
          </details>
        </form>
      </>}
    </section>
    <WorkspaceMethod back={back} busy={busy} steps={plan(pipeline,options)}
      mode={options.mode} description="The verification pipeline breaks text into factual claims and documents the evidence, verdicts, and limits for each claim."/>
  </main>
}
