export type Verdict = 'Supported' | 'Contradicted' | 'Mixed' | 'Insufficient Evidence'
export type Evidence = {
  title: string; url: string; excerpt: string
  relationship?: 'Supporting' | 'Contradicting' | 'Context'
  published?: string | null
  relevance?: string
}
export type Claim = {
  priority?:string | null; context?:string | null; validity?:string | null
  text: string
  verdict: Verdict
  confidence?: 'Low' | 'Medium' | 'Moderate' | 'High' | null
  explanation: string
  evidence: Evidence[]
  limitations?: string[]
}
// The existing HTTP contract carries operational status in these server-generated explanations.
export function isIncompleteClaim(claim: Claim) {
  return /^(?:Assessment|Evidence search) incomplete\./.test(claim.explanation)
}
export type Options = { mode:'combined'|'fact'|'scam'; depth:'quick'|'deep'; language:'auto'|'hi'|'en' }
export type Scam = {
  score:number; risk_level:'Low'|'Moderate'|'High'|'Severe'; conclusion:string; language:string; document_context:string
  categories:string[]; referenced_categories:string[]; actions:string[]; limitations:string[]
  indicators:{id:string; points:number; phrase:string}[]
  suspicious_urls:{url:string; indicators:string[]}[]; ai_context:string
  referenced_mentions?:{context:string;categories:string[];quoted:boolean;negated:boolean}[]
  references?:string[]; api_requests?:number|null; processing_seconds?:number|null
  disputed_offers?:string[]
}
export type Report = {
  original:string; claims:Claim[]; limitations:string[]; partial:boolean; scam?:Scam|null
  analysis:Options['mode']; depth?:Options['depth']|null; verified:string; published?:string|null
  modified?:string|null; distinct?:number|null; seconds:number; requests:number; extracted?:number|null; nli?:string|null
}
export type Verify<Input = string, Output extends Report = Report> = (input: Input, signal: AbortSignal, options:Options) => Promise<Output>
export type ReviewExtracted = (text: string | undefined, trigger: HTMLButtonElement) => void
export type TextRegion = { x: number; y: number; width: number; height: number }
export type ImageReport = Report & { extractedText: string; regions?: TextRegion[]; extractionNote?: string }

