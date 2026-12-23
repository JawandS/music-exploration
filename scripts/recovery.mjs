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
const password=randomUUID()
const server=station({RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock',RADIO_DATA_DIR:dir},
  async()=>Response.json({character_count:0,character_limit:100000}))
const browser=await chromium.launch()
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port
  const store=library(dir)
  const run=async mode=>{
    const page=await browser.newPage({viewport:{width:360,height:740},hasTouch:true,isMobile:true})
    page.setDefaultTimeout(8500)
    const errors=[],posts=[],reads=[]
    const sent=Promise.withResolvers(),started=Promise.withResolvers()
    const blocked=mode==='blocked'
    page.on('pageerror',error=>errors.push(error.message))
    await page.addInitScript(block=>{
      const A=window.Audio
      window.Audio=class extends A {
        constructor(){ super(); window.player=this }
        play(){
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
      if (path==='/radio') {
        const {action}=request.postDataJSON()
        if (action==='start') {
          started.resolve()
          if (mode==='startup') await page.waitForTimeout(400)
        }
        return route.fulfill({json:action==='plan' ? {prompt:'New music'} : {}})
      }
      if (path==='/song') {
        const {requestId,radioId}=request.postDataJSON()
        posts.push({requestId,radioId})
        store.reserve(requestId,200000)
        await store.record({id:requestId,title:'Song '+posts.length,seconds:20,createdAt:new Date().toISOString(),prompt:'New music'},recording())
        sent.resolve()
        if (mode==='unknown') return route.abort('connectionreset')
        return route.fulfill({status:202,json:{requestId}})
      }
      if (path.startsWith('/jobs/')) {
        reads.push(path.slice(6))
        if (mode==='unknown' && reads.length===1) return route.fulfill({status:409,json:{reason:'status_unknown'}})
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
    const manual=['paused','manual','removed'].includes(mode)
    if (manual) await tap('#createToggle')
    await page.fill(manual ? '#description' : '#prompt','New music')
    await tap(manual ? '#add' : '#startRadio')
    if (mode==='startup') {
      await started.promise
      await hide(true)
      await page.waitForTimeout(600)
      await hide(false)
      assert.equal(posts.length,0)
      await tap('#startRadio:text("Resume")')
    }
    await sent.promise
    if (mode==='hidden' || mode==='stop') {
      await hide(true)
      await page.waitForTimeout(500)
      await hide(false)
      if (mode==='stop') await tap('#stopRadio')
    }
    if (mode==='unknown') {
      await page.waitForSelector('#checkRadio')
      assert(await page.isHidden('#resumeRadio'))
      await tap('#checkRadio')
    }
    if (mode==='offline') {
      await page.waitForSelector('#checkRadio')
      assert.equal(reads.length,3)
      await tap('#checkRadio')
    }
    if (mode==='repeat') {
      await tap('#startRadio')
      await tap('#startRadio')
    }
    if (mode==='saved') {
      await tap('#gear')
      await tap('#savedOnly')
      await tap('#back')
    }
    if (mode==='removed') await tap('ol .remove')
    if (mode==='stop' || mode==='removed') {
      await page.waitForTimeout(2400)
      assert.equal(await page.locator('ol li,#transport:visible').count(),0)
    } else {
      if (mode==='hidden' || blocked) {
        await page.waitForSelector('#play[aria-label="Play"]:enabled')
        assert(await page.evaluate(()=>player.paused))
        await tap('#play')
      }
      await playing(0)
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
      if (mode==='repeat') {
        await page.evaluate(()=>{
          player.dispatchEvent(new Event('waiting'))
          player.currentTime=4
        })
        await page.waitForFunction(()=>player.currentTime>4 && !player.paused)
        await tap('#play')
        await page.fill('#prompt','Quieter')
        await tap('#startRadio')
        assert(await page.evaluate(()=>player.paused))
        await tap('#play')
        await page.waitForFunction(()=>player.currentTime>4.25 && !player.paused)
      }
      if (mode==='exhausted') {
        await tap('#skip')
        await tap('#startRadio:text("Resume")')
        await page.waitForFunction(()=>document.querySelector('#title').textContent==='Song 2')
        await playing(1)
      }
      assert.equal(await page.textContent('#radioStatus'),'')
      assert.equal(await page.locator('ol li').count(),0)
    }
    assert.equal(posts.length,['paused','active','exhausted'].includes(mode) ? 2 : 1)
    assert.equal(Boolean(posts[0].radioId),!manual)
    assert(reads.every(id=>posts.some(post=>post.requestId===id)))
    assert.deepEqual(errors,[])
    console.log(mode,'passed',posts.length,'POST',reads.length,'GET')
    await page.close()
  }
  for (const group of [['hidden','paused','active','manual','blocked','startup'],['stop','removed','saved','offline','repeat','exhausted','unknown']]) {
    await Promise.all(group.map(run))
  }
} finally {
  await browser.close()
  server.close()
  await rm(dir,{recursive:true,force:true})
}
