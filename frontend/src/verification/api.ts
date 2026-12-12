import type { Tool } from '../data/tools'
import type { Report, Verify } from './types'
import type { WebsiteReport } from './sutraDemo'

type Website = {original:string; url:string}

export function verifier<Input extends File|string|Website, Output extends Report>(tool: Tool['id']):Verify<Input,Output> {
  return async (input, signal, options) => {
    const data = new FormData()
    data.set('tool',tool)
    data.set('mode',options.mode)
    data.set('depth',options.depth)
    data.set('language',options.language)
    if (input instanceof File) data.set('file',input)
    else data.set('value',typeof input==='string'?input:input.url)
    let response:Response
    try {
      response=await fetch('/api/verify',{method:'POST', body:data, signal, headers:{'X-Satyastra':'1'}})
    } catch {
      throw new Error('Cannot reach Satyastra. Start python web_app.py and retry.')
    }
    const result = await response.json().catch(()=>null)
    if(!response.ok || !result || !Array.isArray(result.claims)){
      throw new Error(result?.error || 'Verification service unavailable. Check that python web_app.py is running.')
    }
    if(typeof input!=='string' && !(input instanceof File)) result.original=input.original
    return result
  }
}

export const verifyWebsite=verifier<Website,WebsiteReport>('sutra')
