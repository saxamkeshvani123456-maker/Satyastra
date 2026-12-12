export type Verdict = 'Supported' | 'Contradicted' | 'Mixed' | 'Insufficient Evidence'
export type Evidence = {
  title: string; url: string; excerpt: string
  relationship?: 'Supporting' | 'Contradicting' | 'Context'
  published?: string
  relevance?: string
}
export type Claim = {
  priority?:string; context?:string; validity?:string
  text: string
  verdict: Verdict
  confidence?: 'Low' | 'Medium' | 'Moderate' | 'High'
  explanation: string
  evidence: Evidence[]
  limitations?: string[]
}
export type Options = { mode:'combined'|'fact'|'scam'; depth:'quick'|'deep'; language:'auto'|'hi'|'en' }
export type Scam = {
  score:number; risk_level:string; conclusion:string; language:string; document_context:string
  categories:string[]; referenced_categories:string[]; actions:string[]; limitations:string[]
  indicators:{id:string; points:number; phrase:string}[]
  suspicious_urls:{url:string; indicators:string[]}[]; ai_context:string
}
export type Report = {
  original:string; claims:Claim[]; limitations:string[]; partial:boolean; scam?:Scam
  analysis:Options['mode']; depth?:Options['depth']; verified:string; published?:string
  modified?:string; distinct?:number; seconds:number; requests:number; extracted?:number; nli?:string
}
export type Verify<Input = string, Output extends Report = Report> = (input: Input, signal: AbortSignal, options:Options) => Promise<Output>
export type TextRegion = { x: number; y: number; width: number; height: number }
export type ImageReport = Report & { extractedText: string; regions?: TextRegion[]; extractionNote?: string }

