import type { Evidence, Report } from './types'

export type WebsiteEvidence = Evidence & {
  relationship?: 'Supporting' | 'Contradicting' | 'Context'
  published?: string|null
  relevance?: string
}
export type WebsiteArticle = {
  pageTitle?:string; headline?:string|null; author?:string; published?:string|null
  description?:string; image?:{url:string;alt:string}; content?:string
  passages?:{id:string;text:string}[]
}
export type WebsiteReport = Omit<Report,'claims'> & {
  url:string; article?:WebsiteArticle|null; extraction?:'empty'|'unavailable'|'restricted'|'failed'
  claims:(Omit<Report['claims'][number],'evidence'>&{passageIds?:string[];evidence:WebsiteEvidence[]})[]
}
export const sampleUrl='https://www.nasa.gov/mission/apollo-11/'
