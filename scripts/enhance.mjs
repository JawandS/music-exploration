// Phone recovery and reset. All song replies are synthetic.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
const before=process.argv[2]==='--before'
const root=resolve(before?process.argv[3]:'.')
const {station}=await import(join(root,'server.js'))
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),before?'enhance-before-':'enhance-after-'))
console.log(frames)
const browser=await chromium.launch()
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'enhance-test-'))
  const password=randomUUID(),posts=[],errors=[]
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},async url=>{
    if (!url.endsWith('/subscription')) errors.push('Unexpected provider request')
    return Response.json({character_limit:5000,character_count:0})
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e.message))
  const tap=s=>page.tap(s)
  const shot=s=>page.screenshot({path:join(frames,[width,colorScheme,s].join('-')+'.png')})
  const failure=(reason,error)=>({status:422,json:{failed:true,reason,error,refineFailed:true}})
  const title='Could not name this song. No music submitted.'
  const enhance='Could not enhance this song. No music submitted.'
  const missing='Enhancement unavailable. No music submitted.'
  try {
    await page.route('**/song',r=>{
      posts.push(r.request().postDataJSON())
      if (posts.length===1) return r.fulfill(failure('title',title))
      if (posts.length===2) return r.fulfill({status:202,json:{requestId:posts[1].requestId}})
      return r.fulfill({...failure('unconfigured',missing),status:503})
    })
    await page.route('**/jobs/*',r=>r.fulfill(failure('invalid',enhance)))
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#createToggle')
    await page.fill('#description','Warm muted brass')
    const heavy='#options [value=heavy]'
    const layout=()=>page.evaluate(()=>['#description','#soundChoices summary','#add'].map(s=>document.querySelector(s).getBoundingClientRect().toJSON()))
    const blank=await layout()
    await tap(heavy)
    const reset=page.getByRole('button',{name:'Reset sound',exact:true})
    const rect=await reset.boundingBox()
    assert(rect.width>=44 && rect.height>=44 && rect.x+rect.width<=width)
    if (!before) {
      assert.equal(await reset.getAttribute('title'),'Reset sound')
      assert.equal(await reset.locator('svg[aria-hidden=true]').count(),1)
    }
    await reset.press('Shift+Tab')
    await reset.focus()
    assert(await reset.evaluate(el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle!=='none'))
    await shot('selected')
    assert.deepEqual(await layout(),blank)
    await reset.press('Enter')
    assert.equal(await page.getAttribute(heavy,'aria-pressed'),'false')
    assert.equal(await page.inputValue('#description'),'Warm muted brass')
    assert.deepEqual(await layout(),blank)
    await shot('reset')
    await tap('#undoSound')
    assert.equal(await page.getAttribute(heavy,'aria-pressed'),'true')
    assert.deepEqual(await layout(),blank)
    await shot('undo')
    await page.selectOption('#duration','custom')
    await page.fill('#seconds','127')
    await tap('#add')
    await page.waitForSelector('#restoreRequest')
    await shot('failed')
    if (!before) {
      assert.equal(await page.textContent('#jobStatus'),title)
      assert(!await page.isVisible('#fallback'))
    }
    await tap('#restoreRequest')
    assert.equal(await page.inputValue('#description'),'Warm muted brass')
    assert.equal(await page.inputValue('#seconds'),'127')
    assert.equal(await page.getAttribute(heavy,'aria-pressed'),'true')
    await shot('retry')
    await page.fill('#description','Warm muted horns')
    await page.locator('#add').evaluate(el=>{el.click();el.click()})
    await page.waitForSelector('#restoreRequest')
    if (!before) assert.equal(await page.textContent('#jobStatus'),enhance)
    assert.equal(posts.length,2)
    assert.notEqual(posts[0].requestId,posts[1].requestId)
    assert.deepEqual(posts[0].choices,posts[1].choices)
    assert.equal(posts[1].prompt,'Warm muted horns')
    assert.equal(posts[1].seconds,127)
    if (!before) {
      await tap('#restoreRequest')
      await tap('#add')
      await page.waitForSelector('#restoreRequest')
      assert.equal(await page.textContent('#jobStatus'),missing)
      assert(await page.isHidden('#checkJob'))
      // A durable job can report its error after a reload, never restore a private draft.
      await page.route('**/jobs',r=>r.fulfill({json:{jobs:[{requestId:posts[2].requestId}]}}))
      await page.reload()
      await page.waitForSelector('#jobStatus')
      assert.equal(await page.textContent('#jobStatus'),enhance)
      assert(await page.isHidden('#restoreRequest'))
      await tap('#createToggle')
      assert.equal(await page.inputValue('#description'),'')
      assert.equal(posts.length,3)
    }
    assert.deepEqual(errors,[])
  } finally {
    await page.close()
    server.close()
    await rm(dir,{recursive:true,force:true})
  }
}
try {
  for (const width of [390,320]) for (const theme of ['light','dark']) await run(width,theme)
} finally {await browser.close()}
