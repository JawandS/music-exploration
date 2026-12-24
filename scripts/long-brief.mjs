import {isReview,reviewAnswer} from './plan-fixture.mjs'
// Long briefs in an isolated loopback station. Never contacts a provider.
import {prompt,sections} from './producer-fixture.mjs'
import {mp3} from './recording.mjs'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
const before=process.argv[2]==='--before'
const root=resolve(before?process.argv[3]:'.')
const {station}=await import(join(root,'server.js'))
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),before?'brief-before-':'brief-after-'))
console.log(frames)
const browser=await chromium.launch()
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'brief-test-'))
  const password=randomUUID(),posts=[],errors=[]
  const inputs=[],music=[]
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},async (url,opts)=>{
    if (isReview(url,opts)) return reviewAnswer()
    if (url.endsWith('/subscription')) return Response.json({character_limit:5000,character_count:0})
    if (url.endsWith('/generations')) return new Response(null,{status:503})
    const body=JSON.parse(opts.body)
    if (url.endsWith('/responses')) {
      inputs.push(JSON.parse(body.input))
      const text=JSON.stringify({brief:'Intimate piano and rainfall frame a shifting rhythmic arrangement.',
        positive:['Close stereo image'],negative:[],sections,seconds:108,title:'Rain on the Platform',
        alternateTitle:'The Long Way In',lyricMode:'original',references:[],hasNamedReferences:false})
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
    }
    assert(url.includes('/music/detailed/stream'))
    music.push(body)
    return new Response(mp3(108),{headers:{'content-type':'audio/mpeg','character-cost':'42'}})
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(6000)
  page.on('pageerror',e=>errors.push(e.message))
  const tap=s=>page.tap(s)
  const shot=async label=>{
    assert(await page.locator('#sheetBody').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await page.screenshot({path:join(frames,[width,colorScheme,label].join('-')+'.png')})
  }
  const last=prompt.split('\n').at(-1)
  const brief='Preserve the shape of the arrangement.\n'.repeat(220).slice(0,8000-prompt.length-1)+'\n'+prompt
  const paste=async text=>{
    await page.evaluate(value=>navigator.clipboard.writeText(value),text)
    await page.focus('#description')
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+v')
  }
  try {
    await page.route('**/song',r=>{
      posts.push(r.request().postDataJSON())
      if (posts.length>1) return r.continue()
      return r.fulfill({status:422,json:{failed:true,refineFailed:true,error:'Could not enhance this song. No music submitted.'}})
    })
    const origin='http://127.0.0.1:'+server.address().port
    await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin})
    await page.goto(origin)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#createToggle')
    await paste(brief)
    const value=()=>page.inputValue('#description')
    await shot('paste')
    if (before) {
      assert.equal((await value()).length,500)
      await tap('#add')
      await page.waitForSelector('#restoreRequest')
      assert.equal(posts[0].prompt.length,500)
      assert(!posts[0].prompt.includes(last))
      return
    }
    assert.equal(await value(),brief)
    assert(await page.isEnabled('#add'))
    await paste(brief+'XY')
    assert.equal(await value(),brief+'XY')
    await page.waitForSelector('#descriptionError')
    assert.match(await page.textContent('#descriptionError'),/2 characters/)
    assert.equal(await page.getAttribute('#description','aria-invalid'),'true')
    await shot('overflow')
    for (const selector of ['#add','#suggest','#dictateDescription']) {
      assert(await page.isDisabled(selector))
      await page.locator(selector).evaluate(node=>node.click())
    }
    await tap('#close')
    await tap('#createToggle')
    assert.equal(await value(),brief+'XY')
    assert.equal(posts.length+inputs.length+music.length,0)
    await page.focus('#description')
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Backspace')
    assert.match(await page.textContent('#descriptionError'),/1 character /)
    await page.keyboard.press('Backspace')
    assert.equal(await value(),brief)
    assert(await page.isHidden('#descriptionError'))
    assert(await page.isEnabled('#add'))
    const submit=()=>page.locator('#add').evaluate(node=>{node.click();node.click()})
    await submit()
    await page.waitForSelector('#restoreRequest')
    assert.equal(posts.length,1)
    assert.equal(posts[0].prompt,brief)
    await shot('failed')
    await tap('#restoreRequest')
    assert.equal(await value(),brief)
    await shot('retry')
    await submit()
    await page.waitForSelector('#title:text("Rain on the Platform")')
    assert.equal(posts.length,2)
    assert.notEqual(posts[0].requestId,posts[1].requestId)
    assert.equal(posts[1].prompt,brief)
    assert.equal(inputs.length,1)
    assert.equal(inputs[0].prompt,brief)
    assert.equal(music.length,1)
    const chunks=music[0].composition_plan.chunks
    assert.equal(chunks.length,7)
    assert.equal(chunks.reduce((n,c)=>n+c.duration_ms,0),108000)
    assert.match(chunks.at(-1).positive_styles.join(' '),/cutoff.*56.*tail/i)
    await tap('#songInfo')
    const original=page.locator('#songBody p').filter({hasText:'Original prompt'}).first()
    assert.equal(await original.evaluate(el=>el.lastChild.textContent),brief)
    await shot('info')
    await original.evaluate(el=>el.scrollIntoView({block:'end'}))
    await shot('tail')
    await tap('#close')
    await tap('#addQueue')
    const id=posts[1].requestId
    await tap('#saved-'+id+' .trackInfo')
    await page.waitForSelector('#reuse summary')
    await tap('summary:text-is("Details")')
    assert.equal(await original.evaluate(el=>el.lastChild.textContent),brief)
    const guest=await browser.newPage()
    try {
      const response=await guest.request.get(origin+'/songs/'+id+'/generation')
      assert.equal(response.status(),404)
      const shared=await guest.request.get(origin+'/s/'+id)
      assert(shared.ok())
      assert(!(await shared.text()).includes(last))
    } finally {await guest.close()}
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,'passed')
  } finally {
    await page.close()
    server.close()
    await rm(dir,{recursive:true,force:true})
  }
}
try {
  for (const width of [390,320]) for (const theme of ['light','dark']) await run(width,theme)
} finally {await browser.close()}
