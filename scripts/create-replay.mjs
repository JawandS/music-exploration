import {isReview,reviewAnswer} from './plan-fixture.mjs'
// Browser-owned POST, real loopback station and journal. Both providers are
// fixtures even if credentials are present. No screenshots or prompt logging.
import assert from 'node:assert/strict'
import {readFile,rm,mkdtemp,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import {station} from '../server.js'
import {period} from '../public/taste.js'
import {prompt as synthetic,sections} from './producer-fixture.mjs'
import {mp3} from './recording.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const fixture={sections,seconds:108,brief:'Piano opens into a wide stereo landscape.',positive:['Wide stereo image'],
  negative:[],title:'Midnight at the Terminal',alternateTitle:'Next Departure',references:[],hasNamedReferences:false,lyricMode:'original'}
let step='arguments'
async function replay(browser,prompt,answer,output) {
  const dir=await mkdtemp(join(tmpdir(),'create-replay-'))
  const password=randomUUID(),posts=[],inputs=[],dispatches=[],updates=[],reviews=[]
  const accepted=Promise.withResolvers()
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock'},async(url,options)=>{
    if (isReview(url,options)) {
      reviews.push(JSON.parse(JSON.parse(options.body).input))
      return reviewAnswer()
    }
    if (url.endsWith('/subscription')) return Response.json({character_limit:5000,character_count:0})
    if (url.endsWith('/responses')) {
      inputs.push(JSON.parse(JSON.parse(options.body).input))
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}]})
    }
    if (!url.includes('/music/detailed/stream')) return new Response(null,{status:503})
    const body=JSON.parse(options.body)
    dispatches.push(body)
    await accepted.promise
    const ms=body.composition_plan.chunks.reduce((sum,c)=>sum+c.duration_ms,0)
    return new Response(mp3(ms/1000),{headers:{'content-type':'audio/mpeg','character-cost':'42'}})
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'})
  await page.addInitScript(()=>{ window.Audio=class extends Audio {constructor(){super();window.player=this}} })
  page.setDefaultTimeout(12000)
  try {
    step='sign-in'
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url())
      if (url.origin!==origin || url.pathname==='/refine') return route.abort()
      if (url.pathname==='/song') {
        posts.push(req.postDataJSON())
        if (posts.length===1) {
          const response=await route.fetch({maxRetries:0,maxRedirects:0})
          if (response.status()===202) accepted.resolve()
        }
        return route.abort('connectionreset')
      }
      if (url.pathname.startsWith('/jobs/')) updates.push(url.pathname)
      return route.continue()
    })
    await page.goto(origin)
    await page.fill('#password',password)
    await page.tap('#login button')
    await page.tap('#createToggle')
    step='draft'
    await page.fill('#description',prompt)
    if (answer===fixture) await page.tap('#options [value=heavy]')
    const slot=period(await page.evaluate(()=>new Date().getHours()))
    await page.tap('#add')
    step='recover'
    await page.waitForFunction(()=>window.player && !player.paused && player.currentTime>0 && player.readyState>=2)
    const [post]=posts
    const id=post.requestId
    step='request'
    assert.equal(posts.length,1)
    assert.equal(post.prompt,prompt)
    assert.equal(post.seconds,'dynamic')
    assert.equal(post.slot,slot)
    assert(post.queue && post.progressive && !('preview' in post) && !('enhance' in post) && !('public' in post))
    if (answer===fixture) assert(post.choices.bass==='heavy' && post.sources.bass==='manual')
    assert(updates.length && updates.every(path=>path==='/jobs/'+id))
    assert(inputs.length===1 && inputs[0].prompt===prompt && inputs[0].seconds==='dynamic')
    assert.equal(dispatches.length,1)
    step='saved'
    const get=async path=>{
      const res=await page.request.get(origin+path)
      assert.equal(res.status(),200)
      return res.json()
    }
    const song=await get('/jobs/'+id)
    assert(song.id===id && song.public && song.title)
    const saved=await get('/songs/'+id+'/generation')
    assert(saved.path==='enhanced' && saved.prompt===prompt && saved.mode==='dynamic' && saved.slot===slot)
    assert(isDeepStrictEqual(saved.music.body,dispatches[0]))
    assert(isDeepStrictEqual(saved.choices,post.choices))
    assert(isDeepStrictEqual(saved.decision.sources,post.sources ?? {}))
    assert.deepEqual(saved.attempts.map(a=>a.outcome),['accepted','approved'])
    assert.equal(reviews.length,1)
    assert.equal(reviews[0].request,prompt)
    assert(isDeepStrictEqual(reviews[0].controls,post.choices ?? {}))
    assert(isDeepStrictEqual(reviews[0].chunks,dispatches[0].composition_plan.chunks))
    const chunks=saved.music.body.composition_plan.chunks
    assert.equal(chunks.length,answer.sections.length)
    assert.equal(chunks.reduce((sum,c)=>sum+c.duration_ms,0),saved.seconds*1000)
    assert(chunks.every((c,i)=>c.text===answer.sections[i].lyrics))
    if (output) await writeFile(output,JSON.stringify(saved.music,null,2),{flag:'wx',mode:0o600})
    console.log('Offline Create passed. One POST, recovered job, one mock review, one SDK dispatch, decoded fixture and matching settings.',chunks.length,'chunks')
  } finally {
    accepted.resolve()
    await page.close()
    server.close()
    await rm(dir,{recursive:true,force:true})
  }
}
const browser=await chromium.launch()
try {
  const args=process.argv.slice(2)
  assert(args.length===0 || args.length===2 || args.length===3)
  if (args.length) await replay(browser,(await readFile(args[0],'utf8')).trim(),JSON.parse(await readFile(args[1],'utf8')),args[2])
  else await replay(browser,synthetic,fixture)
} catch (error) {
  console.error('Offline Create failed at',step,error.stack?.match(/create-replay.mjs:\d+/)?.[0])
  process.exitCode=1
} finally {await browser.close()}
