import {isReview,reviewAnswer} from './plan-fixture.mjs'
import {fixtureBrief,structuredFixture} from './plan-fixture.mjs'
// Loopback only. Keep native playback, overriding played ranges to advance the
// listening threshold without relying on a seek or waiting through three songs.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {station} from '../server.js'
import {library} from '../library.js'
import {recording,mp3} from './recording.mjs'
import jpeg from 'jpeg-js'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),'preferences-'))
console.log('Private frames in',frames)
const browser=await chromium.launch()
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'taste-test-'))
  const password=randomUUID()
  const store=library(dir),ids=[]
  for (const [i,prompt] of ['Dreamy jazz','Downtempo house','Funk','Ambient','Rock','Phonk','Lo-fi'].entries()) {
    const id=randomUUID()
    ids.push(id)
    store.reserve(id,400000)
    await store.record({id,title:'River '+i,prompt,...(i===0 && width===390 && colorScheme==='light'?{}:{choices:{bass:'balanced',voice:'instrumental'}}),seconds:20,
      rating:i===0?'like':null,createdAt:new Date().toISOString(),cover:false},recording())
  }
  const music=[]
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
    async (url,opts)=>{
    if (isReview(url,opts)) return reviewAnswer()
      if (url.endsWith('subscription')) return Response.json({character_limit:1000,character_count:50})
      if (url.endsWith('generations')) return new Response(null,{status:503})
      if (url.endsWith('/responses')) {
        const text=JSON.stringify(structuredFixture({brief:'Heavy low end, bouncy broken drums and slow pulse with intense energy. No vocals.',title:'Low Water',alternateTitle:'Distant Tide',
          seconds:127,hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''}))
        return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
      }
      music.push(fixtureBrief(JSON.parse(opts.body)))
      return new Response(mp3(127),{headers:{'content-type':'audio/mpeg','character-cost':'50'}})
    })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},colorScheme,hasTouch:true,isMobile:true})
  const errors=[],events=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if (r.url().endsWith('/taste')) events.push(r.postDataJSON().action)})
  const tap=s=>page.tap(s)
  const shot=label=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+label+'.png')})
  const bounds=()=>page.evaluate(()=>['#play','#vote','#createToggle','#upnext'].map(selector=>document.querySelector(selector).getBoundingClientRect().y))
  const playing=()=>page.waitForFunction(()=>!player.paused && player.currentTime>.3)
  page.setDefaultTimeout(7500)
  try {
    await page.addInitScript(()=>{
      const A=window.Audio
      window.Audio=class extends A {
        constructor(){super();window.player=this}
        get played(){return {length:1,start:()=>0,end:()=>window.seconds || .4}}
      }
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await page.waitForSelector('#playSleeve')
    await tap('#playSleeve')
    const tick=seconds=>page.evaluate(value=>{window.seconds=value;player.dispatchEvent(new Event('timeupdate'))},seconds)
    await playing()
    await tick(11)
    assert.equal(await page.locator('#question button').count(),0)
    await shot('before')
    const start=await bounds()
    const src=await page.evaluate(()=>player.src)
    const hidden=value=>page.evaluate(value=>{
      Object.defineProperty(document,'hidden',{value,configurable:true})
      document.dispatchEvent(new Event('visibilitychange'))
    },value)
    if (colorScheme==='dark') await hidden(true)
    else await tap('#createToggle')
    await tick(12)
    assert.equal(await page.locator('#question button').count(),0)
    const lost=width===390 && colorScheme==='dark'
    const questioned=[]
    if(lost) await page.route('**/taste',r=>{
      const body=r.request().postDataJSON()
      if(body.action==='question') {
        questioned.push(body)
        if (questioned.length===1) return r.abort()
      }
      return r.continue()
    })
    const exposed=lost ? null : page.waitForResponse(r=>r.url().endsWith('/taste') && r.request().postDataJSON().action==='question')
    if (colorScheme==='dark') await hidden(false)
    else await tap('#close')
    await exposed
    await page.waitForSelector('#question button')
    assert.equal(await page.locator('#question span').textContent(),'How’s the intensity?')
    await shot('question')
    // Fit every wording in the exact live question row, restoring the actual
    // buttons and handlers before exercising the answer and retry paths.
    for (const trait of ['pace','bass','voice','groove','variety']) {
      await page.evaluate(async trait=>{
        const {preferenceQuestion}=await import('/learning.js')
        const {text,options}=preferenceQuestion(trait,'afternoon')
        const q=document.querySelector('#question')
        window.original ||= [...q.children].map(n=>n.innerHTML)
        q.firstChild.textContent=text
        options.forEach(([label],i)=>q.children[i+1].textContent=label)
      },trait)
      assert(await page.locator('#question').evaluate(q=>[...q.children].every(node=>node.scrollWidth<=node.clientWidth && node.scrollHeight<=node.clientHeight && node.getBoundingClientRect().right<=innerWidth)))
      await shot('question-'+trait)
      assert.deepEqual(await bounds(),start)
    }
    await page.evaluate(()=>[...document.querySelector('#question').children].forEach((n,i)=>n.innerHTML=window.original[i]))
    assert(await page.evaluate(()=>{
      const bottom=document.querySelector('#play').getBoundingClientRect().bottom
      return [...document.querySelectorAll('#question button')].every(b=>b.getBoundingClientRect().top>=bottom+8)
    }))
    assert.deepEqual(await bounds(),start)
    assert(await page.evaluate(()=>[...document.querySelectorAll('#question button')].every(b=>b.offsetWidth>=44 && b.offsetHeight>=44 && b.getBoundingClientRect().right<=innerWidth)))
    if (colorScheme==='dark') {
      // Force one lost answer, then retry deliberately.
      if (width===320) await page.route('**/taste',r=>r.abort(),{times:1})
      const exposedSlot=await page.evaluate(()=>new Date().getHours())
      await page.locator('#question').getByText('Heavier',{exact:true}).tap()
      if (width===320) await page.locator('#question').getByText('Retry').tap()
      await page.locator('#question').getByText('Undo',{exact:true}).waitFor()
      if(lost) {
        assert.equal(questioned.length,2)
        assert.deepEqual(questioned[0],questioned[1])
      }
      assert.match(await page.textContent('#question span'),/^Saved for (mornings|afternoons|evenings|nights)$/)
      await shot('saved')
      await page.evaluate(()=>{Date.prototype.getHours=()=>22})
      const undo=page.waitForRequest(r=>r.url().endsWith('/taste') && r.postDataJSON().undo)
      await page.locator('#question').getByText('Undo',{exact:true}).tap()
      assert.equal((await undo).postDataJSON().slot,exposedSlot<5||exposedSlot>=22?'night':exposedSlot<12?'morning':exposedSlot<17?'afternoon':'evening')
      await page.getByText('Undone',{exact:true}).waitFor()
      await shot('undo')
      assert.deepEqual(await bounds(),start)
    } else if (width===320) await tap('#question [aria-label]')
    assert(await page.evaluate(old=>player.src===old && !player.paused,src))
    if (width===390 && colorScheme==='light') {
      // Sparse metadata. Answer once, reload, repeat the first track, then
      // hear B and C before A becomes eligible again.
      const clickAnswer=async label=>{
        const saved=page.waitForResponse(r=>r.url().endsWith('/taste') && r.request().postDataJSON().action==='answer')
        await page.locator('#question').getByText(label,{exact:true}).tap()
        return Object.values((await (await saved).json()).relative)[0].direction
      }
      assert.equal(await clickAnswer('Lighter'),'lighter')
      await page.reload()
      await page.waitForSelector('#playSleeve')
      await tap('#playSleeve')
      await playing()
      await tick(16)
      assert.equal(await page.locator('#question button').count(),0)
      for (const id of [ids[1],ids[2],ids[0]]) {
        await tick(.4)
        await tap('#addQueue')
        await tap('#saved-'+id+' .playSong')
        await page.waitForSelector('#sheet',{state:'hidden'})
        await page.waitForSelector('#listen')
        await playing()
        if(id===ids[0]){
          await tick(16)
          assert.equal(await page.locator('#question button').count(),0)
          continue
        }
        const cadence=page.waitForResponse(r=>r.url().endsWith('/taste') &&
          ['between','question'].includes(r.request().postDataJSON().action))
        await tick(16)
        await cadence
        assert(await page.isVisible('#question button'))
      }

    }
    await tap('#gear')
    await shot('settings')
    await tap('#tasteTab')
    await shot('preferences')
    await page.locator('#profile > .row').first().getByText('Light',{exact:true}).tap()
    await page.waitForSelector('#profile details summary')
    await page.locator('#profile summary').first().tap()
    await shot('edit')
    await page.locator('#profile details[open] button').last().tap()
    await page.waitForSelector('#profile details[open]',{state:'hidden'})
    await tap('#questions')
    await page.waitForSelector('#questions:enabled:not(:checked)')
    await tap('#learn')
    await page.waitForSelector('#learn:enabled:not(:checked)')
    await tap('#forget')
    await tap('#back')
    await page.waitForSelector('#settings')
    await tap('#tasteTab')
    assert(await page.isHidden('#confirmForget'))
    assert.equal(await page.textContent('#tasteStatus'),'')
    await tap('#forget')
    await tap('#clearTaste')
    await page.waitForSelector('#confirmForget',{state:'hidden'})
    await tap('#return')
    await page.waitForSelector('#listen')
    await tap('#skip')
    await playing()
    await tick(16)
    await shot('next')
    assert.equal(await page.locator('#question button').count(),0)
    await tap('#createToggle')
    const targets=()=>page.evaluate(()=>[...document.querySelectorAll('#starters button,#options button,#add')].map(b=>{
      const {x,y,width,height}=b.getBoundingClientRect()
      return [x,y,width,height]
    }))
    await shot('blank')
    const blank=await targets()
    assert(blank.length===14 && blank.every(([x,y,w,h])=>x>=0 && y>=0 && w>=44 && h>=44 && y+h<=page.viewportSize().height),JSON.stringify(blank))
    const stable=async()=>assert.deepEqual(await targets(),blank)
    await tap('#starters button:first-child')
    await stable()
    await shot('selected')
    if (await page.getAttribute('#options [value=heavy]','aria-pressed')!=='true') await tap('#options [value=heavy]')
    await tap('#starters button:nth-child(2)')
    assert.equal(await page.getAttribute('#options [value=heavy]','aria-pressed'),'true')
    await tap('#resetChoices')
    assert.equal(await page.locator('#options [aria-pressed=true]').count(),0)
    await stable()
    await shot('reset')
    await tap('#undoSound')
    await stable()
    await page.setInputFiles('#photoInput',{name:'test.jpg',mimeType:'image/jpeg',buffer:jpeg.encode({width:16,height:16,data:Buffer.alloc(1024,125)}).data})
    await page.waitForSelector('#preview')
    await shot('photo')
    await tap('#removePhoto')
    await page.goBack()
    await page.waitForSelector('#listen')
    await tap('#createToggle')
    for(const value of ['bouncy','instrumental','heavy']) {
      const sel='#options [value='+value+']'
      if (await page.getAttribute(sel,'aria-pressed')!=='true') await tap(sel)
    }
    await stable()
    await shot('adjusted')
    assert.equal(music.length,0)
    assert.equal(await page.inputValue('#description'),'')
    await tap('#add')
    await page.waitForFunction(()=>!document.querySelector('#add').disabled)
    await shot('queued')
    assert.equal(music.length,1)
    assert.match(music[0].prompt,/springy syncopation/)
    assert.match(music[0].prompt,/no vocals or lyrics/)
    assert.equal(music[0].music_length_ms,127000)
    assert.equal(events.filter(e=>e==='answer').length,colorScheme==='dark'?(width===320?3:2):width===390?1:0)
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,'passed')
  } finally {
    await page.close()
    server.close()
    await rm(dir,{force:true,recursive:true})
  }
}
try {
  for (const width of [390,320]) await Promise.all(['light','dark'].map(theme=>run(width,theme)))
} finally {await browser.close()}
