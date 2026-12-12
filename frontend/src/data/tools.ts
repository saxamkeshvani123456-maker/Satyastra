import { AudioLines, FileText, Globe, Image, Type } from 'lucide-react'

export const tools = [
  { id: 'vachan', name: 'VACHAN', label: 'Text Verification', detail: 'Check a written claim against evidence.', icon: Type },
  { id: 'drishti', name: 'DRISHTI', label: 'Image Verification', detail: 'Extract text from an image with OCR and fact-check its claims.', icon: Image },
  { id: 'shruti', name: 'SHRUTI', label: 'Audio Verification', detail: 'Transcribe an audio recording and check the claims in its transcript.', icon: AudioLines },
  { id: 'granth', name: 'GRANTH', label: 'PDF Verification', detail: 'Check claims from the content of a PDF document.', icon: FileText },
  { id: 'sutra', name: 'SUTRA', label: 'URL Verification', detail: 'Verify claims from a webpage using its URL.', icon: Globe },
] as const
export type Tool = typeof tools[number]

