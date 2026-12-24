import {isReview,reviewAnswer} from './plan-fixture.mjs'
import {fixtureBrief,structuredFixture} from './plan-fixture.mjs'
import {withDirection} from '../public/choices.js'
import { recording,mp3 } from './recording.mjs'
// Run with Node 24, playwright-core and its Chromium installed. PLAYWRIGHT_MODULE
// may point to a separate Playwright installation. Only loopback is used.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { station } from '../server.js'
import { library } from '../library.js'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const tracks = [
  {prompt:'Brass and brushed drums on a night train', title:'Ticket for Tomorrow', brief:'Muted brass horns over brushed drums and a rolling snare groove.'},
  {prompt:'A bright river of plucked strings', title:'Cross the Water', brief:'A light mandolin pulse with plucked strings and arpeggiated harp.'}
]
const suggestions = [...tracks.map(t=>t.prompt),'Bells and rain','Low piano','High guitar']
const gates = tracks.map(()=>Promise.withResolvers())
const delayed = Promise.withResolvers()
const clearing = Promise.withResolvers()
const submitted = [], refined = [], composed = []
let suggestion = 0


async function provider(url,options) {
    if (isReview(url,options)) return reviewAnswer()
  if (url.endsWith('/subscription')) return Response.json({character_count:0,character_limit:100000})
  if (url.endsWith('/generations')) return new Response(null,{status:503})
  const body = fixtureBrief(JSON.parse(options.body))
  if (url.endsWith('/responses')) {
    let text
    if (body.text.format.name==='music_brief') {
      const {prompt} = JSON.parse(body.input)
      refined.push(prompt)
      const track = tracks.find(t=>t.prompt===prompt)
      text = JSON.stringify(structuredFixture({brief:track.brief,title:track.title,alternateTitle:'Backup',seconds:180,
        hasNamedReferences:false,references:[],lyrics:'',lyricMode:'none'}))
    } else {
      const i = suggestion++
      if (i===3) await delayed.promise
      if (i===4) await clearing.promise
      text = JSON.stringify({prompt:suggestions[i],choices:{groove:'bouncy',bass:'heavy',pace:'slow',energy:'intense',voice:'instrumental'}})
    }
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
  }
  assert.match(url,/\/music\/detailed\/stream\?/)
  const gate = gates[composed.length]
  composed.push(body.prompt)
  await gate.promise
  return new Response(url.includes("/stream") ? mp3(180) : recording(),{headers:{'content-type':'audio/wav','character-cost':'1'}})
}

const dir = await mkdtemp(join(tmpdir(),'sparkle-'))
const password = randomUUID()
const server = station({RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock',RADIO_DATA_DIR:dir},provider)
let browser
try {
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin = 'http://127.0.0.1:'+server.address().port
  browser = await chromium.launch()
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  let dropped = false, interrupt = false
  await page.route('**/*',route=>{
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin!==origin) return route.abort()
    if (url.pathname==='/song') submitted.push(request.postDataJSON())
    if (interrupt && !dropped && submitted[1] && url.pathname==='/jobs/'+submitted[1].requestId) {
      dropped = true
      return route.abort('connectionreset')
    }
    return route.continue()
  })
  const tap = selector=>page.tap(selector)
  const waitDraft = idea=>page.waitForFunction(value=>document.querySelector('#description').value===value,idea)
  const row = text=>page.locator('ol li').filter({hasText:text})
  const playing = async index=>{
    const id = submitted[index].requestId
    await page.waitForFunction(title=>document.querySelector('#title').textContent===title &&
      document.querySelector('#play').getAttribute('aria-label')==='Pause',tracks[index].title)
    assert.equal(library(dir).get(id).title,tracks[index].title)
    assert.equal(library(dir).get(id).prompt,tracks[index].prompt)
    assert.ok(audio.includes('/songs/'+id+'/audio'))
  }
  const audio = []
  page.on('request',r=>{if(r.resourceType()==='media') audio.push(new URL(r.url()).pathname)})
  await page.goto(origin)
  await page.fill('#password',password)
  await tap('#login button')
  await page.waitForSelector('#listen')
  await tap('#autoQueue')
  await tap('#createToggle')
  await tap('#suggest')
  await waitDraft(tracks[0].prompt)
  await tap('#add')
  await row(tracks[0].prompt).waitFor()
  await row(tracks[0].title).waitFor()
  await tap('#createToggle')
  await tap('#suggest')
  await waitDraft(tracks[1].prompt)
  assert.ok(await page.isEnabled('#add'))
  assert.equal(submitted.length,1)
  gates[0].resolve()
  await page.waitForFunction(()=>!document.querySelector('#add').disabled)
  await playing(0)
  await page.waitForSelector('#add:enabled')
  // Follow the new row across status recovery and library refresh.
  await page.evaluate(()=>{
    const list = document.querySelector('ol')
    let second
    window.queueTrace = []
    new MutationObserver(()=>{
      second ||= list.children[0]
      if (!second?.isConnected) return
      const title = second.querySelector(':scope > div > span').textContent
      const labels = [...second.querySelectorAll('button')].map(el=>el.getAttribute('aria-label'))
      if (title!==window.queueTrace.at(-1)?.title) window.queueTrace.push({title,labels})
    }).observe(list,{subtree:true,childList:true,attributes:true})
  })
  await tap('#add')
  await row(tracks[1].prompt).waitFor()
  await row(tracks[1].prompt).locator('.handle').press('ArrowUp')
  assert.equal(await page.locator('ol li > div > span').first().textContent(),tracks[1].prompt)
  await row(tracks[1].prompt).locator('.handle').press('ArrowDown')
  await row(tracks[1].title).waitFor()
  await playing(0)
  // An online event uses the normal session check and saved-song refresh path.
  interrupt=true
  const refresh = page.waitForResponse(origin+'/library')
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await refresh
  await page.waitForFunction(()=>document.querySelector('ol li small')?.textContent.includes('Reconnecting'))
  await row(tracks[1].title).waitFor()
  gates[1].resolve()
  await page.waitForFunction(()=>/^\d+:\d+$/.test(document.querySelector('ol li small')?.textContent))
  assert.ok(dropped)
  await playing(0)
  const trace = await page.evaluate(()=>window.queueTrace)
  assert.deepEqual(trace.map(r=>r.title),[tracks[1].prompt,tracks[1].title])
  for (const {title,labels} of trace) assert.ok(labels.length && labels.every(label=>label.includes(title)))
  await tap('#skip')
  await playing(1)
  assert.deepEqual(submitted.map(t=>t.prompt),tracks.map(t=>t.prompt))
  assert.notEqual(submitted[0].requestId,submitted[1].requestId)
  assert.deepEqual(refined,tracks.map(t=>t.prompt))
  assert.deepEqual(composed,tracks.map((t,i)=>withDirection(submitted[i].choices,t.brief)))
  console.log('Two Sparkle requests retained their own draft, title, labels, saved record and audio through refresh and reconnect.')

  await tap('#createToggle')
  await tap('#suggest')
  await waitDraft(suggestions[2])
  await tap('#suggest')
  await page.waitForSelector('#suggest[aria-busy=true]')
  assert.ok(await page.isDisabled('#add'))
  // Tap the actual location, including when the button is disabled.
  await page.locator('#add').scrollIntoViewIfNeeded()
  const {x,y,width,height} = await page.locator('#add').boundingBox()
  await page.touchscreen.tap(x+width/2,y+height/2)
  delayed.resolve()
  await page.waitForSelector('#suggest:enabled')
  assert.equal(submitted.length,2,'Generate submitted the earlier idea while Sparkle was pending')
  await waitDraft(suggestions[3])
  await tap('#undoIdea')
  await waitDraft(suggestions[2])
  await page.fill('#description','')
  await tap('#suggest')
  await page.waitForSelector('#suggest[aria-busy=true]')
  await page.fill('#description','Temporary draft')
  await page.fill('#description','')
  clearing.resolve()
  await page.waitForSelector('#suggest:enabled')
  assert.equal(await page.inputValue('#description'),'','A late suggestion restored a cleared draft')
  await tap('#close')
  await tap('#addQueue')
  await page.waitForSelector('#pickList li')
  assert.equal(await page.locator('#pickList li').count(),2)
  assert.deepEqual(errors,[])
  console.log('Pending Sparkle cannot submit the earlier idea or refill a cleared draft.')
} finally {
  for (const gate of [...gates,delayed,clearing]) gate.resolve()
  await browser?.close()
  server.closeAllConnections()
  await new Promise(resolve=>server.close(resolve))
  await rm(dir,{recursive:true,force:true})
}
