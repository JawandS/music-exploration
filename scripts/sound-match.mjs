import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {station} from '../server.js'
import {library} from '../library.js'
import {mp3,recording} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser=await chromium.launch()
const frames=await mkdtemp(join(tmpdir(),'sound-'))
console.log('Private frames in',frames)
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'sound-test-'))
  const password=randomUUID(),id=randomUUID()
  const store=library(dir)
  store.reserve(id,400000)
  await store.record({id,title:'Coastal Lights',prompt:'Private words',seconds:20,public:false,rating:'like',createdAt:new Date().toISOString()},recording())
  const wait=Promise.withResolvers()
  let calls=0,unwanted=0
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},async url=>{
    if (url.endsWith('/subscription')) return Response.json({character_limit:5000,character_count:0})
    if (!url.includes('/music/stream')) unwanted++
    if (++calls===3) await wait.promise
    return new Response(mp3(15),{headers:{'content-type':'audio/mpeg','character-cost':'206'}})
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:width<800,hasTouch:true,colorScheme})
  const tap=s=>page.tap(s)
  const shot=name=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+name+'.png')})
  const btn=name=>page.getByRole('button',{name,exact:true})
  const click=name=>btn(name).tap()
  const errors=[],actions=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(9000)
  await page.addInitScript(()=>{
    window.players=[]
    window.Audio=class extends Audio {
      constructor(...args){super(...args);players.push(this)}
    }
  })
  let lost=width===390 && colorScheme==='dark'
  await page.route('**/match',async r=>{
    if (r.request().method()==='POST') {
      actions.push(r.request().postDataJSON().action)
      if (lost) {lost=false;await r.fetch();return r.abort()}
    }
    return r.continue()
  })
  const both=async()=>{
    await click('Play A')
    await btn('Pause A').waitFor()
    await click('Play B')
    await btn('Pause B').waitFor()
    assert.equal(await page.evaluate(()=>players.filter(a=>!a.paused).length),1)
    await btn('More like B').waitFor()
  }
  try {
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#playSleeve')
    await page.waitForFunction(()=>players[0].currentTime>.1)
    await tap('#gear')
    await shot('settings')
    await tap('#matchTab')
    await btn('Create 4 clips').waitFor()
    await shot('intro')
    assert.equal(calls,0)
    const drop=lost
    await btn('Create 4 clips').evaluate(el=>{el.click();el.click()})
    if(drop) await click('Check set')
    await btn('Play A').waitFor()
    assert.equal(await btn('More like A').isDisabled(),true)
    assert.equal(calls,3)
    await both()
    await shot('pair')
    assert(await page.evaluate(()=>players[0].paused))
    await tap('#back')
    await page.waitForFunction(()=>players.every(a=>a.paused))
    await tap('#matchTab')
    await both()
    await click('More like A')
    await btn('Undo').waitFor()
    await shot('pending')
    wait.resolve()
    await both()
    await click('More like B')
    await page.getByText('Final',{exact:true}).waitFor()
    await both()
    await shot('final')
    await click('More like B')
    await btn('Use in Create song').waitFor()
    await shot('summary')
    await click('Undo')
    await both()
    await click('Neither')
    await page.getByText('Your picks').waitFor()
    await shot('neither')
    await click('Undo')
    await both()
    await click('More like A')
    await click('Use in Create song')
    await page.waitForSelector('#description')
    assert(await page.isVisible('#listen'))
    assert((await page.inputValue('#description')).length>50)
    await shot('draft')
    let attempts=0
    await page.route('**/song',r=>{
      attempts++
      return r.fulfill({status:422,json:{failed:true,error:'Test song unavailable.'}})
    })
    await tap('#add')
    await page.waitForSelector('#jobStatus')
    assert(await page.isVisible('#listen'))
    assert.equal(attempts,1)
    await shot('recovery')
    await page.reload()
    await tap('#gear')
    await tap('#matchTab')
    await btn('Use in Create song').waitFor()
    assert.equal(actions.filter(a=>a==='start').length,1)
    assert.deepEqual(errors,[])
    assert.equal(calls,4)
    assert.equal(unwanted,0)
    console.log(width,colorScheme,'passed')
  } finally {
    wait.resolve()
    await page.close()
    server.close()
    await rm(dir,{recursive:true,force:true})
  }
}
try {
  for (const width of [390,320,1280]) await Promise.all(['light','dark'].map(c=>run(width,c)))
} finally {await browser.close()}
