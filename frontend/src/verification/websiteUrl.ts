type Parsed = { url: URL; original: string } | { error: string } | null

export function parseWebsite(value:string): Parsed {
  const original=value.trim()
  if(!original) return null
  if([...original].length > 4096) return {error:'Use a URL of up to 4,096 characters.'}
  if(/[\s\\\u0000-\u001f\u007f]/u.test(original)) return {error:'Enter one URL without spaces or backslashes.'}
  if(!/^https?:\/\/[^/?#]/i.test(original)) return {error:'Enter the full address starting with http:// or https://.'}
  try {
    const url=new URL(original)
    if(!isWebUrl(url) || !url.hostname || url.username || url.password || original.split(/[/?#]/u)[2]?.includes('@')) {
      return {error:'Use an HTTP or HTTPS URL without sign-in details.'}
    }
    if(url.port && !['80','443'].includes(url.port)) return {error:'Use the default port, 80, or 443.'}
    if(url.href.length > 4096) return {error:'Use an address shorter than 4,096 characters after URL encoding.'}
    return {url,original}
  } catch {return {error:'This address is invalid. Check the domain, port, and path.'}}
}

function isWebUrl(url:URL) {return url.protocol==='https:' || url.protocol==='http:'}

export function safeWebLink(value:string) {
  try {
    const url=new URL(value)
    return isWebUrl(url)&&!url.username&&!url.password ? url : null
  } catch {return null}
}

