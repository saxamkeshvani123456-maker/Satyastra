// Run against the local Python server. Uses only the local scam mode.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser=await chromium.launch({executablePath:process.env.SATYASTRA_BROWSER,
  args:process.env.SATYASTRA_SOFTWARE_RENDERING?['--disable-gpu','--renderer-process-limit=1']:undefined})
const selected=process.env.SATYASTRA_SMOKE_TOOLS?.split(',')
try {
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:1366,height:900}})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const button=name=>page.getByRole('button',{name,exact:true})
  const root=`http://${process.env.SATYASTRA_TEST_HOST||'127.0.0.1'}:${Number(process.env.SATYASTRA_TEST_PORT||8000)}/`
  await page.goto(root)
  await page.locator('.intro .start').click()
  await page.locator('[data-method=vachan]').click()
  for(const [tool,sample] of Object.entries({
    vachan:null,sutra:null,granth:'Load sample PDF',drishti:'Load sample image',shruti:'Load sample recording',
  })) {
    if(selected&&!selected.includes(tool))continue
    if(tool!=='vachan')await page.goto(root+'#/workspace/'+tool)
    await page.locator('main.'+tool).waitFor()
    if(sample)await button(sample).click()
    else if(tool==='vachan')await page.locator('#claim').fill('Scholarship approved! Pay registration fee.')
    else await page.locator('#website-url').fill('https://bit.ly/sample')
    await button('Scam-check').click()
    const [response]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith('/api/verify'),{timeout:180000}),
      button('Run analysis').click(),
    ])
    const result=await response.json()
    assert.ok(result.scam,result.error)
    assert.equal(result.requests,0)
    await page.locator('.scam-findings').waitFor()
    assert.equal(await page.locator('.claim-explorer').count(),0)
    if(tool==='vachan'){
      assert.equal(result.scam.score,50)
      await button('Share report').click()
      await page.getByRole('dialog', {name:'Share investigation'}).waitFor()
      for(const suffix of ['JSON','Markdown']){
        const download=page.waitForEvent('download')
        await button('Download '+suffix).click()
        assert.equal(await (await download).failure(),null)
      }
      await button('Close sharing').click()
    }
    if(tool==='sutra')assert.equal(result.article,undefined)
    if(sample)assert.match(result.transcript||result.extractedText,/apollo/i)
    await page.setViewportSize({width:390,height:844})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
    await button('Back to editor').click()
    await page.locator('.check-options').waitFor()
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)
    await page.setViewportSize({width:1366,height:900})
    console.log(tool,'passed')
  }
  assert.deepEqual(errors,[])
} finally {await browser.close()}
