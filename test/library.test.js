import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {station} from '../server.js'

const http = (name,fn)=>test(name,{skip:!process.env.CI},fn)
const password = 'radio-fixture-password'
const song = (fields={})=>({prompt:'private amber keys',seconds:30,requestId:randomUUID(),...fields})
const audio = cost=>new Response('0123456789',{headers:{'content-type':'audio/mpeg',
  ...(cost == null ? {} : {'character-cost':String(cost)})}})
const answer = text=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
const cover = ()=>Response.json({data:[{b64_json:Buffer.from([255,216,255,1,1,1,255,217]).toString('base64')}]})

async function fixture(t,mock,options={}) {
  const dir = mkdtempSync(join(tmpdir(),'library-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const env = {RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',RADIO_DATA_DIR:dir,...options}
  let server,base,headers
  async function restart() {
    if (server) await new Promise(resolve=>server.close(resolve))
    server = station(env,mock)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    base = 'http://127.0.0.1:'+server.address().port
    headers = {origin:base,'content-type':'application/json'}
    const result = await post('/unlock',{password})
    headers.cookie = result.headers.get('set-cookie').split(';')[0]
    headers['x-radio-session'] = (await result.json()).session
  }
  const post = (path,body,owner=true)=>fetch(base+path,{method:'POST',headers:owner ? headers :
    {origin:base,'content-type':'application/json'},body:JSON.stringify(body)})
  const get = (path,owner=true,extra={})=>fetch(base+path,{headers:{...(owner ? headers : {}),...extra}})
  const list = async()=> (await (await get('/library')).json()).songs
  await restart()
  t.after(()=>server.close())
  return {post,get,list,restart,dir}
}

http('private media, range playback, restart, ratings, selective publication and withdrawal',async t=>{
  const inputs = [], tracks = []
  let release
  const wait = new Promise(resolve=>release=resolve)
  const {post,get,list,restart}=await fixture(t,async(url,opts)=>{
    if(url.endsWith('/subscription')) return Response.json({character_count:200,character_limit:1000})
    const body=JSON.parse(opts.body)
    if(url.endsWith('/responses')) { inputs.push(JSON.parse(body.input)); return answer(body.text ? JSON.stringify({brief:'Amber keys and bright horns over a steady pulse',lyricMode:'none',lyrics:'',hasNamedReferences:false,references:[]}) : 'bright horns') }
    if(url.endsWith('/generations')) { await wait; return cover() }
    tracks.push(body)
    return audio(127)
  },{OPENAI_API_KEY:'mock'})
  assert.deepEqual(await list(),[])
  assert.equal((await post('/suggest',{})).status,200)
  assert.deepEqual(inputs.shift(),{recent:[]})
  assert.equal((await (await get('/credits')).json()).remaining,800)
  const job=song({seconds:600,refine:false}), id=job.requestId
  const base='/songs/'+id, link='/s/'+id
  for(const path of ['/song','/share','/rate','/suggest','/refine']) assert.equal((await post(path,job,false)).status,401)
  assert.deepEqual(inputs,[])
  assert.deepEqual(tracks,[])
  const recording=await (await post('/song',job)).json()
  assert.equal(recording.cost,127)
  assert.equal(recording.estimated,false)
  assert.equal(recording.public,false)
  assert.equal(recording.coverPending,true)
  assert.equal(recording.prompt,job.prompt)
  assert.equal(recording.refinedPrompt,tracks[0].prompt)
  assert.equal(tracks[0].music_length_ms,600000)
  assert.ok(recording.refinedPrompt.includes('bright horns'))
  assert.equal((await post('/rate',{id,rating:'like'})).status,200)
  release()
  for(let i=0;i<30 && !(await list())[0].cover;i++) await new Promise(r=>setTimeout(r,10))
  await restart()
  const [saved]=await list()
  assert.equal(saved.cover,true)
  assert.equal(saved.rating,'like')
  assert.equal((await post('/song',job)).status,409)
  assert.equal(tracks.length,1)
  for(const path of [link,base+'/audio',base+'/cover','/library','/credits','/jobs/'+id]) {
    assert.equal((await get(path,false)).status,404)
  }
  assert.equal((await get(base+'/audio',true,{range:'bytes=10-'})).status,416)
  const seek=await get(base+'/audio',true,{range:'bytes=3-5'})
  assert.equal(seek.status,206)
  assert.equal(seek.headers.get('content-range'),'bytes 3-5/10')
  assert.equal(await seek.text(),'345')
  assert.equal((await post('/share',{id,public:true})).status,200)
  const page=await get(link,false)
  assert.equal(page.status,200)
  assert.match(page.headers.get('cache-control'),/no-store/)
  assert.doesNotMatch(await page.text(),/private amber keys|bright horns|127 credits|like|rating|cost|prompt/i)
  assert.equal(await (await get(base+'/audio',false,{range:'bytes=-2'})).text(),'89')
  assert.equal((await get(base+'/cover',false)).status,200)
  assert.equal((await post('/rate',{id,rating:'dislike'})).status,200)
  await post('/suggest',{})
  assert.deepEqual(inputs.at(-1),{recent:[{prompt:job.prompt,rating:'dislike'}]})
  await post('/rate',{id,rating:null})
  await post('/share',{id,public:false})
  await restart()
  assert.equal((await list())[0].rating,null)
  for(const path of [link,base+'/audio',base+'/cover']) assert.equal((await get(path,false)).status,404)
  assert.equal((await get(base+'/audio')).status,200)
})

http('reject invalid duration, ignore unrelated balance changes and warn on fallback even for legacy bypass flags',async t=>{
  let used=30,refines=0,images=0
  const requests=[]
  const {post,get,list}=await fixture(t,async(url,opts)=>{
    if(url.endsWith('/subscription')) return Response.json({character_count:used,character_limit:200})
    if(url.endsWith('/responses')) {refines++;throw new Error('hidden')}
    if(url.endsWith('/generations')) {images++;throw new Error('hidden')}
    requests.push(JSON.parse(opts.body))
    used+=17
    return audio()
  },{OPENAI_API_KEY:'mock'})
  for (const seconds of [2,601,3.5,null,'30']) assert.equal((await post('/song',song({seconds}))).status,400)
  assert.equal(requests.length,0)
  const a=await (await post('/song',song({seconds:3}))).json()
  assert.equal(a.refineFailed,true)
  assert.equal(requests.length,1)
  const b=await (await post('/song',song({seconds:3,refine:false}))).json()
  assert.equal(b.estimated,false)
  assert.equal(b.cost,null)
  assert.equal(b.costPending,true)
  assert.equal(b.prompt,requests[0].prompt)
  assert.equal(requests[0].music_length_ms,3000)
  assert.equal(b.refinedPrompt,null)
  assert.equal(refines,2)
  assert.equal(b.refineFailed,true)
  assert.equal(images,2)
  assert.equal((await list())[0].cover,false)
  assert.equal((await (await get('/credits')).json()).remaining,136)
})

http('missing access to costs and suggestions, storage unavailable before spending',async t=>{
  let calls=0
  const {dir,post,get}=await fixture(t,async url=>{
    if(url.endsWith('/subscription')) return new Response(null,{status:403})
    calls++
    return audio()
  })
  assert.equal((await post('/suggest',{})).status,503)
  assert.equal((await (await get('/credits')).json()).remaining,null)
  const saved=await (await post('/song',song())).json()
  assert.equal(saved.cost,null)
  assert.equal(saved.refineFailed,true)
  rmSync(dir,{recursive:true})
  writeFileSync(dir,'read-only fixture')
  assert.equal((await post('/song',song())).status,507)
  assert.equal(calls,1)
})

http('long jobs poll safely and duplicate delivery cannot compose twice',async t=>{
  let finish,calls=0
  const {post,get}=await fixture(t,async url=>{
    if(url.endsWith('/subscription')) return new Response(null,{status:403})
    calls++
    return new Promise(r=>finish=r)
  })
  const job=song(),path='/jobs/'+job.requestId
  assert.equal((await post('/song',job)).status,202)
  assert.equal((await post('/song',job)).status,202)
  assert.equal((await get(path)).status,202)
  finish(audio(0))
  let response = await get(path)
  for (let i=0; i<50 && response.status===202; i++) {
    await new Promise(r=>setTimeout(r,20))
    response=await get(path)
  }
  assert.equal(response.status,200)
  const result=await response.json()
  assert.equal(result.id,job.requestId)
  assert.equal(result.cost,0)
  assert.equal(calls,1)
})

http('a rejected composition after 202 reports only safe details and never resubmits',async t=>{
  let release, calls=0
  const {post,get}=await fixture(t,async url=>{
    if(url.endsWith('/subscription')) return new Response(null,{status:403})
    calls++
    return new Promise(resolve=>release=resolve)
  })
  const job=song(), path='/jobs/'+job.requestId
  assert.equal((await post('/song',job)).status,202)
  assert.equal((await get(path)).status,202)
  release(Response.json({detail:{code:'invalid_parameters',param:'music_length_ms',
    message:'private details',prompt:job.prompt}},{status:400}))
  for(let i=0;i<2;i++) {
    const response=await get(path)
    assert.equal(response.status,502)
    const result=await response.json()
    assert.equal(result.failed,true)
    assert.equal(result.code,'invalid_parameters')
    assert.match(result.error,/duration/i)
    assert.doesNotMatch(JSON.stringify(result),/private|artist/i)
  }
  assert.equal((await get(path,false)).status,404)
  assert.equal(calls,1)
})

http('a delayed estimate survives restart and never enters public responses',async t=>{
  const start=Date.now()
  let now=start, reads=0
  t.mock.method(Date,'now',()=>now)
  const {get,post,list,restart}=await fixture(t,async url=>{
    if (url.endsWith('/music')) return audio()
    if (!url.endsWith('/usage-by-product-over-time')) throw new Error('Unexpected request')
    reads++
    return Response.json({
      columns:['product_type','model','timestamp','total_usage','total_minutes','usage_count','request_source'],
      column_units:[null,null,null,'credits','min',null,null],
      rows:[['Music','music_v2_5',new Date(start).toISOString(),74,0.5,1,'api']]
    })
  })
  const job=song(),id=job.requestId
  await post('/song',job)
  assert.equal((await list())[0].costPending,true)
  await post('/share',{id,public:true})
  now+=120000
  assert.equal((await get('/library',false)).status,404)
  const page=await get('/s/'+id,false)
  assert.equal(page.status,200)
  assert.doesNotMatch(await page.text(),/credits|cost|usage|pending/i)
  assert.equal(reads,0)
  const [pending]=await list()
  assert.equal(pending.cost,null)
  assert.equal(pending.costCandidate,undefined)
  assert.equal(pending.costPending,true)
  await restart()
  now+=61000
  const [recording]=await list()
  assert.equal(recording.cost,74)
  assert.equal(recording.estimated,true)
  assert.equal(recording.costPending,false)
  await restart()
  assert.equal((await list())[0].cost,74)
  assert.equal(reads,2)
  assert.doesNotMatch(await (await get('/s/'+id,false)).text(),/credits|cost|usage|pending/i)
})

http('review is bound to a single unchanged request without paying twice for refinement',async t=>{
  const brief='Distant strings with a clipped snare, fading to silence.'
  const submissions=[]
  let calls=0
  const {post}=await fixture(t,async(url,opts)=>{
    if(url.endsWith('/responses')){
      calls++
      return answer(JSON.stringify({brief,lyricMode:'none',lyrics:'',hasNamedReferences:true,references:['Plum Festival']}))
    }
    if(url.endsWith('/generations'))return cover()
    submissions.push(JSON.parse(opts.body).prompt)
    return audio(5)
  },{OPENAI_API_KEY:'mock'})
  const job=song({refine:true,prompt:'Strings inspired by Plum Festival'})
  const review=await (await post('/refine',job)).json()
  assert.equal(review.brief,brief)
  assert.ok(review.token)
  job.preview=review.token
  for(const change of [{seconds:31},{prompt:'changed'},{preview:'wrong'}]){
    assert.equal((await post('/song',{...job,...change})).status,409)
  }
  assert.deepEqual(submissions,[])
  const saved=await (await post('/song',job)).json()
  assert.equal(saved.prompt,job.prompt)
  assert.equal(saved.refinedPrompt,brief)
  assert.equal(saved.public,false)
  assert.equal((await post('/song',{...job,requestId:randomUUID()})).status,409)
  assert.deepEqual(submissions,[brief])
  assert.equal(calls,1)
})

http('Generate sends the refined imagery brief to compose with no fallback or retry',async t=>{
  const prompt='A slow waltz inspired by rain on stone'
  const brief='Slow waltz with pizzicato strings, soft low piano and a rippling finish.'
  const music=[]
  const {post}=await fixture(t,async(url,options)=>{
    if(url.endsWith('/responses')) return answer(JSON.stringify({hasNamedReferences:false,references:[],brief,lyricMode:'none',lyrics:''}))
    if(url.endsWith('/generations')) return cover()
    music.push(JSON.parse(options.body))
    return audio(10)
  },{OPENAI_API_KEY:'mock'})
  const result=await (await post('/song',song({prompt,seconds:60}))).json()
  assert.equal(result.refineFailed,false)
  assert.equal(result.prompt,prompt)
  assert.equal(result.refinedPrompt,brief)
  assert.equal(music.length,1)
  assert.equal(music[0].prompt,brief)
  assert.equal(music[0].music_length_ms,60000)
})

http('owner-only tag edits survive restart, reject stale writes and stay private when shared',async t=>{
  const {post,get,restart}=await fixture(t,async()=>audio(22))
  const {id}=await (await post('/song',song())).json()
  const tags={genre:['Secret brass'],mood:['Private fog']}
  const update={id,tags,version:0}
  assert.equal((await post('/tags',update,false)).status,401)
  assert.equal((await post('/tags',{...update,tags:{genre:['a,b'],mood:[]}})).status,400)
  const edits=await Promise.all([post('/tags',update),post('/tags',update)])
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409])
  await post('/rate',{id,rating:'like'})
  await post('/share',{id,public:true})
  await restart()
  const result=await (await get('/jobs/'+id)).json()
  assert.deepEqual(result.tags,tags)
  assert.equal(result.tagVersion,1)
  assert.equal(result.rating,'like')
  const page=await get('/s/'+id,false)
  assert.equal(page.status,200)
  assert.doesNotMatch(await page.text(),/secret brass|private fog|tagVersion|private amber/i)
  assert.equal((await get('/library',false)).status,404)
  const reset=await (await post('/tags',{id,tags:null,version:1})).json()
  assert.equal(reset.tags,null)
  assert.equal(reset.tagVersion,2)
})

http('Dynamic preview binds title, duration and lyrics to a single composition and survives reload',async t=>{
  let calls=0
  const submissions=[]
  const lyrics='[Hook]\nA quarter for tomorrow\nA nickel for today'
  const {post,get,restart,list}=await fixture(t,async(url,opts)=>{
    const body=JSON.parse(opts.body)
    if(url.endsWith('/responses')) {
      calls++
      assert.equal(JSON.parse(body.input).seconds,'dynamic')
      assert(body.text.format.schema.required.includes('seconds'))
      return answer(JSON.stringify({brief:'Handclaps and electric bass in a loping shuffle.',lyrics,
        hasNamedReferences:false,references:[],seconds:197,lyricMode:'original',title:'Nickel & Dime',alternateTitle:'Save the Change'}))
    }
    if(url.endsWith('/generations')) {assert(!body.prompt.includes(lyrics));return cover()}
    submissions.push(body)
    return audio(642)
  },{OPENAI_API_KEY:'mock'})
  const job=song({prompt:'Sing about a broken vending machine and the cost of time',seconds:'dynamic'})
  const plan=await (await post('/refine',job)).json()
  assert.equal(plan.seconds,197)
  assert.equal(plan.title,'Nickel & Dime')
  job.preview=plan.token
  for (const change of [{seconds:197},{resolvedSeconds:160},{prompt:'Different'}]) {
    assert.equal((await post('/song',{...job,...change})).status,409)
  }
  const saved=await (await post('/song',job)).json()
  assert.equal(saved.title,plan.title)
  assert.equal(saved.seconds,197)
  assert.equal(saved.cost,642)
  assert.equal(saved.estimated,false)
  assert.equal(submissions[0].music_length_ms,197000)
  assert.equal(submissions[0].prompt,plan.brief)
  assert.ok(plan.brief.endsWith(lyrics))
  assert.equal((await post('/song',job)).status,409)
  assert.equal(calls,1)
  assert.equal(submissions.length,1)
  await restart()
  assert.equal((await list())[0].refinedPrompt,plan.brief)
  await post('/share',{id:saved.id,public:true})
  const page=await (await get('/s/'+saved.id,false)).text()
  assert.match(page,/Nickel &amp; Dime/)
  assert.doesNotMatch(page,/vending|quarter|nickel for|Hook/)
})

http('Dynamic uses three minutes when refinement fails and publishes resolved job timing',async t=>{
  let finish
  const {post,get}=await fixture(t,async(url,opts)=>{
    assert.equal(JSON.parse(opts.body).music_length_ms,180000)
    return new Promise(resolve=>finish=resolve)
  })
  const job=song({seconds:'dynamic'})
  const wait=post('/song',job)
  for(let i=0;i<200 && !finish;i++)await new Promise(resolve=>setTimeout(resolve,20))
  const progress=await (await get('/jobs/'+job.requestId)).json()
  assert.equal(progress.seconds,180)
  assert.equal(progress.durationFallback,true)
  assert.equal(progress.refineFailed,true)
  finish(audio(45))
  const saved=await (await wait).json()
  assert.equal(saved.seconds,180)
  assert.equal(saved.title,'Recording 1')
})

http('an outstanding review keeps its name during a similar creation',async t=>{
  let count=0,finish
  const {post,list}=await fixture(t,async url=>{
    if(url.endsWith('/responses')) return answer(JSON.stringify({brief:'Rumbling snare and fingerpicked guitar over a floor tom.',
      hasNamedReferences:false,references:[],lyricMode:'none',lyrics:'',title:'Side Street',alternateTitle:'Mountain Pass'}))
    if(url.endsWith('/generations')) return cover()
    if (++count===1) return new Promise(resolve=>finish=resolve)
    return audio(12)
  },{OPENAI_API_KEY:'mock'})
  const review=song()
  const first=await (await post('/refine',review)).json()
  const other=post('/song',song())
  for(let i=0;i<200 && !finish;i++)await new Promise(resolve=>setTimeout(resolve,20))
  finish(audio(12))
  assert.equal((await (await other).json()).title,'Mountain Pass')
  const approved=await (await post('/song',{...review,preview:first.token})).json()
  assert.equal(approved.title,'Side Street')
  assert.equal(new Set((await list()).map(song=>song.title)).size,2)
  assert.equal(count,2)
})
