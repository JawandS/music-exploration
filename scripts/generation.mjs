import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {recording} from './recording.mjs'
import {snapshot} from '../generation.js'
const before=process.argv[2]==='--before'
const root=resolve(before?process.argv[3]:'.')
const {station}=await import(join(root,'server.js'))
const {library}=await import(join(root,'library.js'))
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),before?'generation-before-':'generation-after-'))
console.log(frames)
const dir=await mkdtemp(join(tmpdir(),'generation-fixture-'))
const id=randomUUID(),legacy=randomUUID(),password=randomUUID()
const store=library(dir)
const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture'},async url=>{
  assert(url.endsWith('/subscription'))
  return Response.json({character_limit:1000,character_count:0})
})
const data={path:'enhanced',choices:{voice:'rap',bass:'heavy',pace:'fast',energy:'steady'},
  decision:{sources:{voice:'text',bass:'manual',pace:'preset',energy:'idea'},changes:{voice:{source:'preset',from:'instrumental',resolution:'text'}}},
  version:'0.6.1',mode:'dynamic',seconds:150,photo:false,instrumental:false}
const part={duration_ms:75000,positive_styles:['Processed rap over piano','Pulsing bass with a long sustained tail'],negative_styles:['exposed clean vocals'],context_adherence:'high',text:'Private section '.repeat(32)}
const body={model_id:'music_v2_5',seed:12345,with_timestamps:true,composition_plan:{chunks:[part,part]}}
const bytes=recording()
for(const key of [id,legacy]){
  store.reserve(key,bytes.length)
  await store.record({id:key,title:key===id?'Late Train at the Pier':'Other song',public:true,rating:key===id?'like':null,
    prompt:'Melodic rap over piano',refinedPrompt:'Processed rap over piano. '+('Long sample text. '.repeat(24)),
    seconds:150,createdAt:new Date().toISOString(),cost:40},bytes)
}
snapshot(dir,id,data,'https://example.invalid/?output_format=mp3_48000_192',JSON.stringify(body))
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch()
async function run(width,colorScheme) {
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(5000)
  const errors=[],tap=s=>page.tap(s)
  const shot=async s=>{
    assert(await page.locator('#sheetBody').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await page.screenshot({path:join(frames,[width,colorScheme,s].join('-')+'.png')})
  }
  let reads=0
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url().endsWith('/generation')) reads++})
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
      if(!window.retry) throw Error()
      window.copied=text
    }}})
    const A=window.Audio
    window.Audio=class extends A {constructor(...args){super(...args);if(!args.length) window.player=this}}
  })
  await page.goto(base)
  await page.fill('#password',password)
  await tap('#login button')
  await tap('#playSleeve')
  await page.waitForFunction(()=>player.currentTime>.1)
  await tap('#songInfo')
  await shot('info')
  assert.equal(reads,0)
  if(!before) {
    await page.focus('.generation > summary')
    await page.keyboard.press('Enter')
    await page.waitForSelector('.generation dd')
    assert.equal(await page.locator('.generation dd').first().innerText(),'Rap · Description')
    await shot('choices')
    await tap('summary:text("Music request")')
    await tap('.generation button')
    await page.waitForSelector('text=Copy failed.')
    await shot('copy')
    await page.evaluate(()=>window.retry=true)
    await tap('.generation button')
    assert.deepEqual(JSON.parse(await page.evaluate(()=>window.copied)).body,body)
    await tap('summary:text("Section 1")')
    await page.locator('summary:text("Section 1")').evaluate(el=>el.scrollIntoView())
    await shot('section')
    assert.equal(await page.evaluate(()=>player.paused),false)
  }
  await page.keyboard.press('Escape')
  await page.waitForSelector('#songBody:empty',{state:'attached'})
  await tap('#addQueue')
  await tap('#saved-'+id+' .trackInfo')
  await shot('saved')
  if(!before){
    await tap('.generation > summary')
    await page.waitForSelector('.generation dd')
    assert.equal(reads,2)
    await shot('reopened')
    await tap('#close')
    await tap('#saved-'+legacy+' .trackInfo')
    await tap('.generation > summary')
    await page.waitForSelector('text=Older recording.')
    assert.doesNotMatch(await page.innerText('#songBody'),/Private section|New idea/)
    await shot('legacy')
  }
  assert.deepEqual(errors,[])
  await page.close()
}
try {
  for (const width of [390,320]) for(const theme of ['light','dark']) await run(width,theme)
} finally {await browser.close();server.close();await rm(dir,{recursive:true,force:true})}
