import type { Tool } from '../data/tools'
import { isIncompleteClaim, type Report } from './types'

export type ExportScope = 'summary' | 'full'
export type ExportFormat = 'json' | 'md'

const date = (value?:string|null) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined

function summary(report:Report) {
  const verdicts = { Supported:0, Contradicted:0, Mixed:0, 'Insufficient Evidence':0 }
  let incompleteClaims=0
  for (const claim of report.claims) {
    if (isIncompleteClaim(claim)) incompleteClaims++
    else verdicts[claim.verdict]++
  }
  return {
    analysis:report.analysis, depth:report.depth ?? undefined, partial:report.partial,
    verified:date(report.verified), assessedClaims:report.claims.length-incompleteClaims, incompleteClaims:incompleteClaims||undefined,
    verdicts:report.analysis==='scam' ? undefined : verdicts,
    scam:report.scam ? { score:report.scam.score, riskLevel:report.scam.risk_level } : undefined,
    serverSeconds:report.seconds, providerAttempts:report.requests,
  }
}

function escapeMarkdown(value:string) {
  return value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/[\\`*_{}\[\]()#!|~]/g,'\\$&').replace(/https?:\/\//gi, url=>url.replace(':','&#58;'))
    .replace(/^(\s*)([-+=]|\d+[.)])(?=\s)/gm,'$1\\$2')
    .replace(/\r?\n/g,'  \n  ')
}

const label = (key:string) => key.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^\w/,char=>char.toUpperCase())

function markdownRows(value:unknown, indent=''):string[] {
  if (Array.isArray(value)) return value.flatMap((item,index)=> {
    if (item!=null && typeof item==='object') return [`${indent}- Entry ${index+1}`, ...markdownRows(item, indent+'  ')]
    return [`${indent}- ${escapeMarkdown(String(item))}`]
  })
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key,item])=>{
    if (item==null || (Array.isArray(item)&&!item.length)) return []
    const heading=`${indent}- **${escapeMarkdown(label(key))}**`
    if (typeof item==='object') return [heading, ...markdownRows(item, indent+'  ')]
    return [`${heading} · ${escapeMarkdown(String(item)).replace(/\n  /g,`\n${indent}  `)}`]
  })
}

export function projectExport(report:Report, tool:Tool['id'], scope:ExportScope) {
  const name=scope==='summary'?'Summary report':'Full investigation report'
  const projected={tool, ...(scope==='summary'?summary(report):report)}
  return {
    name,
    filename:`satyastra-${tool}-${scope}`,
    json:JSON.stringify(projected,null,2),
    md:`# Satyastra · ${name}\n\n${markdownRows(projected).join('\n')}\n`,
  }
}

export function downloadReport(text:string, filename:string, format:ExportFormat) {
  const url=URL.createObjectURL(new Blob([text],{type:format==='json'?'application/json':'text/markdown'}))
  const link=document.createElement('a')
  link.href=url
  link.download=`${filename}.${format}`
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
