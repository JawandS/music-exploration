// Local two-song fixture. Native media ranges and natural endings, accelerated.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {station} from '../server.js'
import {library} from '../library.js'
import {preferences} from '../taste.js'
import {recording} from './recording.mjs'

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const baseline=process.argv.includes('--before')
const frames=await mkdtemp(join(tmpdir(),'queued-'))
console.log('Private frames in',frames)
const browser=await chromium.launch()

async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'queue-test-'))
  const password=randomUUID()
  const store=library(dir),ids=[]
  const manual=colorScheme==='light'
  for (const title of ['Morning Static','River of Satellites']) {
    const id='428bad60-42db-45e8-bf49-5402bedbbad'+ids.length
    ids.push(id)
    store.reserve(id,400000)
    await store.record({id,title,prompt:'Dreamy jazz',choices:{bass:'balanced',voice:'instrumental'},seconds:20,
      rating:'like',createdAt:new Date().toISOString(),cover:false},recording())
    preferences(dir).update({action:'sustained',id,epoch:0,slot:'night',event:randomUUID()},{id})
  }
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
    async ()=>Response.json({character_limit:1000,character_count:50}))
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},colorScheme,hasTouch:true,isMobile:true,deviceScaleFactor:1})
  const errors=[],events=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    if (r.url().endsWith('/taste')) events.push(r.postDataJSON())
    if (/\/(song|suggest|refine)$/.test(r.url())) errors.push('paid request')
  })
  const tap=s=>page.tap(s)
  const shot=label=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+label+'.png')})
  const bounds=()=>page.evaluate(()=>['#play','#vote','#createToggle','#upnext'].map(selector=>document.querySelector(selector).getBoundingClientRect().y))
  page.setDefaultTimeout(12000)
  try {
    await page.addInitScript(()=>{
      const A=window.Audio
      window.Audio=class extends A {
        constructor(){super();window.player=this;this.defaultPlaybackRate=4}
      }
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await page.waitForSelector('#playSleeve')
    if (manual) await tap('#autoQueue')
    await tap('#gear')
    await tap('#libraryTab')
    await tap('#saved-'+ids[0]+' .playSong')
    if (manual) {
      await tap('#saved-'+ids[1]+' .more')
      await tap('.enqueue')
    }
    await tap('#return')
    await page.waitForSelector('ol li')
    await shot('queue')
    await page.waitForSelector('#question button')
    await page.waitForFunction(id=>player.src.includes(id) && player.currentTime>1,ids[1])
    await shot('next')
    const start=await bounds()
    assert.equal(await page.locator('#question button').count(),0)
    await tap('#play')
    assert(await page.evaluate(()=>player.paused))
    await tap('#play')
    if (!manual) await tap('#createToggle')
    await page.waitForFunction(()=>player.currentTime>15.5)
    await page.evaluate(()=>{player.playbackRate=1})
    if (!manual) {
      assert.equal(await page.locator('#question button').count(),0)
      await tap('#close')
    }
    if (!baseline) await page.waitForSelector('#question button')
    await page.waitForFunction(()=>player.currentTime>16)
    await shot('question')
    assert.equal(await page.isVisible('#question button'),!baseline)
    assert.deepEqual(await bounds(),start)
    if (!baseline) {
      await tap('#play')
      await tap('#play')
      await page.waitForFunction(()=>!player.paused && player.currentTime>16)
      assert.equal(events.filter(e=>e.action==='question' && e.id===ids[1]).length,1)
      await tap('#question [aria-label]')
      assert.equal(await page.locator('#question button').count(),0)
      assert(await page.evaluate(()=>!player.paused))
    }
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,manual?'manual':'auto','stationary',start)
  } finally {
    await page.close()
    server.close()
    await rm(dir,{force:true,recursive:true})
  }
}
try {
  for (const width of [390,320]) await Promise.all(['light','dark'].map(theme=>run(width,theme)))
} finally {await browser.close()}
