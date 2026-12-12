import type { ImageReport, Report } from './types'
import { safeWebLink } from './websiteUrl'

// Encode HTML and escape Markdown punctuation in submitted and adapter text.
const text=(value:string)=>value
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/[\\`*_{}\[\]()#!|~]/g,'\\$&')

export function makeMarkdown(report:Report,mode:string,extra:string[]) {
  const scam=report.scam
  return [
    '# Satyastra · '+mode.toUpperCase(),
    [report.analysis,report.depth,report.verified,report.seconds+' s',report.requests+' API requests'].filter(Boolean).join(' · '),
    ...(report.published?['Published: '+report.published]:[]),
    ...(report.distinct!=null?['Distinct evidence articles: '+report.distinct]:[]),
    ...(scam?['## Scam screening',scam.score+'/100 · '+scam.risk_level+' risk',text(scam.conclusion),text(scam.document_context),
      'Detected patterns: '+text(scam.categories.join(', ')||'None detected'),
      'Referenced scams: '+text(scam.referenced_categories.join(', ')||'None detected'),
      ...scam.indicators.map(item=>text(item.id+' (+'+item.points+') · '+item.phrase)),
      ...scam.suspicious_urls.map(item=>text(item.url+' · '+item.indicators.join(', '))),
      text(scam.ai_context),'### What to do next',...scam.actions.map(text),
      'A score of zero does not guarantee safety.',...scam.limitations.map(text)]:[]),
    ...(report.partial?['Status: Partial report']:[]),
    '## Submitted input',text(report.original),
    ...('extractedText' in report?['## Extracted text',text((report as ImageReport).extractedText||'No readable text.')]:[]),
    ...('transcript' in report?['## Transcript',text(String(report.transcript||'No transcript.'))]:[]),
    ...extra.map(value=>value.startsWith('## ')?'## '+text(value.slice(3)):text(value)),
    ...(report.analysis==='scam'||report.claims.length?[]:['No assessed claims.']),
    ...report.claims.flatMap((claim,index)=>[
      '## Claim '+(index+1),text(claim.text),
      claim.verdict+(claim.confidence?' · '+(claim.confidence==='Moderate'?'Medium':claim.confidence)+' confidence':''),
      text(claim.validity||''),text(claim.explanation), ...(claim.limitations||[]).map(text),
      ...claim.evidence.flatMap(source=>[
        text(source.title),safeWebLink(source.url)?.href||'',
        ...(source.relationship?[source.relationship]:[]),
        ...(source.published?[text(source.published)]:[]),
        text(source.excerpt),...(source.relevance?[text(source.relevance)]:[]),
      ]),
    ]),
    '## Limitations',...report.limitations.map(text),
  ].filter(Boolean).join('\n\n')
}

export function downloadReport(report:Report,mode:string,format:'json'|'md',markdown:string) {
  const body=format==='json'?JSON.stringify({...report,mode},null,2):markdown
  const url=URL.createObjectURL(new Blob([body],{type:format==='json'?'application/json':'text/markdown'}))
  const link=document.createElement('a')
  link.href=url
  link.download='satyastra-'+mode + '-report.'+format
  link.click()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}

