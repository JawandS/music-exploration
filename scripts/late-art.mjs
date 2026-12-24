import {isReview,reviewAnswer} from './plan-fixture.mjs'
import {structuredFixture} from './plan-fixture.mjs'
// A real loopback station with a slow MP3, successful refinement and late JPEG.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import jpeg from 'jpeg-js'
import {station} from '../server.js'
import {mp3} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser=await chromium.launch()
const frames=await mkdtemp(join(tmpdir(),'late-art-'))
console.log('Private frames in',frames)
const cover=jpeg.encode({width:128,height:128,data:Buffer.from(Array(128*128).fill([8,146,138,255]).flat())}).data
const bytes=mp3(180)
const event=(part,words=[])=>Buffer.from('event: audio_chunk\ndata: '+JSON.stringify({
  audio_base64:part.toString('base64'),words_timestamps:words
})+'\n\n')
async function run(width,colorScheme,mode) {
  const dir=await mkdtemp(join(tmpdir(),'playback-'))
  const password=randomUUID(), art=Promise.withResolvers()
  const state=Promise.withResolvers()
  let dropped=false,controller,composed=0,illustrated=0,failed=false,images=0
  const mock=async (url,opts)=>{
    if (isReview(url,opts)) return reviewAnswer()
    if (url.endsWith('subscription')) return Response.json({character_limit:1000,character_count:20})
    if (url.endsWith('/responses')) {
      if (mode==='playing') await new Promise(r=>setTimeout(r,5500))
      const brief='Slow, intense pulse with heavy bass, low strings and sung lead vocals.'
      const text=JSON.stringify(structuredFixture({brief,title:'Midnight Signal',alternateTitle:'Silver Horizon',
        references:[],hasNamedReferences:false,lyricMode:'original',lyrics:'Signal\nSignal',seconds:180}))
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
    }
    if (url.endsWith('/generations')) {
      illustrated++
      await art.promise
      return Response.json({data:[{b64_json:cover.toString('base64')}]})
    }
    assert(url.includes('/music/detailed/stream'))
    composed++
    return new Response(new ReadableStream({start(c){controller=c;c.enqueue(event(bytes.subarray(0,220000)))}}),
      {headers:{'content-type':'text/event-stream','character-cost':'18'}})
  }
  const server=station({RADIO_PASSWORD:password,RADIO_DATA_DIR:dir,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},mock)
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(12000)
  const tap=s=>page.tap(s)
  const shot=state=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+state+'.png')})
  try {
    await page.addInitScript(()=>{
      const A=window.Audio
      window.Audio=class extends A {constructor(){super();window.player=this;window.starts=0;this.onplay=()=>starts++}}
    })
    await page.route('**/*',async route=>{
      const path=new URL(route.request().url()).pathname
      if (mode==='playing' && path==='/library') await state.promise
      if (mode==='playing' && path.startsWith('/jobs/') && !dropped) {
        dropped=true
        return route.abort()
      }
      if (mode==='library' && illustrated && path==='/library' && !failed) {
        failed=true
        return route.abort()
      }
      if (path.endsWith('/cover') && ++images===1) return route.fulfill({contentType:'image/jpeg',body:'corrupt'})
      return route.continue()
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    if (mode==='playing') {
      await tap('#gear')
      await tap('#diagnostics')
      await tap('#traceToggle')
      await tap('#back')
      await page.waitForSelector('#settings')
      await tap('#back')
    }
    await tap('#createToggle')
    await page.fill('#description','Night roads and low strings')
    await tap('#soundChoices summary')
    for (const value of ['sung','slow','heavy','intense']) await tap('#buildBody [value='+value+']')
    await tap('#add')
    if (mode==='playing') {
      await page.waitForFunction(()=>document.querySelector('ol li small')?.textContent.includes('Refining'))
      await shot('pending')
    }
    await page.waitForFunction(()=>player.currentTime>.1)
    if (mode==='playing') {
      const log=await page.textContent('#traceOutput')
      for (const event of ['wait-interrupted','refine=','music=','buffer=','loadeddata','playing']) assert(log.includes(event))
      assert.doesNotMatch(log,/Night roads|songs\/|jobs\//)
    }
    assert.equal(await page.textContent('#fallback'),'')
    assert.equal(await page.textContent('#title'),'Midnight Signal')
    await shot('stream')
    await tap('#repeatOne')
    assert.equal(await page.getAttribute('#repeatOne','aria-pressed'),'true')
    assert(!await page.evaluate(()=>player.loop))
    if (mode==='playing') {
      assert(await page.isDisabled('#visibility .copy'))
      assert.equal(await page.getAttribute('#visibility .share','title'),'Sharing available after saving')
      await page.evaluate(()=>{
        Object.defineProperty(player,'played',{value:{length:1,start:()=>0,end:()=>16}})
        player.dispatchEvent(new Event('timeupdate'))
      })
      assert.equal(await page.locator('#question button').count(),0)
      state.resolve()
      await page.waitForSelector('#question button')
    }
    assert(await page.isDisabled('#lyrics'))
    const position=await page.locator('#lyrics').boundingBox()
    await tap('#songInfo')
    assert.match(await page.textContent('#songBody'),/Night roads and low strings/)
    assert.equal(await page.locator('#songBody button').count(),0)
    for(let i=220000;i<bytes.length;i+=240000) controller.enqueue(event(bytes.subarray(i,i+240000),
      i===220000 ? [{word:'Signal',start_ms:10000,end_ms:11000}] : []))
    controller.close()
    await page.waitForSelector('#lyrics:enabled')
    assert(await page.evaluate(()=>player.loop))
    assert(await page.isEnabled('#lyrics'))
    await page.waitForFunction(()=>document.querySelector('#songBody').textContent.includes('18 credits'))
    await tap('#close')
    await page.waitForFunction(()=>document.activeElement.id==='songInfo')
    assert.deepEqual(await page.locator('#lyrics').boundingBox(),position)
    if (mode==='playing') assert(await page.isVisible('#question button'))
    if (mode==='paused') await tap('#play')
    const before=await page.evaluate(()=>[player.src,player.currentTime,document.activeElement.id])
    assert.equal(await page.getAttribute('#visibility .share','aria-checked'),'true')
    assert(await page.isEnabled('#visibility .copy'))
    await shot('saved')
    const hide=value=>page.evaluate(hidden=>{
      Object.defineProperty(document,'hidden',{value:hidden,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'))
    },value)
    if (mode==='hidden') await hide(true)
    const start=Date.now()
    art.resolve()
    if (mode==='hidden') {await page.waitForTimeout(350);await hide(false)}
    await page.waitForFunction(()=>document.querySelector('#art img')?.src.includes('/cover'))
    await shot('ready')
    const after=await page.evaluate(()=>[player.src,player.currentTime,document.activeElement.id,player.paused,starts,
      navigator.mediaSession.metadata.artwork[0].src,document.querySelector('#return img')?.src,document.querySelector('#pickList li img')?.src])
    assert.equal(before[0],after[0])
    assert(after[1]>=before[1])
    assert.equal(before[2],after[2])
    assert.equal(after[3],mode==='paused')
    assert.equal(after[4],1)
    for(const src of after.slice(5)) assert.equal(src.split('?')[0],before[0].replace(/audio$/,'cover'))
    assert.equal(composed,1)
    assert.equal(illustrated,1)
    if (mode==='library') assert(failed)
    console.log(mode,width,colorScheme,Date.now()-start,'ms')
  } finally {
    state.resolve()
    art.resolve()
    await page.close()
    server.close()
    await rm(dir,{force:true,recursive:true})
  }
}
try {
  await Promise.all([run(320,'dark','paused'),run(320,'light','library'),run(390,'dark','hidden'),run(390,'light','playing')])
} finally { await browser.close() }
