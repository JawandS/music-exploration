// Keep cold SDK imports outside the four-second fixture response window.
import '@elevenlabs/elevenlabs-js'
// Full loopback client/server with a controllable provider boundary.
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {station} from '../server.js'
import {library} from '../library.js'
import {recording} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),'radio-interrupt-'))
console.log(frames)
const browser=await chromium.launch()
const answer=data=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(data)}]}]})
async function run(width,mode) {
  const dir=await mkdtemp(join(tmpdir(),'cancel-'))
  const password=randomUUID()
  const id=randomUUID()
  const store=library(dir)
  store.reserve(id,200000)
  await store.record({id,createdAt:new Date().toISOString(),seconds:20,title:'Mountain Train',prompt:'Mellow jazz'},recording())
  const started=Promise.withResolvers(),gate=Promise.withResolvers()
  let plans=0,music=0
  const moods=[],posts=[],actions=[]
  const delay=async()=>{
    started.resolve()
    await gate.promise
  }
  const server=station({RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture',RADIO_DATA_DIR:dir},async(url,options)=>{
    if (url.endsWith('/subscription')) {
      if (plans===1 && mode==='balance') await delay()
      return Response.json({character_count:1,character_limit:mode==='budget'?1:1000})
    }
    if (url.endsWith('/generations')) return new Response(null,{status:503})
    if (url.endsWith('/music')) {
      music++
      if (mode==='submitted') await delay()
      return new Response(recording(),{headers:{'content-type':'audio/mpeg','character-cost':'12'}})
    }
    const body=JSON.parse(options.body)
    if (body.text.format.name==='radio_plan') {
      moods.push(JSON.parse(body.input).mood)
      plans++
      if (mode==='outage') return new Response(null,{status:503})
      if (mode==='planning' && plans===1) await delay()
      return answer({pick:'',prompt:'A rising copper melody.'})
    }
    if (plans===1 && ['pause','seek','skip','waiting','stop','toggle','lostPause','lostStop'].includes(mode)) await delay()
    return answer({hasNamedReferences:false,references:[],brief:'Bells and horns.',lyricMode:'none',lyrics:'',seconds:150})
  })
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},colorScheme:width===320?'dark':'light',hasTouch:true,isMobile:true})
  const tap=s=>page.tap(s)
  const shot=async name=>page.screenshot({path:join(frames,width+'-'+mode+'-'+name+'.png')})
  page.setDefaultTimeout(10000)
  try {
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    const origin='http://127.0.0.1:'+server.address().port
    await page.addInitScript(()=>{
      const A=window.Audio
      window.Audio=class extends A {constructor(){super();window.player=this}}
    })
    await page.route('**/*',route=>{
      const request=route.request()
      const url=new URL(request.url())
      if (url.origin!==origin) return route.abort()
      if (url.pathname==='/song') posts.push(request.postDataJSON().requestId)
      if (url.pathname==='/radio') {
        const action=request.postDataJSON().action
        actions.push(action)
        if (mode==='lostPause' && action==='pause') return route.abort('connectionreset')
        if (mode==='lostStop' && action==='stop' && actions.filter(a=>a==='stop').length===1) return route.abort('connectionreset')
        if (mode==='startup' && actions.length===1) return route.abort('connectionreset')
        if (mode==='offline' && action==='plan') return route.abort('connectionreset')
      }
      return route.continue()
    })
    await page.goto(origin)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#gear')
    await tap('#libraryTab')
    await tap('.playSong')
    await tap('#return')
    await page.waitForFunction(()=>player.currentTime>.1)
    await page.fill('#prompt','New song with brass')
    await tap('#startRadio')
    if (mode==='startup') {
      await tap('#resumeRadio')
      await page.waitForSelector('ol li')
      assert.equal(actions.filter(x=>x==='start').length,2)
      assert.equal(music,1)
      return
    }
    if (['budget','offline','outage'].includes(mode)) {
      await page.waitForSelector('#resumeRadio')
      assert.match(await page.textContent('#radioStatus'),{budget:/credits/i,offline:/connection/i,outage:/unavailable/i}[mode])
      await shot('error')
      assert.equal(music,0)
      return
    }
    await Promise.race([started.promise,page.waitForTimeout(8500)])
    assert.equal(plans,1)
    const paused=page.waitForRequest(r=>r.url()===origin+'/radio' && r.postDataJSON().action===(['stop','planning','toggle','lostStop'].includes(mode)?'stop':'pause'))
    if (mode==='toggle') {
      await tap('#gear')
      await tap('#savedOnly')
      await tap('#savedOnly')
      await tap('#back')
    } else if (mode==='seek') await page.evaluate(()=>player.currentTime=9)
    else if (mode==='waiting') await page.evaluate(()=>player.dispatchEvent(new Event('waiting')))
    else await tap(['stop','lostStop'].includes(mode)?'#stopRadio':mode==='skip'?'#skip':'#play')
    await paused
    await page.waitForTimeout(180)
    gate.resolve()
    if (['stop','lostStop'].includes(mode)) {
      await page.waitForTimeout(500)
      assert.equal(music,0)
      assert(await page.isHidden('#tuning'))
      return
    }
    if (mode==='submitted') {
      await page.waitForSelector('ol .playReady')
      assert.equal(posts.length,1)
      assert.equal(music,1)
      assert(await page.evaluate(()=>player.paused))
      await tap('ol .playReady')
      await page.waitForFunction(id=>player.src.includes(id)&&!player.paused,posts[0])
      return
    }
    await page.waitForFunction(()=>/unavailable|interrupted|canceled|cancelled/i.test(document.querySelector('#radioStatus').textContent))
    await shot('interrupted')
    console.log(width,mode,await page.textContent('#radioStatus'),actions.join(','),music)
    assert(await page.isVisible('#resumeRadio'),'No recovery for cancelled selection')
    assert.equal(music,0)
    await tap('#resumeRadio')
    if (mode==='lostPause' || mode==='pause' || mode==='balance' || mode==='planning') {
      assert(await page.evaluate(()=>player.paused))
      await tap('#play')
    }
    await page.waitForFunction(()=>!!document.querySelector('ol li') || document.querySelector('#title').textContent!=='Mountain Train' && !!player.currentSrc && !player.paused)
    assert.equal(music,1)
    assert.equal(plans,2)
    assert.equal(moods[0],moods[1])
    assert.equal(new Set(posts).size,posts.length)
    assert.equal(posts.length,mode==='planning'?1:2)
    await shot('recovered')
  } finally {
    gate.resolve()
    await page.close()
    server.close()
    await rm(dir,{recursive:true,force:true})
  }
}
try {
  const cases=process.argv.slice(2)
  for (const mode of cases.length?cases:['pause','balance','lostPause','lostStop','startup','toggle','waiting','seek','skip','planning','submitted','stop','budget','outage','offline']) {
    await Promise.all([320,390].map(width=>run(width,mode)))
    console.log(mode,'passed')
  }
} finally {await browser.close()}
