import { useMemo, useRef, useState } from 'react'
import { Copy, Download, FileText, X } from 'lucide-react'
import type { Tool } from '../data/tools'
import type { Report } from './types'
import { downloadReport, projectExport, type ExportFormat, type ExportScope } from './reportExport'

export function ShareReport({report,tool}:{report:Report;tool:Tool['id']}) {
  const [scope,setScope]=useState<ExportScope>('summary')
  const [format,setFormat]=useState<ExportFormat>('md')
  const [opened,setOpened]=useState(false)
  const [status,setStatus]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const trigger=useRef<HTMLButtonElement>(null)
  const projection=useMemo(()=>opened?projectExport(report,tool,scope):null,[opened,report,tool,scope])

  function open() {
    setScope('summary');setFormat('md');setStatus('');setOpened(true)
    dialog.current?.showModal()
  }

  async function copy() {
    if (!projection) return
    try { await navigator.clipboard.writeText(projection[format]); setStatus(`${projection.name} copied.`) }
    catch { setStatus('Clipboard access is unavailable. Download the report or select its preview text.') }
  }

  return <>
    <button className="back share-trigger" ref={trigger} onClick={open}><FileText aria-hidden="true"/>Share report</button>
    <dialog className="share-dialog" ref={dialog} aria-labelledby="share-title" onClose={()=>{setOpened(false);trigger.current?.focus()}}>
      <div className="share-shell">
        <header><h2 id="share-title">Share investigation</h2>
          <button autoFocus className="back" aria-label="Close sharing" onClick={()=>dialog.current?.close()}><X aria-hidden="true"/></button>
        </header>
        <fieldset className="share-scope">
          <legend>Report contents</legend>
          {(['summary','full'] as const).map(value=><label key={value}>
            <input type="radio" name="export-scope" value={value} checked={scope===value} onChange={()=>{setScope(value);setStatus('')}}/>
            <span>{value==='summary'?'Summary report':'Full investigation report'}</span>
          </label>)}
        </fieldset>
        <p>{scope==='summary'
          ? 'Includes the check settings, date, counts and scores shown below. Review before sharing. A summary can still disclose that an investigation took place.'
          : 'Includes the submitted input, filenames or address, extracted text, claims, and evidence where available. Review for private information before sharing.'}</p>
        <label className="share-format">Preview and copy format
          <select value={format} onChange={event=>{setFormat(event.target.value as ExportFormat);setStatus('')}}>
            <option value="md">Markdown</option><option value="json">JSON</option>
          </select>
        </label>
        {projection&&<>
          <pre key={`${scope}-${format}`} tabIndex={0} className="share-paper" aria-label="Exact export preview">{projection[format]}</pre>
          <div className="share-actions">
            <button className="back" onClick={()=>void copy()}><Copy aria-hidden="true"/>{scope==='summary'?'Copy summary':'Copy full report'}</button>
            <button className="back" onClick={()=>downloadReport(projection.json,projection.filename,'json')}><Download aria-hidden="true"/>Download JSON</button>
            <button className="back" onClick={()=>downloadReport(projection.md,projection.filename,'md')}><Download aria-hidden="true"/>Download Markdown</button>
          </div>
        </>}
        <p className="share-feedback" role="status">{status}</p>
      </div>
    </dialog>
  </>
}
