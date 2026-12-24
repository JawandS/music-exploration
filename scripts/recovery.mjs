import { recording } from './recording.mjs'
// Run with Node 24, playwright-core and its Chromium installed. PLAYWRIGHT_MODULE
// may point to a separate Playwright installation. Only loopback is used.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { station } from '../server.js'
import { library } from '../library.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const dir=await mkdtemp(join(tmpdir(),'recovery-'))
const frames=await mkdtemp(join(tmpdir(),'retry-frames-'))
console.log('Private frames in',frames)
const password=randomUUID()
const server=station({RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock',RADIO_DATA_DIR:dir},
  async()=>Response.json({character_count:0,character_limit:100000}))
const browser=await chromium.launch()
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port
  const store=library(dir)
  const run=async (mode,width=390)=>{
    const retry=mode.startsWith('retry')
    const prior=mode==='retry-paused'
    const failed=prior ? 2 : 1
    const release=Promise.withResolvers()
    const page=await browser.newPage({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,hasTouch:true,isMobile:true})
    page.setDefaultTimeout(8500)
    const errors=[],posts=[],reads=[]
    const sent=Promise.withResolvers(),removed=Promise.withResolvers()
    const blocked=mode==='blocked' || mode==='retry-blocked'
    page.on('pageerror',error=>errors.push(error.message))
    await page.addInitScript(block=>{
      const A=window.Audio
      window.Audio=class extends A {
        constructor(){ super(); window.player=this }
        play(){
          window.attempts=(window.attempts || 0)+1
          if (!block) return super.play()
          block=false
          return Promise.reject(new DOMException('Gesture required','NotAllowedError'))
        }
      }
    },blocked)
    await page.route('**/*',async route=>{
      const request=route.request()
      const {origin:host,pathname:path}=new URL(request.url())
      if (host!==origin) return route.abort()
      if (path==='/library') return route.fulfill({json:{songs:[]}})
      if (path==='/radio') { errors.push('Automatic selection');return route.abort() }
      if (path==='/song') {
        const {requestId,radioId}=request.postDataJSON()
        posts.push({requestId,radioId})
        if (retry && posts.length===failed) return route.fulfill({status:502,json:{failed:true,error:'Recording incomplete. Check credits before retrying.'}})
        if (retry && posts.length>failed) await release.promise
        store.reserve(requestId,200000)
        await store.record({id:requestId,title:'Song '+posts.length,seconds:20,createdAt:new Date().toISOString(),prompt:'New music'},recording())
        sent.resolve()
        if (mode==='unknown') return route.abort('connectionreset')
        if (retry && posts.length>failed && mode!=='retry-hidden') return route.fulfill({json:store.get(requestId)})
        return route.fulfill({status:202,json:{requestId,title:'Song '+posts.length,seconds:20,playable:mode==='retry-hidden'}})
      }
      if (path.startsWith('/jobs/')) {
        reads.push(path.slice(6))
        if (mode==='removed') await removed.promise
        if (mode==='unknown' && reads.length===1) return route.abort('connectionreset')
        if ((mode==='hidden' && reads.length===1) || (mode==='offline' && reads.length<=3)) return route.abort('connectionreset')
        return route.fulfill({json:store.get(path.slice(6))})
      }
      return route.continue()
    })
    const tap=s=>page.tap(s)
    const hide=hidden=>page.evaluate(hidden=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:hidden})
      document.dispatchEvent(new Event('visibilitychange'))
    },hidden)
    const playing=i=>page.waitForFunction(id=>!player.paused && player.currentTime>0 && player.currentSrc.endsWith('/'+id+'/audio'),posts[i].requestId)
    await page.goto(origin)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#autoQueue')
    await tap('#createToggle')
    await page.fill('#description','New music')
    await tap('#add')
    if (retry) {
      const shot=label=>page.screenshot({path:join(frames,width+'-'+mode+'-'+label+'.png')})
      if (prior) {
        await playing(0)
        await tap('#play')
        await tap('#createToggle')
        await page.waitForTimeout(850)
        await page.fill('#description','New music')
        await tap('#add')
      }
      await page.waitForSelector('#restoreRequest')
      await shot('failed')
      await tap('#restoreRequest')
      assert.equal(await page.inputValue('#description'),'New music')
      await page.waitForTimeout(850)
      await tap('#add')
      await page.waitForSelector('ol li')
      if (mode==='retry-hidden') await hide(true)
      release.resolve()
      if (prior) {
        await page.waitForSelector('ol .playReady')
        assert(await page.evaluate(()=>player.paused))
        await shot('ready')
        await tap('ol .playReady')
      }
      if (blocked) {
        await page.waitForFunction(()=>document.querySelector('#playerAlert').textContent.includes('Tap Play'))
        await shot('blocked')
        await tap('#play')
      }
      if (mode==='retry-hidden') {
        await page.waitForSelector('#transport')
        await shot('hidden')
        await hide(false)
      }
      await playing(failed)
      await page.waitForTimeout(300)
      await shot('playing')
      assert.equal(await page.evaluate(()=>window.attempts),failed+Number(blocked))
      assert.equal(posts.length,failed+1)
      assert.equal(new Set(posts.map(p=>p.requestId)).size,posts.length)
      assert.deepEqual(errors,[])
      await page.close()
      return
    }
    await sent.promise
    if (mode==='reload') {
      await page.reload()
      await tap('#checkJob')
      await page.waitForSelector('#play[aria-label="Play"]:enabled')
      assert(await page.evaluate(()=>player.paused))
      await tap('#play')
    }
    if (mode==='hidden') await hide(true)
    if (mode==='offline') {
      await tap('#checkJob')
    }
    if (mode==='removed') {
      await tap('ol .remove')
      removed.resolve()
      await page.waitForTimeout(2400)
      assert.equal(await page.locator('ol li,#transport:visible').count(),0)
    } else {
      if (blocked) {
        await page.waitForSelector('#play[aria-label="Play"]:enabled')
        assert(await page.evaluate(()=>player.paused))
        await hide(false)
        await tap('#play')
      }
      await playing(0)
      if (mode==='hidden') await hide(false)
      if (mode==='paused' || mode==='active') {
        if (mode==='paused') await tap('#play')
        await tap('#createToggle')
        await page.fill('#description','Another song')
        await tap('#add')
        await page.waitForSelector('ol .playReady',{state:'attached'})
        await page.waitForFunction(()=>document.querySelector('ol .playReady')?.hidden===false)
        assert.equal(await page.evaluate(()=>player.paused),mode==='paused')
        if (mode==='active') await tap('#play')
        await tap('ol .playReady')
        await playing(1)
      }
      await page.evaluate(()=>{player.currentTime=player.duration-.15})
      await page.waitForSelector('#transport',{state:'hidden'})
      assert.equal(await page.locator('ol li').count(),0)
    }
    assert.equal(posts.length,['paused','active'].includes(mode) ? 2 : 1)
    assert.equal(Boolean(posts[0].radioId),false)
    assert(reads.every(id=>posts.some(post=>post.requestId===id)))
    assert.deepEqual(errors,[])
    console.log(mode,'passed',posts.length,'POST',reads.length,'GET')
    await page.close()
  }
  for (const width of [390,320]) {
    await Promise.all(['retry-hidden','retry-blocked','retry-paused','retry-visible'].map(mode=>run(mode,width)))
  }
  for (const group of [['hidden','paused','active','manual','blocked'],['removed','offline','unknown','reload']]) {
    await Promise.all(group.map(mode=>run(mode)))
  }
} finally {
  await browser.close()
  server.close()
  await rm(dir,{recursive:true,force:true})
}
