import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import jpeg from 'jpeg-js'
import {station} from '../server.js'
import {library} from '../library.js'
import {recording} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser=await chromium.launch()
const frames=await mkdtemp(join(tmpdir(),'shared-'))
console.log('Private frames in',frames)
const dir=await mkdtemp(join(tmpdir(),'songs-'))
const store=library(dir)
const password=randomUUID()
const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock'},url=>{
  assert(url.endsWith('/subscription'))
  return Response.json({character_count:0,character_limit:1000})
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port
const bytes=recording()
for(let i=44;i<bytes.length;i++) bytes[i]+=Math.round((i%4000<1200?60:8)*Math.sin(i*.07))
const data=Buffer.alloc(128*128*4)
for(let i=0;i<data.length;i+=4) data.set(i%512<256?[212,86,60,255]:[16,128,161,255],i)
const art=jpeg.encode({width:128,height:128,data}).data
async function run(width,colorScheme) {
  const id=randomUUID()
  store.reserve(id,400000)
  await store.record({id,title:'Coastal Lights at the End of the Line',public:true,seconds:20},bytes)
  await store.illustrate(id,async()=>art)
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(6000)
  const shot=name=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+name+'.png')})
  const requests=[],errors=[]
  page.on('request',r=>requests.push(new URL(r.url()).pathname))
  page.on('pageerror',e=>errors.push(e.message))
  const link=base+'/s/'+id
  await page.goto(link)
  const audio=page.locator('audio')
  const pos=await audio.boundingBox()
  await page.tap('audio',{position:{x:23,y:26}})
  await page.waitForFunction(()=>document.querySelector('audio').currentTime>.35)
  await shot('play')
  await page.waitForSelector('#wave[data-active]')
  const frame=()=>page.evaluate(()=>document.querySelector('canvas').toDataURL())
  const first=await frame()
  await page.waitForTimeout(550)
  await shot('motion')
  assert.notEqual(first,await frame())
  assert.deepEqual(await audio.boundingBox(),pos)
  await audio.evaluate(a=>a.pause())
  await page.waitForSelector('#wave[data-active]',{state:'hidden'})
  await page.emulateMedia({reducedMotion:'reduce'})
  await audio.evaluate(a=>{a.currentTime=9;return a.play()})
  await page.waitForFunction(()=>document.querySelector('audio').currentTime>9.3)
  assert.equal(await page.locator('#wave[data-active]').count(),0)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForSelector('#wave[data-active]')
  await audio.evaluate(a=>{a.currentTime=19.8})
  await page.waitForFunction(()=>document.querySelector('audio').ended)
  await page.waitForSelector('#wave[data-active]',{state:'hidden'})
  if (width===390 && colorScheme==='light') {
    const plain=await browser.newPage({javaScriptEnabled:false})
    await plain.goto(link)
    await plain.click('audio',{position:{x:24,y:26}})
    await plain.waitForTimeout(700)
    assert(await plain.locator('audio').evaluate(a=>a.currentTime>.15))
    await plain.close()
  }
  store.update(id,{public:false})
  assert.equal((await page.goto(link)).status(),404)
  for(const photo of [true,false]) {
    const key=randomUUID()
    store.reserve(key,400000)
    await store.record({id:key,title:'Quiet Tides',public:true,seconds:20},bytes,photo?art:null)
    await page.goto(base+'/s/'+key)
    await page.tap('audio',{position:{x:23,y:26}})
    await page.waitForSelector('#wave[data-active]')
    await shot(photo?'photo':'missing')
    assert(!requests.includes('/songs/'+key+'/cover'))
  }
  assert(!requests.some(path=>/^\/(session|library|taste|jobs|credits)/.test(path)))
  assert.deepEqual(errors,[])
  await page.close()
  console.log(width,colorScheme,'passed')
}
async function styles(id,width,colorScheme,guest) {
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(7000)
  const shot=name=>page.screenshot({path:join(frames,[width,colorScheme,guest?'guest':'owner',name].join('-')+'.png')})
  await page.addInitScript(()=>{
    const A=window.Audio
    window.Audio=class extends A {constructor(){super();window.player=this}}
  })
  for(const genre of ['phonk','pop','house']) {
    store.update(id,{refinedPrompt:genre+' private sentinel\n\nLyrics:\n[Verse]\nFixture line\nAnother line'})
    await page.goto(guest?base+'/s/'+id:base)
    if(guest) {
      if (!process.env.BEFORE) assert.equal(await page.getAttribute('#wave','data-shape'),{phonk:'sharp',pop:'round',house:'pulse'}[genre])
      assert.doesNotMatch(await page.content(),/private sentinel|\b(?:phonk|pop|house)\b|Fixture line/i)
      await page.evaluate(()=>window.player=document.querySelector('audio'))
      await page.tap('audio',{position:{x:23,y:26}})
    } else {
      if(genre==='phonk') {
        await page.fill('#password',password)
        await page.tap('#login button')
      }
      await page.tap('#playSleeve')
      await page.waitForFunction(()=>document.querySelector('#title').textContent==='Test Signal')
    }
    await page.waitForSelector('#wave[data-active]')
    for(const t of [2.35,3.03]) {
      await page.evaluate(t=>{player.currentTime=t},t)
      await page.waitForFunction(()=>!player.seeking && !player.paused)
      await page.waitForTimeout(60)
      await shot(genre+'-'+t)
    }
    if(genre==='phonk') {
      if(process.env.BEFORE) assert(await page.isDisabled('#lyrics'))
      else {
        await page.tap('#lyrics')
        await page.waitForSelector('#lines small')
        assert.match(await page.textContent('#lines'),/Lyric draft.*Fixture line/)
        assert.doesNotMatch(await page.textContent('#lines'),/sentinel/)
        assert.equal(await page.locator('#lines [aria-current]').count(),0)
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('#lines')).opacity==='1')
        await shot('draft')
        await page.tap('#lyrics')
        assert(await page.evaluate(()=>!player.paused))
      }
    }
  }
  await page.close()
}
try {
  const id=randomUUID()
  store.reserve(id,400000)
  await store.record({id,title:'Test Signal',public:true,seconds:20,rating:'like',prompt:'Test mood',createdAt:new Date().toISOString()},bytes)
  await store.illustrate(id,async()=>art)
  for(const width of [390,320]) for(const c of ['light','dark']) for(const guest of [false,true]) await styles(id,width,c,guest)
  await Promise.all([390,320].flatMap(w=>['light','dark'].map(c=>run(w,c))))
} finally {await browser.close();server.close();await rm(dir,{recursive:true,force:true})}
