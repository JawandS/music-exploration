// Synthetic media only. Exercise real authenticated writes and guest reads
// across delayed, dropped and failed replies without replaying the write.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {station} from '../server.js'
import {library} from '../library.js'
import {recording} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),'visibility-'))
console.log('Private frames in',frames)
const browser=await chromium.launch()
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'share-test-'))
  const password=randomUUID(),id=randomUUID()
  const store=library(dir)
  for (const key of [id,randomUUID()]) {
    store.reserve(key,400000)
    await store.record({id:key,title:key===id?'Coastal Lights':'Sunlit Windows',prompt:'Private words',
      seconds:20,public:false,rating:key===id?'like':null,createdAt:new Date().toISOString()},recording())
  }
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock'},async()=>Response.json({character_limit:2000,character_count:1}))
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const origin='http://127.0.0.1:'+server.address().port
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:true,hasTouch:true,colorScheme})
  const shot=name=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+name+'.png')})
  const tap=s=>page.tap(s)
  const guest=async status=>assert.equal((await fetch(origin+'/s/'+id)).status,status)
  const errors=[],writes=[]
  const vote=Promise.withResolvers()
  let gate=Promise.withResolvers(),offline=false
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
    const request=route.request()
    const url=new URL(request.url())
    if(url.origin!==origin || url.pathname==='/song') return route.abort()
    if(url.pathname==='/library' && offline) return route.abort()
    if(url.pathname==='/rate') {
      const response=await route.fetch()
      await vote.promise
      return route.fulfill({response})
    }
    if(url.pathname!=='/share') return route.continue()
    writes.push(request.postDataJSON())
    const action=await gate.promise
    if(action==='fail') return route.fulfill({status:502,body:'Unavailable'})
    if(action==='lost') {
      await route.fetch()
      return route.abort()
    }
    return route.continue()
  })
  async function change(parent,name,action,next,after) {
    const share=page.locator(parent+' .share')
    const copy=page.locator(parent+' .copy')
    const boxes=()=>Promise.all([share.boundingBox(),copy.boundingBox()])
    const before=await boxes()
    gate=Promise.withResolvers()
    const n=writes.length
    const sent=page.waitForRequest(origin+'/share')
    await share.focus()
    await share.press('Enter')
    await sent
    await shot(name)
    assert.equal(await share.getAttribute('aria-busy'),'true')
    assert.equal(await share.getAttribute('aria-disabled'),'true')
    assert(await copy.isDisabled())
    assert(await share.evaluate(el=>document.activeElement===el))
    await page.touchscreen.tap(before[0].x+22,before[0].y+22)
    assert.deepEqual(await boxes(),before)
    assert.equal(writes.length,n+1)
    if(after) await after()
    gate.resolve(action)
    await page.waitForSelector(parent+' .share:not([aria-busy])',{state:'attached'})
    if(next===null) {
      assert.equal(await share.getAttribute('aria-checked'),null)
      assert(await copy.isDisabled())
    } else {
      assert.equal(await share.getAttribute('aria-checked'),String(next))
      assert.equal(await copy.isDisabled(),!next)
    }
    assert.equal(writes.length,n+1)
  }
  try {
    await page.goto(origin)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#playSleeve')
    await page.waitForSelector('#play[aria-label=Pause]')
    await guest(404)
    await shot('private')
    await tap('#vote [value=dislike]')
    await change('#visibility','publishing','lost',true)
    await guest(200)
    vote.resolve()
    await page.waitForSelector('#vote [value=dislike][aria-pressed=true]')
    await shot('public')
    await tap('#gear')
    await tap('#libraryTab')
    await tap('#saved-'+id+' .more')
    await change('#links','revoking','fail',true)
    await shot('failed')
    await guest(200)
    await change('#links','again','lost',null,()=>{offline=true})
    await guest(404)
    await shot('unknown')
    offline=false
    await tap('#links .share')
    await page.waitForSelector('#links .share[aria-checked=false]')
    await tap('#close')
    await tap('#return')
    await page.waitForSelector('#visibility .share[aria-checked=false]')
    assert(await page.isDisabled('#visibility .copy'))
    assert.equal(writes.length,3)
    const switched=page.waitForResponse(origin+'/share')
    await change('#visibility','switch','success',false,async()=>{
      await tap('#skip')
      await page.waitForSelector('#title:text("Sunlit Windows")')
    })
    await switched
    await guest(200)
    assert.equal(await page.getAttribute('#visibility .share','aria-checked'),'false')
    assert.deepEqual(writes.map(w=>w.public),[true,false,false,true])
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,'passed')
  } finally {
    gate.resolve('fail')
    vote.resolve()
    await page.close()
    server.close()
    await rm(dir,{force:true,recursive:true})
  }
}
try {
  for (const width of [390,320]) await Promise.all(['dark','light'].map(theme=>run(width,theme)))
} finally {await browser.close()}
