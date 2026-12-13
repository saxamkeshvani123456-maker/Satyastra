import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const browser = await chromium.launch({ executablePath: process.env.SATYASTRA_BROWSER,
  args:process.env.SATYASTRA_SOFTWARE_RENDERING?['--disable-gpu','--renderer-process-limit=1']:undefined })
const origin = `http://${process.env.SATYASTRA_TEST_HOST || '127.0.0.1'}:${Number(process.env.SATYASTRA_TEST_PORT || 8000)}`
const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 900 } })
const page = await context.newPage()
const errors = []
page.on('pageerror', error => errors.push(error.message))
const button = name => page.getByRole('button', { name, exact: true })
const clipboardText = async () => (await page.evaluate(()=>navigator.clipboard.readText())).replaceAll('\r\n','\n')
const api = '**/api/verify'
const screenshots = process.env.SATYASTRA_SCREENSHOTS
function wavFixture(seconds) {
  const sampleRate = 8000
  const dataBytes = seconds * sampleRate * 2
  const wav = Buffer.alloc(dataBytes + 44)
  wav.write('RIFF',0); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(sampleRate,24); wav.writeUInt32LE(sampleRate*2,28)
  wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34)
  wav.write('data',36); wav.writeUInt32LE(dataBytes,40)
  return { name:'over-three-minutes.wav', mimeType:'audio/wav', buffer:wav }
}
async function capture(name,fullPage=false) {
  if (!screenshots) return
  await mkdir(screenshots, {recursive:true})
  await page.screenshot({path:join(screenshots, `${name}.jpg`), type:'jpeg', quality:83, fullPage, animations:'disabled', timeout:15000})
}
async function check() {
  const [response] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/verify')),
    button('Run analysis').press('Enter'),
  ])
  return response
}

try {
  await context.grantPermissions(['clipboard-read','clipboard-write'], { origin })
  await page.goto(`${origin}/`)
  await page.getByRole('heading', { name:'Satyastra', exact:true }).waitFor()
  await capture('01-cinematic-landing')
  await button('Screen a forwarded message').press('Enter')
  await page.locator('#claim').waitFor()
  assert.equal(await button('Scam-check').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByLabel('Check depth').count(), 0)
  await button('Combined').press('Enter')
  await page.getByLabel('Check depth').selectOption('deep')
  await page.getByText(/Follow-up searches can require more processing/).waitFor()
  await capture('02-investigation-options',true)
  await page.goto(`${origin}/#/workspace/vachan`)
  const draft = page.locator('#claim')
  await draft.fill('a'.repeat(12001))
  assert.equal(await button('Run analysis').isDisabled(), true)
  await draft.fill('Scholarship approved! Pay registration fee.')
  await button('Scam-check').press('Enter')
  const real = await check()
  assert.equal(real.status(), 200)
  const screening = await real.json()
  assert.equal(screening.scam.score, 50)
  await page.locator('.scam-findings').waitFor()
  await capture('03-local-scam-report')
  await button('Back to editor').press('Enter')
  assert.equal(await draft.inputValue(), 'Scholarship approved! Pay registration fee.')

  await page.route(api, route => route.fulfill({ json: { claims: ['broken'] } }), { times: 1 })
  await check()
  await page.getByText('Satyastra returned an unreadable report. Retry the check.').waitFor()
  await page.route(api, route => route.fulfill({ status: 429, headers: { 'Retry-After': '2' }, json: { error: 'Try later.' } }), { times: 1 })
  await button('Retry check').press('Enter')
  await page.getByText(/Retry available in \d s/).waitFor()
  assert.equal(await button('Retry check').isDisabled(), true)
  for (let attempt = 0; attempt < 25 && await button('Retry check').isDisabled(); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  assert.equal(await button('Retry check').isDisabled(), false)
  assert.equal(await draft.inputValue(), 'Scholarship approved! Pay registration fee.')

  await page.goto(`${origin}/#/workspace/sutra`)
  const address = page.locator('#website-url')
  for (const invalid of ['example.org', 'https://example.org:9000', 'https://user@example.org', `https://example.org/${'x'.repeat(4100)}`]) {
    await address.fill(invalid)
    assert.equal(await button('Run analysis').isDisabled(), true)
  }
  await address.fill('https://bit.ly/sample')
  assert.equal((await check()).status(), 200)
  await page.getByRole('heading', { name: 'Address screening report' }).waitFor()
  assert.equal(await page.locator('.claim-explorer').count(), 0)
  await button('Paste article text in VACHAN').press('Enter')
  await draft.waitFor()
  assert.equal(await draft.evaluate(element => document.activeElement === element), true)

  const sensitive = 'private-fixture-173@example.invalid'
  const source = 'https://example.org/archive/spring-exhibition'
  const combined = {
    ...screening, original:`Synthetic fixture for browser testing. Contact ${sensitive}.`, analysis:'combined', depth:'quick',
    requests:4, seconds:.482, nli:'Disabled', distinct:2, extracted:1, published:'2024-05-07',
    limitations:['Synthetic provider response for browser testing.'], claims:[{
      text:'The exhibition opened on 12 May 2024.', context:'The spring exhibition opened to the public on 12 May 2024.',
      verdict:'Supported', confidence:'Medium', explanation:`The sample archive records the public opening date. Contact ${sensitive}.`,
      limitations:['The archive gives opening dates for public access.'], priority:'primary', validity:'Historical date assessed as published.',
      evidence:[{title:'Spring exhibition opening notice',url:source,excerpt:'The exhibition welcomes visitors from 12 May 2024.',relationship:'Supporting',relevance:'external',published:'2024-05-07'},
        {title:'May programme archive',url:'https://example.org/archive/may-programme',excerpt:`The archive preserves the published programme. Contact ${sensitive}.`,relationship:'Context',relevance:'external',published:null}],
    }],
  }
  await draft.fill(combined.original)
  await button('Combined').press('Enter')
  await page.route(api, route => route.fulfill({ json:combined }), {times:1})
  await check()
  await page.getByRole('heading', { name:'Evidence and findings' }).waitFor()
  await capture('04-combined-mocked',true)
  const claim = page.getByRole('article', {name:'Claim 1 and evidence'})
  await claim.getByText('Context and temporal validity', {exact:true}).press('Enter')
  await claim.getByText(combined.claims[0].context, {exact:true}).waitFor()
  if(screenshots) await claim.scrollIntoViewIfNeeded()
  await capture('05-claim-context-mocked')
  await page.getByLabel('Relationship').selectOption('Context')
  const evidence = page.locator('.evidence-excerpt')
  await evidence.getByText('May programme archive', {exact:true}).waitFor()
  if(screenshots) await evidence.scrollIntoViewIfNeeded()
  await capture('06-evidence-mocked')
  await button('Copy citation').press('Enter')
  assert.match(await clipboardText(), /may-programme/)

  await button('Share report').press('Enter')
  const dialog = page.getByRole('dialog', {name:'Share investigation'})
  const preview = dialog.getByLabel('Exact export preview')
  const summaryMarkdown = await preview.textContent()
  assert.doesNotMatch(summaryMarkdown, /private-fixture|exhibition|archive|submitted|http/i)
  await capture('07-summary-export-preview')
  await button('Copy summary').press('Enter')
  await dialog.getByText('Summary report copied.').waitFor()
  assert.equal(await clipboardText(),summaryMarkdown)
  for(const format of ['JSON','Markdown']) {
    await dialog.getByLabel('Preview and copy format').selectOption(format==='JSON'?'json':'md')
    const download = page.waitForEvent('download')
    await button(`Download ${format}`).press('Enter')
    const asset = await download
    assert.match(asset.suggestedFilename(), /^satyastra-vachan-summary\.(json|md)$/)
    const contents=await readFile(await asset.path(),'utf8')
    assert.equal(contents,await preview.textContent())
    assert.doesNotMatch(contents,/private-fixture|exhibition|archive|submitted|http/i)
  }
  await dialog.getByRole('radio',{name:'Summary report'}).press('ArrowRight')
  assert.equal(await dialog.getByRole('radio',{name:'Full investigation report'}).isChecked(),true)
  assert.match(await preview.textContent(), /private-fixture-173/)
  await button('Copy full report').press('Enter')
  await dialog.getByText('Full investigation report copied.').waitFor()
  assert.equal(await clipboardText(),await preview.textContent())
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  assert.equal(await button('Share report').evaluate(element=>document.activeElement===element),true)
  await page.setViewportSize({width:390,height:844})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
  if(screenshots) await page.locator('.scam-findings').evaluate(element=>element.scrollIntoView({block:'start'}))
  await capture('08-mobile-investigation')
  await button('Share report').press('Enter')
  await dialog.waitFor()
  assert.equal(await dialog.getByRole('radio',{name:'Summary report'}).isChecked(),true)
  await capture('09-mobile-sharing')
  await page.keyboard.press('Escape')

  await page.goto(`${origin}/#/workspace/sutra`)
  await address.fill('https://example.org/sample')
  await button('Fact-check').press('Enter')
  await page.route(api, route=>route.fulfill({json:{...combined, analysis:'fact', scam:null, claims:[], extracted:0,
    original:'https://example.org/sample',url:'https://example.org/sample',article:{headline:'Sample article',content:'Earth has one moon.',published:null}}}),{times:1})
  await check()
  await page.getByText('Article retrieved.',{exact:true}).waitFor()
  await page.getByText('No factual claims were assessed.',{exact:true}).waitFor()
  assert.equal(await page.getByText('Investigation complete.',{exact:true}).count(),0)
  await button('Back to editor').press('Enter')
  await page.route(api, route=>route.fulfill({json:{...combined,analysis:'fact',scam:null,partial:true,
    original:'https://example.org/sample',url:'https://example.org/sample',article:{headline:'Sample article',content:'Earth has one moon.',published:null},
    claims:[{...combined.claims[0],verdict:'Insufficient Evidence',confidence:'Low',evidence:[],
      explanation:'Evidence search incomplete. Tavily evidence search timed out.'}]}}),{times:1})
  await check()
  await page.locator('.claim-detail').getByText('Check incomplete',{exact:true}).waitFor()
  assert.equal(await page.getByRole('heading',{name:'0 of 1 claims assessed'}).count(),1)
  await button('Back to editor').press('Enter')
  await button('Combined').press('Enter')
  const longText='a'.repeat(12001)
  await page.route(api, route=>route.fulfill({json:{...combined,original:'https://example.org/sample',url:'https://example.org/sample',article:{headline:'Sample article', content:longText,published:null}}}),{times:1})
  await check()
  await button('Review or verify extracted text').press('Enter')
  assert.equal(await draft.inputValue(),longText)
  assert.equal(await button('Run analysis').isDisabled(),true)

  await page.goto(`${origin}/#/workspace/shruti`)
  await page.locator('input[type=file]').setInputFiles(wavFixture(181))
  await page.getByText('Choose or record audio up to 3 minutes.',{exact:true}).waitFor()
  assert.equal(await button('Run analysis').isDisabled(),true)
  assert.deepEqual(errors, [])
  console.log(`Connection, validation, retry, fallback, report, privacy, keyboard, and mobile checks passed on ${origin}`)
} finally {
  await browser.close()
}

