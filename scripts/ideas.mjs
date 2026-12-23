import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {station} from '../server.js'
import {groups} from '../public/choices.js'
import jpeg from 'jpeg-js'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const frames=await mkdtemp(join(tmpdir(),'ideas-'))
console.log('Private frames in',frames)
const browser=await chromium.launch()
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'ideas-'))
  const password=randomUUID()
  const inputs=[],errors=[]
  const delay=Promise.withResolvers()
  let mode,unexpected=0
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},
    async(url,options)=>{
      if(url.endsWith('subscription')) return Response.json({character_limit:1000,character_count:4})
      if(!url.endsWith('/responses')) {unexpected++;return new Response(null,{status:503})}
      const body=JSON.parse(options.body)
      assert.equal(body.text.format.name,'song_idea')
      const input=JSON.parse(body.input)
      inputs.push(input)
      const choices={groove:'driving',bass:'light',voice:'chopped',pace:'medium',energy:inputs.length%2?'intense':'calm'}
      for (const key of groups) if (input.choices?.[key]) choices[key]=input.choices[key]
      if(mode==='invalid') choices.pace='warp'
      if(mode==='delay') await delay.promise
      const text=JSON.stringify({prompt:'Idea '+inputs.length+' with piano and clipped beats.',choices})
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
    })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},isMobile:true,hasTouch:true,colorScheme})
  page.setDefaultTimeout(7000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    if (r.url().endsWith('/suggest') && r.postDataJSON().photo) errors.push('Photo sent')
  })
  const tap=s=>page.tap(s)
  const shot=name=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+name+'.png')})
  const selected=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('fieldset [aria-pressed=true]')].map(b=>[b.name,b.value])))
  const positions=()=>page.evaluate(()=>[...document.querySelectorAll('#options button,#starters button,#add,#suggest,#attach,#dictateDescription')].map(b=>{
    const {x,y,width,height}=b.getBoundingClientRect()
    return [x,y,width,height]
  }))
  async function suggest() {
    const n=inputs.length
    await tap('#suggest')
    await page.waitForSelector('#suggest:enabled')
    assert.equal(inputs.length,n+1)
    assert.notEqual(await page.evaluate(()=>document.activeElement.id),'description')
  }
  try {
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await tap('#createToggle')
    await page.waitForSelector('#starters button')
    await shot('blank')
    const before=await positions()
    await suggest()
    assert.deepEqual(await positions(),before)
    assert.deepEqual(await selected(),{groove:'driving',bass:'light',voice:'chopped',pace:'medium',energy:'intense'})
    assert(!await page.evaluate(()=>soundChoices.open))
    await shot('filled')
    await tap('#undoIdea')
    assert.equal(await page.inputValue('#description'),'')
    assert.deepEqual(await selected(),{})
    await tap('#options [value=heavy]')
    await suggest()
    assert.deepEqual(inputs.at(-1).choices,{bass:'heavy'})
    await tap('#options [value=bouncy]')
    await tap('#options [value=heavy]')
    await page.fill('#description',(await page.inputValue('#description'))+'\nAdd bells')
    const prior=await selected()
    await suggest()
    assert.equal(inputs.at(-1).prompt,'Add bells')
    assert.deepEqual(inputs.at(-1).choices,{groove:'bouncy'})
    assert.equal((await selected()).energy,'intense')
    assert.equal((await selected()).bass,'light')
    assert.equal(await page.inputValue('#description'),'Idea 3 with piano and clipped beats.\nAdd bells')
    await tap('#undoIdea')
    assert.deepEqual(await selected(),prior)
    await tap('#resetChoices')
    await page.fill('#description','No guitar. Lyrics:\nBetween the rivers')
    await page.selectOption('#duration','120')
    await tap('#starters button:nth-child(1)')
    await tap('#soundChoices summary')
    await page.fill('#texture','Slight distortion')
    await tap('#extras [value=intense]')
    await tap('#soundChoices summary')
    await page.setInputFiles('#photoInput',{name:'test.jpg',mimeType:'image/jpeg',buffer:jpeg.encode({width:16,height:16,data:Buffer.alloc(1024,125)}).data})
    await page.waitForSelector('#preview')
    const fixed=await selected()
    await suggest()
    const input=inputs.at(-1)
    assert.equal(input.prompt,'No guitar. Lyrics:\nBetween the rivers')
    assert.equal(input.seconds,120)
    assert.equal(input.choices.texture,'Slight distortion')
    assert.equal(input.choices.style,'Phonk')
    assert.deepEqual(await selected(),fixed)
    assert(await page.isVisible('#preview'))
    assert((await page.inputValue('#description')).endsWith(input.prompt))
    await shot('starter')
    await tap('#soundChoices summary')
    await page.locator('#extras').scrollIntoViewIfNeeded()
    await shot('expanded')
    await tap('#soundChoices summary')
    const last=await page.inputValue('#description')
    mode='invalid'
    await suggest()
    assert.equal(await page.inputValue('#description'),last)
    assert.deepEqual(await selected(),fixed)
    mode='delay'
    await tap('#suggest')
    await page.waitForSelector('#suggest[aria-busy=true]')
    await tap('#close')
    await page.waitForSelector('#listen')
    await tap('#createToggle')
    delay.resolve()
    await page.waitForSelector('#suggest:enabled')
    assert.equal(await page.inputValue('#description'),last)
    assert.deepEqual(await selected(),fixed)
    assert.equal(unexpected,0)
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,'passed')
  } finally {
    delay.resolve()
    await page.close()
    server.close()
    await rm(dir,{force:true,recursive:true})
  }
}
try {
  for (const width of [390,320]) await Promise.all(['light','dark'].map(theme=>run(width,theme)))
} finally {await browser.close()}
