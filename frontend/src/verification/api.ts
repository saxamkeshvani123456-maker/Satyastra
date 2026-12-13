import type { Tool } from '../data/tools'
import type { ImageReport, Report, Verify } from './types'
import type { AudioReport } from './shrutiDemo'
import type { DocumentReport } from './granthDemo'
import type { WebsiteReport } from './sutraDemo'
import { nullable, parseReport, record, string } from './response'

type Website = {original:string; url:string}

const guidance: Record<number, string> = {
  400: 'Review the input and try again.',
  403: 'Open Satyastra on its configured origin and retry.',
  413: 'Choose a smaller input and try again.',
  429: 'The service is busy or has reached its request limit.',
  500: 'Processing failed. Retry or try another input.',
  503: 'Verification is temporarily unavailable. Retry or choose Scam-check for local screening.',
}

export class VerificationError extends Error {
  constructor(message: string, readonly retryAt = 0) { super(message) }
}

function retryDeadline(header: string | null): number {
  if (!header) return 0
  const now = Date.now()
  const date = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header)
  return Number.isFinite(date) && date > now ? date : 0
}

function verifier<Input extends File|string|Website, Output extends Report>(
  tool: Tool['id'], project: (row: Record<string, unknown>, report: Report) => Output,
): Verify<Input,Output> {
  return async (input, signal, options) => {
    const data = new FormData()
    data.set('tool',tool)
    data.set('mode',options.mode)
    data.set('depth',options.depth)
    data.set('language',options.language)
    if (input instanceof File) data.set('file',input)
    else data.set('value',typeof input==='string'?input:input.url)
    let response: Response
    try {
      response = await fetch('/api/verify',{method:'POST', body:data, signal, headers:{'X-Satyastra':'1'}})
    } catch {
      signal.throwIfAborted()
      throw new Error('Cannot reach Satyastra. Check the server connection and retry.')
    }
    const result: unknown = await response.json().catch(()=>null)
    if (!response.ok) {
      const fallback = guidance[response.status] || 'Verification is unavailable. Try again shortly.'
      const detail = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
        ? result.error.trim() : ''
      const message = detail ? (response.status===503 ? `${detail} Choose Scam-check for local screening.` : detail) : fallback
      throw new VerificationError(message, retryDeadline(response.headers.get('Retry-After')))
    }
    const row = record(result)
    return project(row, parseReport(row, options))
  }
}

export const verifyText = verifier<string, Report>('vachan', (_, report) => report)
export const verifyImage = verifier<File, ImageReport>('drishti', (row, report) => ({...report, extractedText: string(row.extractedText)}))
export const verifyPdf = verifier<File, DocumentReport>('granth', (row, report) => ({...report, extractedText: string(row.extractedText)}))
export const verifyAudio = verifier<File, AudioReport>('shruti', (row, report) => ({...report, transcript: string(row.transcript)}))
export const verifyWebsite = verifier<Website, WebsiteReport>('sutra', (row, report) => ({
  ...report, url: string(row.url), article: nullable(row.article, value => {
    const article = record(value)
    return { headline: nullable(article.headline, string), content: string(article.content), published: nullable(article.published, string) }
  }),
}))
