// Both origins are fixed. Never put credentials, track identifiers or page text in output.
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
import pkg from '../package.json' with {type:'json'}

const hosts=['https://radio.jawand.dev','https://radio-preview.up.railway.app']
const sha=/^[a-f0-9]{40}$/
const launch={channel:'chromium',env:{HOME:process.env.HOME,PATH:process.env.PATH}}
const stamp=()=>new Date().toISOString()

async function probe(base,path) {
  let response
  try {
    response=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(6000)})
    if(!response.ok) throw Error()
    if(path==='/') {
      assert((await response.text()).includes('<title>'))
      return 'OK'
    }
    const {revision,storage,configured}=await response.json()
    assert(storage && configured && sha.test(revision))
    return revision
  } catch {
    const id=response?.headers.get('x-railway-request-id')
    console.error(stamp(),base,path,response?.status || 'unreachable',id || '')
    return null
  }
}

async function state() {
  const values=await Promise.all(hosts.flatMap(base=>['/health','/'].map(path=>probe(base,path))))
  return values.every(Boolean) && values[0]===values[2] ? values[0] : null
}

// Watch starts before merge. Only smoke can verify the actual merge SHA.
export async function watch(previous,read=state,delay=sleep,attempts=60) {
  let last,stable=0
  for(let i=0;i<attempts;i++){
    const revision=await read()
    if(revision!==last){
      console.log(stamp(),revision || 'hosts differ or unavailable')
      last=revision
      stable=0
    }
    if(revision && revision!==previous && ++stable>=6) return revision
    await delay(3000)
  }
  throw Error('Rollout did not stabilize')
}

// Incognito profiles cannot test installation. Use a disposable regular profile.
async function pwa(chromium,base){
  const ctx=await chromium.launchPersistentContext('',{...launch,isMobile:true,hasTouch:true})
  try {
    const page=await ctx.newPage()
    const cdp=await ctx.newCDPSession(page)
    await cdp.send('Page.enable')
    await page.goto(base)
    await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active)
    await page.reload()
    assert(await page.evaluate(async()=>{
      const reg=await navigator.serviceWorker.ready
      return reg.active===navigator.serviceWorker.controller && reg.active.scriptURL===location.origin+'/sw.js'
    }))
    const manifest=await cdp.send('Page.getAppManifest')
    assert.equal(manifest.errors.length,0)
    const m=JSON.parse(manifest.data)
    assert.deepEqual([m.name,m.short_name,m.id,m.start_url,m.scope,m.display],['Jinx','Jinx','/','/','/','standalone'])
    assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors,[])
    await ctx.setOffline(true)
    await page.reload({waitUntil:'domcontentloaded'})
    assert.equal(await page.title(),'Jinx · Offline')
    assert.deepEqual(await page.evaluate(()=>caches.keys()),[])
    await ctx.setOffline(false)
    await page.click('a')
    await page.waitForSelector('#login')
  } finally { await ctx.close() }
}

async function players(browser,base,owner) {
  const ctx=await browser.newContext({serviceWorkers:'block',hasTouch:true,isMobile:true})
  let unexpected=false
  try {
    await ctx.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url())
      if(url.origin===base){
        if(url.pathname==='/taste' || /^\/s\/[^/]+\/listen$/.test(url.pathname)) return route.abort()
        if(['GET','HEAD'].includes(req.method()) || ['/unlock','/lock'].includes(url.pathname)) return route.continue()
      }
      unexpected=true
      return route.abort()
    })
    const page=await ctx.newPage()
    page.setDefaultTimeout(12000)
    await page.addInitScript(()=>{
      const Native=window.Audio
      window.Audio=class extends Native {constructor(...args){super(...args);if(!args.length)window.player=this}}
    })
    await page.goto(base)
    await page.waitForSelector('#login')
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:width===320?640:844})
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert(await page.isVisible('#login'))
    }
    assert.equal((await ctx.request.get(base+'/library')).status(),404)
    assert.equal(await page.textContent('#version'),'Version '+pkg.version)
    assert(!unexpected)
    if(!owner) return
    await page.setViewportSize({width:390,height:844})
    await page.uncheck('#remember')
    await page.fill('#password',process.env.RADIO_PASSWORD)
    await page.tap('#login button')
    await page.waitForSelector('#listen')
    await page.reload()
    await page.waitForSelector('#listen')
    const {shared,privateId}=await page.evaluate(async()=>{
      const {songs}=await (await fetch('/library')).json()
      return {shared:songs.find(s=>s.public && s.available)?.id,privateId:songs.find(s=>!s.public)?.id}
    })
    await page.tap('#playSleeve')
    await page.waitForFunction(()=>window.player?.currentTime>.25)
    assert.equal(await page.evaluate(()=>navigator.mediaSession.metadata.artist),'Jinx')
    await page.tap('#play')
    await page.tap('#gear')
    await page.waitForSelector('#version')
    await page.tap('#access')
    await page.tap('#confirmSignOut')
    await page.waitForSelector('#login')
    if(privateId) {
      for(const path of ['/s/'+privateId,'/s/'+privateId+'/lyrics','/songs/'+privateId+'/audio','/songs/'+privateId+'/cover']){
        assert.equal((await ctx.request.get(base+path)).status(),404)
      }
    } else console.log(base,'private denial skipped, no private sample')
    if(shared){
      await page.goto(base+'/s/'+shared)
      assert.equal(await page.textContent('a'),'Jinx')
      await page.tap('audio',{position:{x:23,y:26}})
      await page.waitForFunction(()=>document.querySelector('audio').currentTime>.25)
    } else console.log(base,'guest playback skipped, no public sample')
    assert(!unexpected)
  } finally { await ctx.close() }
}

// The station already owns the journal. Do not infer idle state from silence
// in HTTP logs, which misses work while the originating tab is closed.
export async function idle(base,password,transport=fetch) {
  assert(password)
  const options={signal:AbortSignal.timeout(10000),redirect:'error'}
  const login=await transport(base+'/unlock',{...options,method:'POST',
    headers:{origin:base,'content-type':'application/json'},body:JSON.stringify({password,remember:false})})
  assert(login.ok)
  const cookie=login.headers.get('set-cookie').split(';')[0]
  const response=await transport(base+'/jobs',{...options,headers:{cookie}})
  assert(response.ok)
  const {busy}=await response.json()
  assert(busy===false,'Station busy or unknown. Defer rollout.')
}

async function main([action,revision,...extra]) {
  if (action==='idle' && !revision) {
    await idle(hosts[0],process.env.RADIO_PASSWORD)
    console.log('Station idle')
    return
  }
  const owner=action==='smoke' && extra.length===1 && extra[0]==='--owner'
  if(owner) assert(process.env.RADIO_PASSWORD,'Missing RADIO_PASSWORD')
  if(!['watch','smoke'].includes(action) || !sha.test(revision) || (extra.length && !owner)){
    console.error('Usage: node scripts/preview.mjs watch PREVIOUS_SHA | smoke DEPLOYED_SHA [--owner]')
    process.exitCode=2
    return
  }
  if(action==='watch'){
    console.log('Stable on both hosts',await watch(revision))
    return
  }
  assert.equal(await state(),revision)
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
  const browser=await chromium.launch(launch)
  try {
    for(const base of hosts){
      for(const check of [players,pwa]){
        try {await check(check===pwa?chromium:browser,base,owner)}
        catch(e){console.error(base,check.name,e.name,e.stack?.match(/preview\.mjs:\d+/)?.[0]);throw e}
      }
      console.log(base,pkg.version,'locked, active worker, installability, offline and Retry OK',
        owner?'owner session and playback OK':'owner/guest skipped')
    }
    assert.equal(await state(),revision)
  }finally{await browser.close()}
}

if(import.meta.main) main(process.argv.slice(2)).catch(error=>{
  console.error('Preview check failed',error.code || error.name)
  process.exitCode=1
})
