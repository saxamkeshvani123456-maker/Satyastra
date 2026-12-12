import sample from '../assets/artwork/drishti-example.png'

export const imageRules = {
  maxBytes: 10 * 1024 * 1024,
  mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
}
export async function loadSample(signal?: AbortSignal) {
  const response = await fetch(sample, {signal})
  if (!response.ok) throw new Error('The sample image could not be loaded. Try again.')
  return new File([await response.blob()], 'drishti-example.png', {type:'image/png'})
}
