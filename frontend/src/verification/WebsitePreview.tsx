import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { WebsiteArticle, WebsiteReport } from './sutraDemo'
import { safeWebLink } from './websiteUrl'

const messages = {
  empty:'No article text was returned.',
  unavailable:'The website could not be reached.',
  restricted:'The website reported restricted access. Article text is unavailable.',
  failed:'Article extraction could not be completed.',
}

export function WebsitePreview({report,activePassage}: {report:WebsiteReport;activePassage:string|null}) {
  const [notice,setNotice]=useState('')
  const article=report.article
  const url=safeWebLink(report.url)
  const text=article?.passages?.map(item=>item.text).join('\n\n') || article?.content
  const completeText=article?.content || text
  const image=safeImage(article?.image)
  return <section className="website-preview" aria-labelledby="article-title">
    <p className="section-label">{article?'Article preview':'Address preview'}{url ? ' · '+url.hostname:''}</p>
    <h2 id="article-title">{article?.headline || article?.pageTitle || 'Website content'}</h2>
    {article?.pageTitle&&article.headline&&<p>{article.pageTitle}</p>}
    {(article?.author||article?.published)&&<p>{[article?.author,article?.published].filter(Boolean).join(' · ')}</p>}
    {article?.description&&<p>{article.description}</p>}
    {image&&<img className="article-image" src={image} alt={article?.image?.alt || ''} loading="lazy" referrerPolicy="no-referrer"/>}
    <dl className="source-address"><dt>Submitted URL</dt><dd>{report.original}</dd>
      {report.original!==report.url&&<><dt>Normalized URL</dt><dd>{report.url}</dd></>}
    </dl>
    {article&&url&&!report.scam?.suspicious_urls.length&&<a className="back" href={url.href} target="_blank" rel="noopener noreferrer">Open original website <ArrowUpRight/></a>}
    {text?<details open={Boolean(activePassage)||text.length<850} className="article-content">
      <summary>Article text</summary>
      {article?.passages?.length ? article.passages.map(item=><p id={'article-'+item.id} key={item.id} tabIndex={-1} dir="auto" data-active={item.id===activePassage}>{item.text}</p>) : <p dir="auto">{text}</p>}
      {completeText!==text&&<details><summary>Full article</summary><p dir="auto">{completeText}</p></details>}
      <button className="back" onClick={async()=>{try{await navigator.clipboard.writeText(completeText||text);setNotice('Article text copied.')}catch{setNotice('Clipboard access is unavailable. Select and copy the text above.')}}}>Copy article text</button>
      {notice&&<p role="status">{notice}</p>}
    </details>:<p>{report.extraction?messages[report.extraction]:'The page content was not assessed.'}</p>}
  </section>
}

function safeImage(image:WebsiteArticle['image']){
  // Future adapters can provide a same-origin, approved image URL.
  if(!image || !image.url.startsWith('/'))return null
  try {
    const url=new URL(image.url,location.origin)
    return url.origin===location.origin ? url.href : null
  } catch {return null}
}

