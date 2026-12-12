type Parsed = { url: URL; original: string } | { error: string } | null

export function parseWebsite(value:string): Parsed {
  const original=value.trim()
  if(!original) return null
  if(/[\s\\\u0000-\u001f\u007f]/u.test(original)) return {error:'Enter one URL without spaces or backslashes.'}
  const explicit=/^https?:\/\/[^/?#]/i.test(original)
  if(!explicit && !/^[^:/?#@]+\.[^:/?#@]+(?::\d+)?(?:[/?#]|$)/u.test(original)) {
    return {error:'Enter a website domain or a full HTTP or HTTPS URL.'}
  }
  try {
    const url=new URL(explicit?original:'https://'+original)
    if(!isWebUrl(url) || !url.hostname || url.username || url.password) {
      return {error:'Use an HTTP or HTTPS URL without sign-in details.'}
    }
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

