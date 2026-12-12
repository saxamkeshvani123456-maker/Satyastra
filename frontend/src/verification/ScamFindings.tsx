import type { Scam } from './types'

export function ScamFindings({scam}:{scam:Scam}) {
  return <section className="scam-findings report-reveal" aria-label="Scam screening" data-risk={scam.risk_level}>
    <div className="risk-overview">
      <div><p className="section-label">Scam screening · {scam.language}</p>
        <h3>{scam.score ? scam.conclusion : 'No direct indicators found'}</h3>
        <p>{scam.document_context}</p>
      </div>
      <div className="risk-grade"><strong>{scam.score}<small>/100</small></strong>
        <span>{scam.risk_level} risk</span></div>
    </div>
    <div className="risk-scale" aria-hidden="true"><span style={{width:scam.score+'%'}}/></div>
    {scam.score===0&&<p>A score of zero does not guarantee safety. Verify the sender independently.</p>}
    {scam.categories.length>0&&<p><b>Detected patterns</b> · {scam.categories.join(' · ')}</p>}
    {scam.referenced_categories.length>0&&<p><b>Scams mentioned in context</b> · {scam.referenced_categories.join(' · ')}</p>}
    {scam.indicators.length>0&&<details>
      <summary>Why this score? ({scam.indicators.length} signals)</summary>
      {scam.indicators.map(signal=><p key={signal.id}><b>+{signal.points}</b> · {signal.id.replaceAll('_',' ')} · <q dir="auto">{signal.phrase}</q></p>)}
      {scam.suspicious_urls.map((link,i)=><p key={i}>{link.url} · {link.indicators.join(', ')}</p>)}
      <p>Scores are capped at 100. {scam.ai_context}</p>
    </details>}
    <h4>What to do next</h4>
    <ul>{scam.actions.map(action=><li key={action}>{action}</li>)}</ul>
  </section>
}
