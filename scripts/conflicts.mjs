import {isReview,reviewAnswer} from './plan-fixture.mjs'
import {structuredFixture} from './plan-fixture.mjs'
// Create song conflict recovery on phones. Synthetic replies only.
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
const frames=await mkdtemp(join(tmpdir(),before?'conflicts-before-':'conflicts-after-'))
console.log(frames)
const browser=await chromium.launch()
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'conflicts-test-'))
  const password=randomUUID(),posts=[],errors=[]
  const music=[],suggestions=[],refinements=[],ideas=[]
  const gate=Promise.withResolvers()
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},async (url,opts)=>{
    if (isReview(url,opts)) return reviewAnswer()
    if (url.endsWith('/subscription')) return Response.json({character_limit:5000,character_count:0})
    if (url.endsWith('/generations')) return new Response(null,{status:503})
    const body=JSON.parse(opts.body)
    if (url.includes('/music/detailed/stream')) {
      music.push(body.composition_plan)
      return new Response(mp3(180),{headers:{'content-type':'audio/mpeg','character-cost':'50'}})
    }
    assert(url.endsWith('/responses'))
    const input=JSON.parse(body.input)
    let reply
    if (body.text.format.name==='song_idea') {
      ideas.push(input)
      if (ideas.length===1) await gate.promise
      const choices={groove:'driving',bass:'light',pace:'fast',energy:'steady',voice:'instrumental'}
      for (const key of Object.keys(choices)) if (input.choices?.[key]) choices[key]=input.choices[key]
      const prefix=choices.pace==='slow'?'Slow tempo. ':choices.voice==='instrumental'?'Instrumental. ':''
      reply={prompt:prefix+'Piano and strings.',choices}
    } else {
      refinements.push(input)
      const singing=posts.at(-1).choices.voice==='sung'
      reply={brief:singing?'Sung phrases over piano with a wide stereo image.':'Processed rap flow with low strings and piano.',
        title:'City Windows',alternateTitle:'Morning Fog',lyrics:'Fixture line one\nFixture line two',lyricMode:'original',
        seconds:180,hasNamedReferences:false,references:[]}
    }
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(structuredFixture(reply))}]}]})
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>errors.push(e.message))
  const tap=s=>page.tap(s)
  const shot=s=>page.screenshot({path:join(frames,[width,colorScheme,s].join('-')+'.png')})
  const fill=text=>page.fill('#description',text)
  const press=value=>tap('#buildBody button[value="'+value+'"]')
  try {
    page.on('request',r=>{if(r.url().endsWith('/suggest')) suggestions.push(r.postDataJSON())})
    await page.route('**/song',r=>{
      posts.push(r.request().postDataJSON())
      if (posts.length>1) return r.continue()
      return r.fulfill({status:422,json:{failed:true,error:'Could not enhance this song. No music submitted.',refineFailed:true}})
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#createToggle')
    await fill('Melodic rap over piano')
    await press('instrumental')
    await shot('manual')
    await tap('#add')
    if (before) {
      await page.waitForSelector('#restoreRequest')
      assert.equal(posts[0].choices.voice,'instrumental')
      await tap('#restoreRequest')
      await tap('#resetChoices')
      await fill('No vocals')
      await press('sung')
      await shot('reverse')
      return
    }
    const choose=name=>page.getByRole('button',{name,exact:true}).tap()
    const selected=value=>page.getAttribute('#buildBody button[value="'+value+'"]','aria-pressed')
    const decision=page.locator('.decision button')
    const suggest=async()=>{
      await tap('#suggest')
      await page.waitForSelector('#undoIdea')
    }
    const visible=async()=>{
      const boxes=await decision.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()))
      assert.equal(boxes.length,2)
      for (const b of boxes) assert(b.x>=0 && b.right<=width && b.height>=44 && b.width>=44 && b.bottom<=page.viewportSize().height)
      assert(!await page.evaluate(()=>document.querySelector('#sheetBody').scrollWidth>document.querySelector('#sheetBody').clientWidth))
    }
    await visible()
    assert(await decision.first().evaluate(el=>el===document.activeElement))
    await tap('#suggest')
    await choose('Use rap')
    assert.equal(await selected('rap'),'true')
    assert.equal(await page.textContent('#add'),'Generate')
    assert.equal(posts.length+ideas.length+suggestions.length+refinements.length+music.length,0)
    await shot('resolved')
    await tap('#add')
    await page.waitForSelector('#restoreRequest')
    assert.equal(posts[0].sources.voice,'text')
    assert.deepEqual(posts[0].changes.voice,{from:'instrumental',source:'manual',resolution:'text'})
    await tap('#restoreRequest')
    assert.equal(await selected('rap'),'true')
    assert.equal(await decision.count(),0)
    await tap('#resetChoices')
    await fill('')
    await press('sung')
    await fill('No vocals over piano')
    await tap('#add')
    await visible()
    await shot('reverse')
    await choose('Keep sung')
    await fill('No vocals over piano and strings')
    assert.equal(await decision.count(),2)
    await choose('Keep sung')
    await tap('#resetChoices')
    await tap('#undoSound')
    assert.equal(await selected('sung'),'true')
    assert.equal(await decision.count(),0)
    assert.equal(posts.length+ideas.length+suggestions.length+refinements.length+music.length,1)
    await tap('#suggest')
    await page.waitForSelector('#suggest[aria-busy]')
    await fill('A changing idea')
    gate.resolve()
    await page.waitForSelector('#suggest:enabled')
    assert.equal(await page.inputValue('#description'),'A changing idea')
    assert(!/no vocals/i.test(ideas[0].prompt))
    assert.deepEqual(suggestions[0].overrides,['voice'])
    assert.equal(suggestions[0].sources.voice,'manual')
    await tap('#resetChoices')
    await fill('Melodic rap')
    await choose('Rubber bass')
    assert.equal(await selected('rap'),'true')
    assert.equal(await selected('heavy'),'true')
    assert.equal(await decision.count(),0)
    for (const text of ['Wordless vocals','Lyrics:\nFixture words','Rapped verse with a sung hook']) {
      await fill(text)
      assert.equal(await page.locator('button[name=voice][aria-pressed=true]').count(),0)
      assert.equal(await decision.count(),0)
    }
    await fill('A rap beat with an instrumental break')
    assert.equal(await selected('instrumental'),'true')
    await fill('Melodic rap')
    await suggest()
    assert.equal(suggestions[1].sources.groove,'preset')
    assert.equal(suggestions[1].sources.voice,'text')
    await tap('#undoIdea')
    await tap('#resetChoices')
    await fill('')
    await suggest()
    assert.equal(await selected('instrumental'),'true')
    // The same insertion path as dictation, without microphone access.
    await page.locator('#description').evaluate(el=>{
      el.setRangeText('Wordless vocals. ',0,0,'end')
      el.dispatchEvent(new Event('input',{bubbles:true}))
    })
    assert.equal(await page.inputValue('#description'),'Wordless vocals. Piano and strings.')
    assert.equal(await page.locator('button[name=voice][aria-pressed=true]').count(),0)
    await fill('')
    await suggest()
    await press('rap')
    assert.equal(await decision.count(),0)
    assert.equal(await page.inputValue('#description'),'Piano and strings.')
    await tap('#undoSound')
    assert.equal(await page.inputValue('#description'),'Instrumental. Piano and strings.')
    await fill((await page.inputValue('#description'))+'\nProcessed melodic rap without exposed clean vocals')
    assert.equal(await selected('rap'),'true')
    assert(!/instrumental/i.test(await page.inputValue('#description')))
    assert.equal(await decision.count(),0)
    await press('heavy')
    await shot('automatic')
    await suggest()
    assert.deepEqual(suggestions.at(-1).sources,{voice:'text',bass:'manual'})
    assert.equal(suggestions.at(-1).prompt,'Processed melodic rap without exposed clean vocals')
    await tap('#undoIdea')
    assert.equal(await selected('rap'),'true')
    await tap('#soundChoices summary')
    await press('slow')
    await tap('#soundChoices summary')
    await fill('Fast tempo, melodic rap')
    await tap('#add')
    await visible()
    await shot('pace')
    await choose('Keep slow')
    await suggest()
    assert.deepEqual(suggestions.at(-1).overrides,['pace'])
    assert.equal(await page.inputValue('#description'),'Piano and strings.\nFast tempo, melodic rap')
    await tap('#undoIdea')
    await fill('Fast tempo, melodic rap with strings')
    await choose('Use fast')
    if (width===320) {
      await press('sung')
      await fill('No vocals over piano')
      await choose('Keep sung')
    }
    assert.equal(posts.length,1)
    assert.equal(music.length,0)
    await tap('#add')
    await page.waitForSelector('#title:text("City Windows")')
    assert.equal(posts.length,2)
    assert.equal(posts[1].sources.bass,'manual')
    assert.equal(posts[1].sources.groove,'idea')
    if (width===390) {
      assert.deepEqual(posts[1].changes.voice,{from:'instrumental',source:'idea',resolution:'text'})
      assert.equal(posts[1].choices.voice,'rap')
    } else {
      assert.deepEqual(posts[1].changes.voice,{from:'sung',source:'manual',resolution:'control'})
      assert.equal(posts[1].prompt,'No vocals over piano')
      assert(!/no vocals/i.test(refinements[0].prompt))
    }
    assert.equal(refinements.length,1)
    assert.equal(music.length,1)
    const chunks=music[0].chunks
    assert.match(chunks.map(c=>c.text).join('\n'),/Fixture line/)
    const direction=chunks.flatMap(c=>c.positive_styles).join(' ')
    assert.match(direction,width===390?/voice: rap/:/voice: sung/)
    assert.doesNotMatch(direction,/no vocals|instrumental/i)
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,'passed')
  } finally {
    gate.resolve()
    await page.close()
    server.close()
    await rm(dir,{recursive:true,force:true})
  }
}
try {
  for (const width of [390,320]) for (const theme of ['light','dark']) await run(width,theme)
} finally {await browser.close()}
