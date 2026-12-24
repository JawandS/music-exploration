// Independent app contexts with empty storage and only synthetic recordings.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {station} from '../server.js'
import {library} from '../library.js'
import {recording} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const root=await mkdtemp(join(tmpdir(),'queue-data-'))
const frames=await mkdtemp(join(tmpdir(),'rediscover-'))
console.log('Private frames in',frames)
const password=randomUUID()
const server=station({RADIO_DATA_DIR:root,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},async()=>new Response(null,{status:403}))
const browser=await chromium.launch()
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base='http://127.0.0.1:'+server.address().port
  const store=library(root)
  const item={id:randomUUID(),title:'Ferry to the Island',seconds:20,public:false,createdAt:new Date().toISOString()}
  store.reserve(item.id,300000)
  await store.record(item,recording())
  async function run(width,colorScheme) {
    const ctx=await browser.newContext({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,colorScheme})
    const page=await ctx.newPage()
    page.setDefaultTimeout(8000)
    const errors=[]
    const shot=state=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+state+'.png')})
    let ready=false,failed=false,posts=0,reads=0
    const problem=randomUUID()
    await ctx.addInitScript(()=>{
      const Audio=window.Audio
      window.Audio=class extends Audio { constructor(){super();window.player=this} }
    })
    await ctx.route('**/*',route=>{
      const req=route.request(),{origin,pathname}=new URL(req.url())
      if (origin!==base) return route.abort()
      if (pathname==='/song') {posts++;return route.abort()}
      if (pathname==='/library') return route.fulfill({json:{songs:ready?[item]:[]}})
      if (pathname==='/jobs') {
        if (req.method()==='POST') return route.fulfill({json:{}})
        const jobs=[{requestId:failed?problem:item.id,seconds:20,title:failed?'Lake District':item.title}]
        return route.fulfill({json:{jobs}})
      }
      if (pathname==='/jobs/'+problem) return route.fulfill({status:409,json:{failed:true,error:'Recording interrupted. Check credits before retrying.'}})
      if (pathname==='/jobs/'+item.id) {
        reads++
        return ready?route.fulfill({json:item}):route.fulfill({status:202,json:{requestId:item.id,seconds:20,title:item.title}})
      }
      return route.continue()
    })
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(base)
    await page.fill('#password',password)
    await page.tap('#login button')
    await page.waitForSelector('ol li')
    await shot('pending')
    const tab=await ctx.newPage()
    await tab.goto(base)
    await tab.waitForSelector('ol li')
    await page.evaluate(()=>{sessionStorage.clear();window.dispatchEvent(new Event('online'))})
    await page.reload()
    await page.waitForSelector('ol li')
    assert.equal(await page.locator('ol li').count(),1)
    assert(!await page.isVisible('#checkJob'))
    await tab.close()
    await page.bringToFront()
    ready=true
    await page.waitForSelector('#play[aria-label="Play"]:enabled')
    assert(await page.evaluate(()=>player.paused))
    assert.equal(await page.locator('ol li').count(),0)
    await shot('ready')
    await page.tap('#play')
    await page.waitForFunction(()=>!player.paused && player.currentTime>0)
    failed=true
    await page.evaluate(()=>window.dispatchEvent(new Event('online')))
    await page.waitForSelector('#jobStatus:visible')
    assert.match(await page.textContent('#jobStatus'),/credits/)
    assert(!await page.evaluate(()=>player.paused))
    await shot('interrupted')
    assert.deepEqual(errors,[])
    assert.equal(posts,0)
    assert(reads>=3)
    await ctx.close()
  }
  for(const width of [320,390]) await Promise.all(['light','dark'].map(mode=>run(width,mode)))
} finally {
  await browser.close()
  server.close()
  await rm(root,{recursive:true,force:true})
}
