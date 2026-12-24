// Local saved recordings only. Pass --before /path/to/previous/tree for comparison.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {recording} from './recording.mjs'
const before=process.argv[2]==='--before'
const root=resolve(before ? process.argv[3] : '.')
const {station}=await import(join(root,'server.js'))
const {library}=await import(join(root,'library.js'))
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),before?'browse-before-':'browse-after-'))
console.log(frames)
const browser=await chromium.launch()
const names=['A Window Over the Harbor at the End of Winter','Paper Sky','Amber Glow','Northbound',
  'On My Way','Circles','Every Last Light','Another Blue Morning','Day Trip','River Run','Tall Pines','Still Here']
const ids=names.map((_,i)=>'721ddc98-f365-4394-a832-d4e8e946cc'+String(i).padStart(2,'0'))
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'browse-'))
  const password=randomUUID()
  const store=library(dir)
  for (const [i,id] of ids.entries()) {
    store.reserve(id,400000)
    await store.record({id,title:names[i],prompt:i===0?'Warm dreamy jazz. '+'Muted brass and distant keys answering a late guitar phrase. '.repeat(6):i%2?'Bright rock':'Dreamy jazz',
      refinedPrompt:'Soft piano, spacious muted brass and a relaxed pulse. '.repeat(8),
      createdAt:!before && i===1 ? undefined : !before && i===2 ? 'bad' : !before && i===3 ? '2026-02-30T00:00:00Z'
        :new Date(Date.parse('2026-01-01T01:07:45Z')-i*60000).toISOString(),
      seconds:20,public:false,cost:30,cover:false,rating:i===0?'like':i===2?'dislike':null},recording())
  }
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
    async url=>{assert(url.endsWith('/subscription'));return Response.json({character_limit:5000,character_count:0})})
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},deviceScaleFactor:1,
    isMobile:width<768,hasTouch:true,colorScheme,timezoneId:'America/Los_Angeles',locale:'en-US'})
  const errors=[]
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if (/^\/(song|suggest|refine|match)$/.test(new URL(r.url()).pathname)) errors.push(r.url())})
  const tap=s=>page.tap(s)
  const shot=name=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+name+'.png')})
  const row=i=>'#saved-'+ids[i]
  const song=i=>row(i)+' .trackInfo'
  let arrival=false
  await page.route('**/library',async route=>{
    const response=await route.fetch()
    const data=await response.json()
    const songs=data.songs.filter(s=>arrival || s.id!==ids[11])
    await route.fulfill({response,json:{...data,songs}})
  })
  try {
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await page.waitForSelector('#playSleeve')
    await tap('#gear')
    await shot('settings')
    await tap('#back')
    await tap('#addQueue')
    await page.waitForSelector('#pickList li')
    await shot('browse')
    if (before) {
      await tap('#close')
      await tap('#gear')
      await tap('#libraryTab')
      await shot('separate')
    }
    await tap('#filters')
    await tap('#favorites')
    await page.selectOption('#genre','jazz')
    await page.selectOption('#mood','dreamy')
    await shot('filters')
    await tap('#done')
    const search=before?'#search':'#pickSearch'
    await page.fill(search,'harbor')
    await page.waitForSelector(row(0))
    await shot('filtered')
    await tap(song(0))
    await tap('#songBody details:last-child summary')
    await shot('details')
    if (!before) {
      assert.match(await page.textContent('#created'),/Dec 31, 2025.*5:07 PM/)
      assert.equal(await page.locator('dialog[open]').count(),1)
    }
    await page.goBack()
    await page.waitForSelector(row(0))
    assert.equal(await page.inputValue(search),'harbor')
    await tap(row(0)+' .playSong')
    if (before) await tap('#return')
    await page.waitForSelector('#play[aria-label=Pause]')
    await tap('#play')
    await tap('#songInfo')
    await shot('info')
    if (!before) {
      assert.match(await page.textContent('#created'),/Dec 31, 2025.*5:07 PM/)
      assert.equal(await page.locator('#songBody').getByText(/2025/).count(),1)
      assert(await page.locator('#sheetBody').evaluate(el=>el.scrollWidth<=el.clientWidth))
      await tap('#close')
      await tap('#addQueue')
      await tap('#recent')
      await page.fill('#pickSearch','zzzz')
      await shot('empty')
      await tap('#resetFilters')
      assert.equal(await page.locator('#pickList li:visible').count(),11)
      for (const i of [1,2,3]) {
        await tap(song(i))
        await tap('#songBody details:last-child summary')
        assert.equal(await page.locator('#created').count(),0)
        await page.keyboard.press('Escape')
        await page.waitForSelector('#picker')
        await page.waitForFunction(s=>document.activeElement===document.querySelector(s),song(i))
      }
      await page.locator(song(8)).focus()
      const position=()=>page.locator('#sheetBody').evaluate(el=>el.scrollTop)
      const scroll=await position()
      await page.keyboard.press('Enter')
      await page.waitForSelector('#songBody #ratings')
      await page.goBack()
      await page.waitForSelector('#picker')
      assert.equal(await position(),scroll)
      assert.equal(await page.getAttribute('#recent','aria-pressed'),'true')
      arrival=true
      await tap('#refresh')
      await page.waitForSelector(row(11))
      assert.equal(await page.locator('#pickList li:visible').count(),12)
      assert.equal(await page.getAttribute('#play','aria-label'),'Play')
      await tap('#close')
      assert.equal(await page.locator('#libraryTab,#library').count(),0)
    }
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,'passed')
  } catch(error) {await shot('error');console.error(errors);throw error}
  finally {await page.close();server.close();await rm(dir,{force:true,recursive:true})}
}
try {
  for (const width of [390,320,1280]) await Promise.all(['light','dark'].map(theme=>run(width,theme)))
} finally {await browser.close()}
