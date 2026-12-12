import sample from '../assets/artwork/granth-example.pdf?no-inline'
import type { Report } from './types'

export const pdfRules: { maxBytes: number; maxPages?: number } = { maxBytes:25*1024*1024, maxPages:30 }
export type DocumentReport = Report & { extractedText:string; extractionNote?:string; pages?:{page:number;text:string}[] }

export async function loadPdfSample(signal?:AbortSignal) {
  const response=await fetch(sample,{signal})
  if(!response.ok) throw new Error('The sample PDF could not be loaded.')
  return new File([await response.blob()],'granth-example.pdf',{type:'application/pdf'})
}
