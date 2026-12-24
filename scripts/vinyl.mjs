// Loopback only. Native playback of the existing silent recording fixture.
// Inject synthetic analysis metadata only, no synthesized sound or extra player.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {recording} from './recording.mjs'

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const before=process.argv[2]==='--before'
const root=resolve(before?process.argv[3]:'.')
const {station}=await import(join(root,'server.js'))
const {library}=await import(join(root,'library.js'))
const frames=await mkdtemp(join(tmpdir(),before?'vinyl-before-':'vinyl-after-'))
console.log(frames)
const browser=await chromium.launch()
const dir=await mkdtemp(join(tmpdir(),'vinyl-'))
const password=randomUUID()
const store=library(dir)
const ids=[0,1].map(i=>'721ddc98-f365-4394-a832-d4e8e946cc0'+i)
for (const [i,id] of ids.entries()) {
  store.reserve(id,200000)
  await store.record({id,title:i?'Last Train':'Paper Lantern',prompt:'Fixture',seconds:20,public:false,cover:false,
    lyrics:[{word:'Signal',start_ms:100,end_ms:19000}],rating:i?null:'like',createdAt:new Date().toISOString()},recording())
}
const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
  async url=>{assert(url.endsWith('/subscription'));return Response.json({character_limit:5000,character_count:10})})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port
async function run(width,colorScheme) {
  const viewport={width,height:width===320?640:844}
  const name=width+'-'+colorScheme+'-'
  const page=await browser.newPage({viewport,isMobile:true,hasTouch:true,deviceScaleFactor:1,colorScheme,
    recordVideo:{dir:frames,size:viewport}})
  const bpm=colorScheme==='light'?80:144
  const tap=selector=>page.tap(selector)
  const shot=label=>page.screenshot({path:join(frames,name+label+'.png')})
  const cover=()=>page.locator('#player .record').boundingBox()
  const errors=[],analysis=[]
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    if (r.url().endsWith('/audio') && r.resourceType()==='fetch') analysis.push(r.url())
    if (/\/(song|suggest|refine)$/.test(r.url())) errors.push('unexpected paid action')
  })
  await page.addInitScript(()=>{
    const A=window.Audio
    window.Audio=class extends A {constructor(...args){super(...args);if(!args.length)window.player=this}}
  })
  // Add peaks only to the private analysis arrays for track one. The audio
  // bytes and native player never change. Track two exercises plain silence.
  if (!before) await page.route('**/art.js',async route=>{
    const response=await route.fetch()
    const code=await response.text()
    const marker='const input=envelope(buffer)'
    assert(code.includes(marker))
    await route.fulfill({response,body:code.replace(marker,marker+`
      if(track==='${ids[0]}') {
        for(let t=0;t<input.bass.length;t+=1500/${bpm}) input.bass[Math.round(t)]=.13
      }`)})
  })
  const sample=()=>page.evaluate(()=>{
    const record=document.querySelector('#player .record')
    return {time:player.currentTime,angle:parseFloat(record.style.getPropertyValue('--vinyl-turn'))}
  })
  // Read time and angle in the same paint, including on slow CI hosts.
  const movingSample=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
    const record=document.querySelector('#player .record')
    const observer=new MutationObserver(()=>{
      clearTimeout(timer)
      observer.disconnect()
      resolve({time:player.currentTime,angle:parseFloat(record.style.getPropertyValue('--vinyl-turn'))})
    })
    const timer=setTimeout(()=>{observer.disconnect();reject(Error('Vinyl stopped'))},2500)
    observer.observe(record,{attributes:true,attributeFilter:['style']})
  }))
  const rate=async expected=>{
    const a=await movingSample()
    await page.waitForTimeout(860)
    const b=await movingSample()
    const measured=(b.angle-a.angle)/(b.time-a.time)*240
    assert(Math.abs(measured-expected)<expected*.14,JSON.stringify({a,b,expected,measured}))
    return Math.round(measured)
  }
  const frozen=async()=>{
    const a=await sample()
    await page.waitForTimeout(300)
    assert.equal((await sample()).angle,a.angle)
  }
  // Measure pixels entirely inside the exposed slice and the opaque sleeve.
  const difference=(a,b,bounds)=>page.evaluate(async ({a,b,bounds:r})=>{
    const pixels=async image=>{
      const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0))
      const img=await createImageBitmap(new Blob([bytes],{type:'image/png'}))
      const canvas=document.createElement('canvas')
      canvas.width=img.width
      canvas.height=img.height
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,0,0)
      return ctx.getImageData(0,0,img.width,img.height)
    }
    const left=await pixels(a),right=await pixels(b)
    function changed(x1,x2) {
      let n=0,total=0
      for(let x=Math.round(r.x+r.width*x1);x<r.x+r.width*x2;x++) {
        for(let y=Math.round(r.y+r.height*.34);y<r.y+r.height*.66;y++) {
          const offset=(x+left.width*y)*4
          n+=Math.abs(left.data[offset]-right.data[offset])>3
          total++
        }
      }
      return n/total
    }
    return {disc:changed(1.01,1.11),cover:changed(.1,.9)}
  },{a:a.toString('base64'),b:b.toString('base64'),bounds})
  try {
    await page.goto(base)
    await page.fill('#password',password)
    await tap('#login button')
    await page.waitForSelector('#playSleeve')
    await shot('idle')
    await tap('#playSleeve')
    await page.waitForFunction(()=>player.currentTime>.4)
    const bounds=await cover()
    const first=await shot('playing')
    await page.waitForTimeout(590)
    const second=await shot('later')
    const delta=await difference(first,second,bounds)
    assert.equal(delta.cover,0)
    if (before) assert.equal(delta.disc,0)
    else assert(delta.disc>.15,JSON.stringify(delta))
    await tap('#play')
    await page.waitForTimeout(250)
    const paused=await shot('paused')
    if (!before) {
      await frozen()
      assert.equal((await difference(paused,await page.screenshot(),bounds)).disc,0)
    }
    await tap('#play')
    if (!before) await tap('#repeatOne')
    await tap('#lyrics')
    await page.waitForTimeout(380)
    await shot('lyrics')
    await tap('#lyrics')
    await page.waitForTimeout(380)
    await shot('return')
    assert.deepEqual(await cover(),bounds)
    if (!before) {
      await page.waitForFunction(()=>player.currentTime>2.4)
      const measured=await rate(bpm)
      await page.evaluate(()=>{player.currentTime=19.55})
      await page.waitForFunction(()=>player.currentTime>19.62)
      const end=await sample()
      await page.waitForFunction(()=>player.loop && player.currentTime>.18 && player.currentTime<1)
      const repeat=await sample()
      assert(Math.abs((repeat.angle-end.angle)-(repeat.time+20-end.time)*bpm/240)<.09)
      await shot('repeat')
      await rate(bpm)
      assert.equal(analysis.length,1)
      await page.evaluate(()=>player.dispatchEvent(new Event('waiting')))
      await frozen()
      await page.evaluate(()=>player.dispatchEvent(new Event('playing')))
      await page.emulateMedia({reducedMotion:'reduce'})
      await page.waitForTimeout(120)
      await frozen()
      await page.emulateMedia({reducedMotion:'no-preference'})
      const hide=hidden=>page.evaluate(value=>{
        Object.defineProperty(document,'hidden',{value,configurable:true})
        document.dispatchEvent(new Event('visibilitychange'))
      },hidden)
      await hide(true)
      await frozen()
      await hide(false)
      await tap('#gear')
      await frozen()
      await tap('#back')
      await page.waitForSelector('#listen')
      await tap('#skip')
      await page.waitForFunction(()=>!player.loop && !player.paused && player.currentTime>.3)
      const fallback=await rate(72)
      await shot('fallback')
      assert.deepEqual(await cover(),bounds)
      assert.equal(analysis.length,2)
      await page.evaluate(()=>{const c=new BroadcastChannel('radio');c.postMessage('lock');c.close()})
      await page.waitForSelector('#password')
      assert(Number.isNaN((await sample()).angle))
      console.log(name,{measured,fallback,delta})
    }
    assert.deepEqual(errors,[])
    console.log(name,bounds,analysis.length)
  } finally {
    const video=page.video()
    await page.close()
    await video.saveAs(join(frames,name+'motion.webm'))
    await video.delete()
  }
}
try {
  for(const width of [390,320]) await Promise.all(['light','dark'].map(theme=>run(width,theme)))
} finally { await browser.close();server.close();await rm(dir,{recursive:true,force:true}) }
