import type { MouseEvent } from 'react'

export const editorialLinks = [
  { label:'About', hash:'#/about' },
  { label:'Methodology', hash:'#/methodology' },
  { label:'Contact', hash:'#/contact' },
] as const

export type Navigate = (hash:string, shared?:boolean)=>void
export function followRoute(event:MouseEvent<HTMLAnchorElement>, navigate:Navigate, hash:string) {
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return
  event.preventDefault()
  navigate(hash,true)
}
