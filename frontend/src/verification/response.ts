import type { Claim, Evidence, Options, Report, Scam } from './types'

export const modes = ['combined', 'fact', 'scam'] as const
export const depths = ['quick', 'deep'] as const

function invalid(): never {
  throw new Error('Satyastra returned an unreadable report. Retry the check.')
}

export function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid()
  return value as Record<string, unknown>
}

export function string(value: unknown): string {
  if (typeof value !== 'string') invalid()
  return value
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid()
  return value
}

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalid()
  return value
}

function count(value: unknown): number {
  const parsed = number(value)
  if (!Number.isSafeInteger(parsed)) invalid()
  return parsed
}

function oneOf<const Value extends string>(value: unknown, choices: readonly Value[]): Value {
  return choices.find(choice => choice === value) ?? invalid()
}

function list<Value>(value: unknown, parse: (entry: unknown) => Value): Value[] {
  if (!Array.isArray(value)) invalid()
  return value.map(parse)
}

export function nullable<Value>(value: unknown, parse: (entry: unknown) => Value): Value | null {
  return value == null ? null : parse(value)
}

function evidence(value: unknown): Evidence {
  const row = record(value)
  return {
    title: string(row.title), url: string(row.url), excerpt: string(row.excerpt),
    relationship: row.relationship == null ? undefined : oneOf(row.relationship, ['Supporting', 'Contradicting', 'Context']),
    published: nullable(row.published, string), relevance: row.relevance == null ? undefined : string(row.relevance),
  }
}

function claim(value: unknown): Claim {
  const row = record(value)
  return {
    text: string(row.text),
    verdict: oneOf(row.verdict, ['Supported', 'Contradicted', 'Mixed', 'Insufficient Evidence']),
    confidence: nullable(row.confidence, value => oneOf(value, ['Low', 'Medium', 'Moderate', 'High'])),
    explanation: string(row.explanation), evidence: list(row.evidence, evidence), limitations: list(row.limitations, string),
    priority: nullable(row.priority, string), validity: nullable(row.validity, string), context: nullable(row.context, string),
  }
}

function scam(value: unknown): Scam {
  const row = record(value)
  const score = count(row.score)
  if (score > 100) invalid()
  return {
    score, risk_level: oneOf(row.risk_level, ['Low', 'Moderate', 'High', 'Severe']), conclusion: string(row.conclusion),
    language: string(row.language), document_context: string(row.document_context),
    categories: list(row.categories, string), referenced_categories: list(row.referenced_categories, string),
    actions: list(row.actions, string), limitations: list(row.limitations, string), ai_context: string(row.ai_context),
    indicators: list(row.indicators, entry => {
      const item = record(entry)
      return { id: string(item.id), points: count(item.points), phrase: string(item.phrase) }
    }),
    suspicious_urls: list(row.suspicious_urls, entry => {
      const item = record(entry)
      return { url: string(item.url), indicators: list(item.indicators, string) }
    }),
    referenced_mentions: row.referenced_mentions == null ? undefined : list(row.referenced_mentions, entry => {
      const item = record(entry)
      return { context: string(item.context), categories: list(item.categories, string), quoted: boolean(item.quoted), negated: boolean(item.negated) }
    }),
    references: row.references == null ? undefined : list(row.references, string),
    disputed_offers: row.disputed_offers == null ? undefined : list(row.disputed_offers, string),
    api_requests: nullable(row.api_requests, count), processing_seconds: nullable(row.processing_seconds, number),
  }
}

export function parseReport(row: Record<string, unknown>, options: Options): Report {
  const analysis = oneOf(row.analysis, modes)
  const depth = nullable(row.depth, value => oneOf(value, depths))
  const claims = list(row.claims, claim)
  const screening = nullable(row.scam, scam)
  if (analysis !== options.mode || depth !== (analysis === 'scam' ? null : options.depth)
    || (analysis === 'fact' ? screening !== null : screening === null) || (analysis === 'scam' && claims.length)) invalid()
  return {
    original: string(row.original), analysis, depth, claims, scam: screening, partial: boolean(row.partial),
    limitations: list(row.limitations, string), verified: string(row.verified), published: nullable(row.published, string),
    modified: nullable(row.modified, string), distinct: nullable(row.distinct, count), seconds: number(row.seconds),
    requests: count(row.requests), extracted: nullable(row.extracted, count), nli: nullable(row.nli, string),
  }
}
