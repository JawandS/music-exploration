import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {station} from '../server.js'
import {library} from '../library.js'
import {recording} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const root=await mkdtemp(join(tmpdir(),'repetition-'))
const frames=await mkdtemp(join(tmpdir(),'repeat-'))
console.log('Private frames in',frames)
const before=Boolean(process.env.BEFORE)
const password=randomUUID()
const server=station({RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fake',OPENAI_API_KEY:'fake',RADIO_DATA_DIR:root},async()=>new Response(null,{status:403}))
const browser=await chromium.launch()
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base='http://127.0.0.1:'+server.address().port
  const store=library(root)
  const ids=[]
  for (const [i,title] of ['Night Ferry','North Pier','Windward','Sunlit Barn','Cider Mill','Long Orchard','Crossing'].entries()) {
    const id=randomUUID()
    ids.push(id)
    store.reserve(id,300000)
    await store.record({id,title,seconds:20,public:true,rating:i===3?'like':null,prompt:i<3?'Dark intense phonk':'Soft acoustic folk',createdAt:new Date().toISOString()},recording())
  }
  async function run(width,colorScheme,guest){
    const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:width<600,hasTouch:true,colorScheme,deviceScaleFactor:1})
    page.setDefaultTimeout(7000)
    const errors=[],events=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',async route=>{
      const r=route.request(),u=new URL(r.url())
      if(u.origin!==base || u.pathname==='/song') {errors.push('Unexpected submission');return route.abort()}
      if(u.pathname==='/taste' && r.method()==='POST') {
        events.push(r.postDataJSON().action)
        // Each viewport starts without listens from the preceding journey.
        return route.fulfill({response:await route.fetch({method:'GET',postData:''})})
      }
      return route.continue()
    })
    await page.addInitScript(()=>{
      const A=window.Audio
      window.Audio=class extends A{constructor(){super();window.player=this}}
      window.actions={}
      if(navigator.mediaSession) navigator.mediaSession.setActionHandler=(k,v)=>actions[k]=v
    })
    const tap=s=>page.tap(s)
    const shot=state=>page.screenshot({path:join(frames,[width,colorScheme,guest?'guest':'owner',state].join('-')+'.png')})
    await page.goto(base+(guest?'/s/'+ids[0]:''))
    const playFromPicker=async i=>{
      await tap('#addQueue')
      await tap('#saved-'+ids[i]+' .playSong')
      await page.waitForFunction(id=>!window.player.paused && player.currentSrc.includes(id),ids[i])
    }
    if(guest){
      await page.evaluate(()=>{window.player=document.querySelector('audio')})
      const box=await page.locator('audio').boundingBox()
      await page.tap('audio',{position:{x:22,y:box.height/2}})
    } else {
      await page.fill('#password',password)
      await tap('#login button')
      await playFromPicker(0)
      await page.waitForSelector('ol li:nth-child(2)')
    }
    await page.waitForFunction(()=>!player.paused && player.currentTime>0)
    const order=()=>page.locator('ol li').evaluateAll(rows=>rows.map(n=>n.dataset.art.split(':')[0]))
    let titles=await order()
    await shot('playing')
    if(!guest) {
      console.log(width,colorScheme,'picks',titles.map(id=>ids.indexOf(id)))
      await page.locator('ol li:last-child').scrollIntoViewIfNeeded()
      await shot('picks')
      await page.evaluate(()=>scrollTo(0,0))
    }
    if(before){await page.close();return}
    if(!guest) assert.deepEqual([...titles].sort(),ids.slice(1,3).sort())
    if (!guest && colorScheme==='dark') {
      await tap('#autoQueue')
      await tap('#addQueue')
      await tap('#saved-'+ids[1]+' .pick')
      await tap('#close')
      titles=await order()
      assert.deepEqual(titles,[ids[1]])
    }
    const toggle=page.getByRole('button',{name:'Repeat one',exact:true})
    const box=await toggle.boundingBox()
    assert(box.width>=44 && box.height>=44 && box.x+box.width<=width)
    if(!guest) {
      const play=await page.locator('#play').boundingBox(),next=await page.locator('#skip').boundingBox()
      const panel=await page.locator('#transport').boundingBox()
      assert(Math.abs(play.x+play.width/2-panel.x-panel.width/2)<2 && next.x+next.width<=box.x)
    }
    assert.equal(await toggle.getAttribute('aria-pressed'),'false')
    await toggle.focus()
    await page.keyboard.press('Space')
    assert.equal(await toggle.getAttribute('aria-pressed'),'true')
    await shot('loop')
    const finish=()=>page.evaluate(()=>{player.currentTime=player.duration-.15})
    // Observe complete native wraps on one pair of screens. Other sizes
    // seek just before the end to exercise a manual seek with repeat on.
    const full=width===390 && colorScheme==='light'
    if (full) await page.evaluate(()=>{
      player.pause()
      player.currentTime=0
      player.playbackRate=10
      return player.play()
    })
    for(let i=0;i<2;i++){
      if (full) await page.waitForFunction(()=>player.currentTime>16)
      else await finish()
      await page.waitForFunction(()=>!player.paused && !player.seeking && player.currentTime<2)
      assert.deepEqual(await order(),titles)
      assert.equal(await page.evaluate(id=>player.currentSrc.includes(id),ids[0]),true)
    }
    assert(!events.includes('replay') && events.filter(e=>e==='start').length<=1)
    if (full) await page.evaluate(()=>{player.playbackRate=1})
    await toggle.tap()
    await finish()
    if(guest) await page.waitForFunction(()=>player.ended)
    else {
      await page.waitForFunction(id=>player.currentSrc.includes(id),titles[0])
      await toggle.tap()
      if (colorScheme==='dark') await tap('#autoQueue')
      await playFromPicker(3)
      assert.equal(await toggle.getAttribute('aria-pressed'),'false')
      await page.waitForFunction(()=>document.querySelectorAll('ol li').length===2)
      assert((await order()).every(id=>ids.indexOf(id)>3))
      await toggle.tap()
      await page.evaluate(()=>actions.previoustrack())
      assert.equal(await toggle.getAttribute('aria-pressed'),'false')
      await toggle.tap()
      await page.evaluate(()=>actions.nexttrack())
      assert.equal(await toggle.getAttribute('aria-pressed'),'false')
    }
    await toggle.tap()
    await page.evaluate(()=>player.dispatchEvent(new Event('error')))
    assert.equal(await toggle.getAttribute('aria-pressed'),'false')
    assert.deepEqual(errors,[])
    await page.close()
  }
  for(const width of [390,320,1280]) await Promise.all(['light','dark'].flatMap(mode=>[true,false].map(g=>run(width,mode,g))))
} finally {
  await browser.close()
  server.close()
  await rm(root,{recursive:true,force:true})
}
