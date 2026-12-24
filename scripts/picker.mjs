// Local synthetic library only. Optionally set PICKER_AUDIO to a long test signal
// for the reactive frames. Use --before /path/to/archive for the old player.
import assert from 'node:assert/strict'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {recording} from './recording.mjs'

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const before=process.argv[2]==='--before'
const root=before?resolve(process.argv[3]):fileURLToPath(new URL('../',import.meta.url))
const {station}=await import(join(root,'server.js'))
const {library}=await import(join(root,'library.js'))
const frames=await mkdtemp(join(tmpdir(),before?'picker-before-':'picker-after-'))
const audio=process.env.PICKER_AUDIO?await readFile(process.env.PICKER_AUDIO):recording()
console.log('Private frames in',frames)
const browser=await chromium.launch()
const titles=['Every Switchback on the Old Road Between Two Distant Cities','Velvet Window','Signal Lantern',
  'Wild Honey','Faint Echo','Pine Needle','Lucky Coin','Paper Moon','Violet Hill','Harbor Rain','Ruby Terrace','Tender Steel']
const ids=titles.map((_,i)=>'721ddc98-f365-4394-a832-d4e8e946cc'+String(i).padStart(2,'0'))
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'picker-fixture-'))
  const password=randomUUID()
  const store=library(dir),errors=[],events=[]
  const favorite=colorScheme==='light'?1:2
  for (const [i,id] of ids.entries()) {
    store.reserve(id,audio.length)
    await store.record({id,title:titles[i],prompt:i===3?'Brushed marimba and warm jazz':'Slow ambient piano',
      createdAt:new Date(1774000000000-i*60000).toISOString(),seconds:process.env.PICKER_AUDIO?150:20,
      cover:false,public:false,cost:100,rating:i===favorite?'like':null},audio)
  }
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
    async url=>{
      if (!url.endsWith('/subscription')) errors.push('unexpected provider request')
      return Response.json({character_limit:10000,character_count:5})
    })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const base='http://127.0.0.1:'+server.address().port
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,
    isMobile:width<768,hasTouch:true,colorScheme})
  page.setDefaultTimeout(7000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    const path=new URL(r.url()).pathname
    if (path==='/taste') events.push(r.postDataJSON().action)
    if (/^\/(song|suggest|refine|match|rate|share)$/.test(path)) errors.push(path)
  })
  const tap=selector=>page.tap(selector)
  const shot=name=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+name+'.png')})
  const queue=()=>page.locator('#upnext ol li').evaluateAll(rows=>rows.map(li=>li.dataset.art.split(':')[0]))
  const visiblePicker=()=>page.waitForSelector('#picker')
  const open=async()=>{await tap('#addQueue');await visiblePicker()}
  const pick=i=>'#pickList li[data-id="'+ids[i]+'"] .pick'
  async function bounds(state) {
    const result=await page.evaluate(()=>{
      const left={},small=[],wide=[]
      const w=innerWidth
      for (const s of ['header','#title','#scrub','#createToggle','#upnext h2','#question','#upnext li']) {
        const el=document.querySelector(s)
        if (el?.getClientRects().length) left[s]=Math.round(el.getBoundingClientRect().left)
      }
      for (const el of document.querySelectorAll('#listen button,#addQueue,#picker button,#picker input,#close,.remember')) {
        const r=el.getBoundingClientRect()
        if (!r.width || !r.height || r.y>innerHeight || r.bottom<0) continue
        const name=el.id || el.className
        if (r.width<43.99 || r.height<43.99) small.push([name,r.width,r.height])
        if (r.left<-.5 || r.right>w+.5) wide.push(name)
      }
      const play=document.getElementById('play').getBoundingClientRect()
      const panel=document.getElementById('player').getBoundingClientRect()
      return {left,small,wide,overflow:document.documentElement.scrollWidth-w,
        offset:play.width?Math.round(play.x+play.width/2-panel.x-panel.width/2):0}
    })
    console.log(width,colorScheme,state,JSON.stringify(result))
    if (!before) {
      assert.equal(result.overflow,0)
      assert.deepEqual(result.wide,[])
      assert.ok(Math.abs(result.offset)<=1)
      assert.deepEqual(result.small,[])
    }
  }
  try {
    await page.addInitScript(()=>{
      const A=window.Audio
      window.Audio=class extends A {constructor(...args){super(...args);if(!args.length) window.player=this}}
    })
    await page.goto(base)
    assert(!await page.isVisible('#addQueue'))
    await page.fill('#password',password)
    await tap('#login button')
    await page.waitForSelector('#playSleeve')
    await shot('idle')
    await bounds('idle')
    if (!before) {
      assert.equal(await page.getAttribute('#addQueue','aria-label'),'Add to queue')
      await tap('#autoQueue')
      await open()
      await page.waitForSelector('#pickList li')
      assert.equal(await page.locator('#pickList li').first().getAttribute('data-id'),ids[favorite])
      await shot('recommended')
      await bounds('picker')
      await tap('#recent')
      assert.deepEqual(await page.locator('#pickList li').evaluateAll(list=>list.map(el=>el.dataset.id)),ids)
      await tap('#pickSearch')
      await page.keyboard.type('marimba')
      assert.equal(await page.locator('#pickList li:visible').count(),1)
      assert.deepEqual(events,[])
      await tap(pick(3))
      await page.waitForFunction(id=>player.currentSrc.includes(id) && player.currentTime>.12,ids[3])
      assert.equal(await page.isDisabled(pick(3)),true)
      assert.equal(await page.inputValue('#pickSearch'),'marimba')
      await shot('added')
      assert.deepEqual(await queue(),[])
      await page.fill('#pickSearch','zzzzzzzz')
      assert.equal(await page.locator('#pickList li:visible').count(),0)
      await shot('no-results')
      await page.fill('#pickSearch','')
      assert.equal(await page.isVisible('#transport'),true)
      await tap('#close')
      await page.waitForFunction(()=>document.activeElement.id==='addQueue')
      await page.reload()
      await page.waitForSelector('#playSleeve')
      await tap('#autoQueue')
    }
    if (before) { await tap('#gear'); await tap('#libraryTab') }
    else await open()
    await tap('#saved-'+ids[0]+' .playSong')
    if (before) await tap('#return')
    await page.waitForFunction(()=>!player.paused && player.currentTime>.2)
    await page.waitForSelector('#wave[data-active]')
    await shot('playing')
    await bounds('playing')
    const frame=()=>page.evaluate(()=>document.querySelector('#wave').toDataURL())
    const first=await frame()
    await page.waitForTimeout(550)
    await shot('motion')
    if (process.env.PICKER_AUDIO) assert.notEqual(first,await frame())
    await page.evaluate(()=>{player.playbackRate=5})
    await page.waitForSelector('#question button')
    await page.evaluate(rate=>{player.playbackRate=rate},process.env.PICKER_AUDIO?1:.3)
    await shot('feedback')
    await bounds('feedback')
    const automatic=await queue()
    assert.equal(automatic.length,2)
    if (!before) {
      const time=await page.evaluate(()=>player.currentTime)
      const [a,b,c]=ids.map((id,i)=>i).filter(i=>i && !automatic.includes(ids[i])).slice(-3)
      await open()
      await tap('#recent')
      await tap(pick(a))
      const position=()=>page.evaluate(()=>document.querySelector('#sheetBody').scrollTop)
      await tap(pick(b))
      const scroll=await position()
      assert.deepEqual((await queue()).slice(0,2),[ids[a],ids[b]])
      await tap(pick(b))
      assert(!((await queue()).includes(ids[b])))
      assert.ok(Math.abs(await position()-scroll)<3)
      await tap(pick(c))
      const promote=ids.indexOf(automatic[1])
      await tap(pick(promote))
      const added=await queue()
      assert.deepEqual(added.slice(0,3),[ids[a],ids[c],automatic[1]])
      assert.equal(new Set(added).size,added.length)
      await shot('multiple')
      await page.goBack()
      await page.waitForFunction(()=>document.activeElement.id==='addQueue')
      assert(await page.evaluate(t=>!player.paused && player.currentTime>t,time))
      await shot('queue')
      await bounds('queue')
      await page.locator('#upnext .handle').first().press('ArrowDown')
      assert.deepEqual((await queue()).slice(0,2),[ids[c],ids[a]])
      await tap('#play')
      await open()
      await tap('#close')
      assert(await page.evaluate(()=>player.paused))
      assert.deepEqual((await queue()).slice(0,2),[ids[c],ids[a]])
      await tap('#play')
    }
    if (before) return
    const addedSongs=await queue()
    const extra=ids.findIndex(id=>!addedSongs.includes(id) && id!==ids[0])
    await open()
    await tap(pick(extra))
    await tap('#close')
    assert((await queue()).includes(ids[extra]))
    await shot('saved-return')
    const pending=randomUUID()
    await page.route('**/jobs/'+pending,r=>r.fulfill({status:202,json:{requestId:pending,title:'Previous request'}}))
    await page.evaluate(async id=>{
      const {session}=await (await fetch('/session')).json()
      sessionStorage.setItem('pendingSong',session+':'+id)
    },pending)
    await page.reload()
    await page.waitForSelector('ol li')
    await page.waitForSelector('#saved-'+ids[0],{state:'attached'})
    await shot('pending')
    await bounds('pending')
    if (!before) {
      await open()
      await tap('#recent')
      await tap(pick(0))
      await tap('#close')
      assert.equal((await queue()).length,2)
      assert.equal((await queue())[1],ids[0])
      assert(!await page.isVisible('#checkJob'))
      await page.evaluate(()=>sessionStorage.removeItem('pendingSong'))
      await page.route('**/library',route=>route.fulfill({json:{songs:[]}}))
      await page.reload()
      await page.waitForSelector('#refresh:not([aria-busy])',{state:'attached'})
      await open()
      await page.waitForSelector('#libraryStatus:not(:empty)')
      assert.equal(await page.locator('#pickList li').count(),0)
      await shot('empty')
      await page.unroute('**/library')
      await page.route('**/library',route=>route.fulfill({status:503,json:{error:'Unavailable'}}))
      await page.reload()
      await page.waitForFunction(()=>document.getElementById('libraryStatus').textContent.includes('unavailable'))
      await open()
      await page.waitForFunction(()=>document.getElementById('libraryStatus').textContent.includes('unavailable'))
      await shot('error-recovery')
      await page.unroute('**/library')
      await page.route('**/library',route=>route.fulfill({json:{songs:store.list().map(song=>({...song,rating:null}))}}))
      await page.reload()
      await page.waitForSelector('#playSleeve')
      await open()
      await page.waitForSelector('#pickList li')
      assert.equal(await page.locator('#pickList li:visible').count(),ids.length)
      await page.unroute('**/library')
      await page.route('**/library',route=>route.fulfill({status:503,json:{error:'Unavailable'}}))
      await page.evaluate(()=>window.dispatchEvent(new Event('online')))
      await page.waitForFunction(()=>document.getElementById('libraryStatus').textContent.includes('unavailable'))
      assert.equal(await page.locator('#pickList li:visible').count(),ids.length)
      await shot('stale')
      await page.evaluate(()=>{const channel=new BroadcastChannel('radio');channel.postMessage('lock');channel.close()})
      await page.waitForSelector('#password')
      assert.equal(await page.locator('#pickList li').count(),0)
      assert.equal(await page.isVisible('#picker'),false)
    }
    assert.deepEqual(errors,[])
  } catch (error) {
    await shot('error')
    console.error(width,colorScheme,errors)
    throw error
  } finally {
    await page.close()
    server.close()
    await rm(dir,{recursive:true,force:true})
  }
}
try {
  for (const width of [390,320,1280]) await Promise.all(['light','dark'].map(scheme=>run(width,scheme)))
} finally {await browser.close()}
