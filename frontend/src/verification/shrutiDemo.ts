import sample from '../assets/artwork/shruti-example.wav'
import type { Report } from './types'

export type AudioReport = Report & {
  transcript: string
  transcriptNote?: string
  segments?: { start: number; end: number; text: string }[]
}

export const audioRules = {
  maxBytes: 25 * 1024 * 1024,
  maxSeconds: 180,
  extensions: ['mp3','wav','m4a','ogg','webm'],
}

export async function loadAudioSample(signal?:AbortSignal) {
  const response=await fetch(sample,{signal})
  if(!response.ok) throw new Error('The sample audio could not be loaded.')
  return new File([await response.blob()],'shruti-example.wav',{type:'audio/wav'})
}
