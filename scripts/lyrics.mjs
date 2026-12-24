import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {recording} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const before=process.argv[2]==='--before'
const root=resolve(before?process.argv[3]:'.')
const {station}=await import(join(root,'server.js'))
const {library}=await import(join(root,'library.js'))
const frames=await mkdtemp(join(tmpdir(),'words-'))
console.log(frames)
const password=randomUUID(),dir=await mkdtemp(join(tmpdir(),'lyrics-'))
const store=library(dir)
const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},async url=>{
  assert(url.endsWith('/subscription'))
  return Response.json({character_limit:1000,character_count:0})
})
const id='721ddc98-f365-4394-a832-d4e8e946cc01',other=randomUUID()
const title='Every Switchback on the Old Road Between Two Distant Cities'
const words='The train rolls in. A door ajar. Daylight at the station. All the way home. '.repeat(9).trim()
const lyrics=words.replace(/\[.*?\]/g,'').trim().split(/\s+/).slice(0,90).map((word,i)=>({
  word,start_ms:100+i*215,end_ms:295+i*215
}))
const bytes=recording()
for(const key of [id,other]){
  store.reserve(key,bytes.length)
  await store.record({id:key,title:key===id?title:'Second Signal',public:true,...(key===id && {lyrics}),rating:key===id?'like':null,
    prompt:key===id?'Private sentinel · Jazz':'Only original',refinedPrompt:key===id?'Studio sentinel '+('Long sample text. '.repeat(28))+'\n\nLyrics:\n'+words:'Only original',
    seconds:20,createdAt:new Date().toISOString(),cost:40},bytes)
}
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port
const b=await chromium.launch()
async function run(width,colorScheme,guest) {
  const page=await b.newPage({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,
    isMobile:width<768,hasTouch:true,colorScheme})
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const tap=s=>page.tap(s)
  const shot=s=>page.screenshot({path:join(frames,[width,colorScheme,guest?'guest':'owner',s].join('-')+'.png')})
  await page.addInitScript(()=>{
    const A=window.Audio
    window.Audio=class extends A {constructor(...args){super(...args);if(!args.length) window.player=this}}
  })
  await page.goto(guest?base+'/s/'+id:base)
  if(guest){
    await page.evaluate(()=>window.player=document.querySelector('audio'))
    await page.tap('audio',{position:{x:24,y:26}})
  }else{
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#playSleeve')
    await page.waitForFunction(title=>document.querySelector('#title').textContent===title,title)
  }
  await page.waitForFunction(()=>player.currentTime>.25)
  if(!before) {
    if(guest) assert.equal(await page.title(),title+' · Jinx')
    else assert.equal(await page.evaluate(()=>navigator.mediaSession.metadata.artist),'Jinx')
  }
  await shot('player')
  if (!before) {
    if (guest) {
      assert.equal(await page.locator('#songInfo').count(),0)
      assert.doesNotMatch(await page.content(),/Private sentinel|Studio sentinel/)
    } else {
      const tools=await page.locator('.identity button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()))
      assert.equal(tools.length,6)
      assert(tools.every((b,i)=>b.width>=44 && b.height>=44 && b.y===tools[0].y && b.right<=width && (!i || b.left>=tools[i-1].right)))
      const src=await page.evaluate(()=>player.src)
      const count=await page.locator('ol li').count()
      await tap('#songInfo')
      const notes=page.locator('#songBody p')
      assert.match(await notes.first().textContent(),/^Original promptPrivate sentinel/)
      assert.match(await notes.nth(1).textContent(),/^Expanded promptStudio sentinel/)
      assert.equal(await page.locator('#songBody button,#songBody details').count(),0)
      assert(await page.locator('#sheetBody').evaluate(el=>el.scrollWidth<=el.clientWidth))
      const pos=await page.evaluate(()=>player.currentTime)
      await shot('info')
      await page.waitForFunction(t=>player.currentTime>t+.1,pos)
      await page.goBack()
      await page.waitForFunction(()=>document.activeElement.id==='songInfo')
      await page.keyboard.press('Enter')
      await page.waitForSelector('#songBody p')
      await page.keyboard.press('Escape')
      await page.waitForFunction(()=>document.activeElement.id==='songInfo' && !history.state.sheet)
      assert.equal(await page.evaluate(()=>player.src),src)
      assert.equal(await page.locator('ol li').count(),count)
      await tap('#gear')
      await tap('#libraryTab')
      await tap('#saved-'+id+' .more')
      assert(!await page.locator('#songBody details').first().evaluate(d=>d.open))
      await tap('#close')
      await tap('#return')
    }
  }
  if(!before) await read(page,guest,tap,shot)
  assert.deepEqual(errors,[])
  await page.close()
}
try {
  for(const width of [390,320,1280]) for(const theme of ['light','dark']) for(const guest of [false,true]) await run(width,theme,guest)
} finally {await b.close();server.close();await rm(dir,{recursive:true,force:true})}

async function read(page,guest,tap,shot) {
  const button=page.locator('#lyrics')
  assert.equal(await button.getAttribute('aria-label'),'Lyrics')
  const bounds=await button.boundingBox()
  assert(bounds.width>=44 && bounds.height>=44 && bounds.x+bounds.width<=page.viewportSize().width)
  const retry=guest && page.viewportSize().width===320
  if(retry) await page.route('**/lyrics',r=>r.fulfill({status:503}),{times:1})
  const start=await page.evaluate(()=>player.currentTime)
  await tap('#lyrics')
  if (retry) await tap('#lines button')
  await page.waitForSelector('#lines [aria-current]')
  assert.equal(await button.getAttribute('aria-pressed'),'true')
  assert.deepEqual(await button.boundingBox(),bounds)
  assert.equal(await page.locator('#reader,dialog[open]').count(),0)
  if(!guest){
    await tap('#songInfo')
    await page.waitForSelector('#songBody p')
    await page.goBack()
    await page.waitForSelector('#sheet',{state:'hidden'})
    assert.equal(await button.getAttribute('aria-pressed'),'true')
  }
  await page.waitForFunction(t=>!player.paused && player.currentTime>t+.35,start)
  await shot('reading')
  await page.evaluate(()=>{player.pause();player.currentTime=12.2})
  await page.waitForFunction(()=>document.querySelectorAll('#lines span')[56]?.hasAttribute('aria-current'))
  await page.waitForFunction(()=>document.querySelector('#lines').scrollTop>0)
  await shot('seek')
  if(page.viewportSize().width===390){
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.evaluate(()=>{
      const lines=document.querySelector('#lines')
      lines.dispatchEvent(new WheelEvent('wheel'))
      lines.scrollTop=0
      return player.play()
    })
    await page.waitForFunction(()=>player.currentTime>13.2)
    assert.equal(await page.locator('#lines').evaluate(e=>e.scrollTop),0)
    await page.evaluate(()=>{player.pause();player.currentTime=.30})
    await page.waitForFunction(()=>!document.querySelector('#lines [aria-current]'))
    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{value:true,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'))
      player.currentTime=3.2
    })
    await page.waitForFunction(()=>!player.seeking)
    await page.evaluate(()=>{
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForFunction(()=>document.querySelectorAll('#lines span')[14]?.hasAttribute('aria-current'))
  }
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>document.activeElement.id==='lyrics' && !history.state?.reader)
  await tap('#lyrics')
  await page.waitForSelector('#lines [aria-current]')
  await page.goBack()
  await page.waitForFunction(()=>document.activeElement.id==='lyrics' && document.querySelector('#lines').inert)
  await tap('#lyrics')
  await page.waitForSelector('#lines [aria-current]')
  await tap('#lyrics')
  await page.waitForFunction(()=>!history.state?.reader)
  await page.evaluate(()=>{player.currentTime=19.8;return player.play()})
  await page.waitForFunction(()=>player.ended || document.querySelector('#title')?.textContent==='Second Signal')
  if(guest) {
    if(page.viewportSize().width===390){
      await page.evaluate(()=>{player.currentTime=.15;return player.play()})
      await tap('#lyrics')
      await page.waitForSelector('#lines [aria-current]')
      store.update(id,{public:false})
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
      await page.waitForFunction(()=>document.querySelector('#lyrics').disabled)
      assert.equal(await page.textContent('#lines'),'')
      store.update(id,{public:true})
    }
    await page.goto(base+'/s/'+other)
  } else await page.waitForFunction(()=>document.querySelector('#title').textContent==='Second Signal')
  assert(await button.isDisabled())
  assert.equal(await button.getAttribute('aria-label'),'Lyrics unavailable')
  await shot('disabled')
  if(!guest){
    await tap('#songInfo')
    assert.equal(await page.locator('#songBody p').count(),1)
    assert.equal(await page.textContent('#songBody p'),'Original promptOnly original')
    await shot('info-no-lyrics')
    await page.evaluate(()=>document.querySelector('#previous').click())
    await page.waitForFunction(()=>!document.querySelector('#sheet').open && !document.querySelector('#songBody').textContent)
    await page.waitForFunction(()=>!document.querySelector('#lyrics').disabled)
    await tap('#lyrics')
    await page.waitForSelector('#lines [aria-current]')
    await page.evaluate(()=>{player.currentTime=19.8})
    await page.waitForFunction(()=>document.querySelector('#lines').inert)
    assert.equal(await page.textContent('#lines'),'')
    if(page.viewportSize().width<=390){
      await tap('#previous')
      await tap('#lyrics')
      await page.waitForSelector('#lines [aria-current]')
      if(page.viewportSize().width===390) {
        await tap('#lyrics')
        await tap('#songInfo')
      }
      await page.evaluate(()=>new BroadcastChannel('radio').postMessage('lock'))
      await page.waitForSelector('#login')
      assert.equal(await page.textContent('#songBody'),'')
      assert.equal(await page.textContent('#lines'),'')
    }
  }
}
