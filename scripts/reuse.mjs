import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {recording,mp3} from './recording.mjs'
import {createRecipe} from '../recipe.js'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const before=process.argv[2]==='--before'
const noAI=process.argv.includes('--without-ai')
const root=resolve(before?process.argv[3]:'.')
const {station}=await import(join(root,'server.js'))
const {library}=await import(join(root,'library.js'))
const frames=await mkdtemp(join(tmpdir(),'reuse-'))
console.log(frames)
const password=randomUUID(),dir=await mkdtemp(join(tmpdir(),'station-'))
const store=library(dir),id=randomUUID()
const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:noAI?'':'fixture'},async url=>{
  if (url.endsWith('/subscription')) return Response.json({character_limit:1000,character_count:0})
  if (url.endsWith('/responses')) return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({index:0,value:'Softer drums.'})}]}]})
  assert(url.includes('/music/detailed/stream'))
  return new Response(mp3(20),{headers:{'content-type':'audio/mpeg','character-cost':'42'}})
})
store.reserve(id,200000)
if (!before) store.freeze(id,createRecipe({seconds:20,chunks:Array.from({length:1},()=>({text:'',duration_ms:20000,positive_styles:['Dry drums. Airy strings.'],negative_styles:[],context_adherence:'high'}))}))
await store.record({id,title:'Last Ferry to the West Pier',public:true,reusable:!before,
  prompt:'Dry drums. Airy strings.',seconds:20,createdAt:new Date().toISOString(),cost:40},recording())
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const base='http://127.0.0.1:'+server.address().port
const b=await chromium.launch()
async function run(width,colorScheme) {
  const page=await b.newPage({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,isMobile:width<768,hasTouch:true,colorScheme})
  page.setDefaultTimeout(15000)
  const errors=[],posts=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url()===base+'/song') posts.push(r.postDataJSON())})
  const tap=s=>page.tap(s)
  const shot=s=>page.screenshot({path:join(frames,[width,colorScheme,s].join('-')+'.png')})
  await page.goto(base)
  await page.fill('#password',password)
  await tap('#login button')
  if (noAI) {
    await tap('#createToggle')
    assert(await page.isVisible('#noAI'))
    assert(await page.isDisabled('#add'))
    await shot('unavailable')
    await tap('#close')
  }
  if(!before && colorScheme==='dark') {
    await tap('#playSleeve')
  }
  if(before){await tap('#gear');await tap('#libraryTab')}
  else await tap('#addQueue')
  await tap('#saved-'+id+' .trackInfo')
  await shot('details')
  if(!before){
    await tap('#reuse summary')
    await shot('same')
    const tweak=noAI?'':'Softer drums'
    assert.equal(await page.isDisabled('#tweak'),noAI)
    if (tweak) await page.fill('#tweak',tweak)
    await tap('#fresh')
    await shot('adjust')
    await page.goBack()
    await tap('#saved-'+id+' .trackInfo')
    await tap('#reuse summary')
    assert.equal(await page.inputValue('#tweak'),tweak)
    assert(await page.isChecked('#fresh'))
    assert.equal(posts.length,0)
    await page.locator('#repeat').evaluate(el=>{el.click();el.click()})
    await page.waitForSelector('#sheet',{state:'hidden'})
    await page.waitForFunction(()=>document.querySelector('#title').textContent.includes('Take ') || document.querySelector('ol').textContent.includes('Take '))
    assert.equal(posts.length,1)
    assert.deepEqual(posts[0].reuse,{id,tweak,fresh:true})
    assert(store.get(posts[0].requestId)?.reusable)
    const title=store.get(posts[0].requestId).title
    assert.match(title,/^Last Ferry to the West Pier · Take [2-7]$/)
    await page.waitForFunction(name=>document.querySelector('#title').textContent===name || document.querySelector('ol').textContent.includes(name),title)
    await shot('player')
    if (colorScheme==='dark') {
      const row=page.locator('ol li').filter({hasText:title})
      await row.scrollIntoViewIfNeeded()
      assert(await row.locator('div > span').first().evaluate(el=>el.scrollWidth<=el.clientWidth))
      await shot('queue')
    }
  }
  assert.deepEqual(errors,[])
  await page.close()
}
try {
  for(const width of [390,320,1280]) for(const theme of ['light','dark']) await run(width,theme)
} finally {await b.close();server.close();await rm(dir,{recursive:true,force:true})}
