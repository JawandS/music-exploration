import {isReview,reviewAnswer} from '../scripts/plan-fixture.mjs'
import {fixtureText} from '../scripts/plan-fixture.mjs'
import {fixtureBrief} from '../scripts/plan-fixture.mjs'
import {mp3} from '../scripts/recording.mjs'
import {withDirection} from '../public/choices.js'
// Keep cold SDK imports outside the four-second fixture response window.
import '@elevenlabs/elevenlabs-js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {station} from '../server.js'

const http = (name,fn)=>test(name,{skip:!process.env.CI},fn)
const password = 'radio-fixture-password'
const song = (fields={})=>({prompt:'private amber keys',seconds:30,requestId:randomUUID(),...fields})
const direct=(title,fields={})=>song({enhance:false,title,...fields})
function titles(index=0) {
  const names=['Switchback','Moonlit','Lantern','Granite','Railway','Crescent','Copper','Canvas','Sheltered','Autumn']
  assert.ok(names[index])
  return {title:names[index]+' Crossing',alternateTitle:'Beyond '+names[index]}
}
const audio = cost=>seconds=>new Response(mp3(seconds),{headers:{'content-type':'audio/mpeg',
  ...(cost == null ? {} : {'character-cost':String(cost)})}})
const answer = text=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:fixtureText(text)}]}]})
const cover = ()=>Response.json({data:[{b64_json:Buffer.from([255,216,255,1,1,1,255,217]).toString('base64')}]})

async function terminal(response,reason,status=422) {
  assert.equal(response.status,status)
  const failure=await response.json()
  assert.equal(failure.failed,true)
  assert.equal(failure.reason,reason)
  assert.equal(failure.token,undefined)
  assert.doesNotMatch(JSON.stringify(failure),/private amber|provider sentinel|private details/i)
  return failure
}

async function fixture(t,mock,options={},reviewer=()=>reviewAnswer()) {
  const dir = mkdtempSync(join(tmpdir(),'library-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const env = {RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',RADIO_DATA_DIR:dir,...options}
  let server,base,headers
  async function restart() {
    if (server) await new Promise(resolve=>server.close(resolve))
    server = station(env,async(url,options)=>{
      if (isReview(url,options)) return reviewer(JSON.parse(JSON.parse(options.body).input))
      const response=await mock(url,options)
      return typeof response==='function' ? response(fixtureBrief(JSON.parse(options.body)).music_length_ms/1000) : response
    })
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    base = 'http://127.0.0.1:'+server.address().port
    headers = {origin:base,'content-type':'application/json'}
    const result = await post('/unlock',{password})
    headers.cookie = result.headers.get('set-cookie').split(';')[0]
    headers['x-radio-session'] = (await result.json()).session
  }
  const post = (path,body,owner=true)=>fetch(base+path,{method:'POST',headers:owner ? headers :
    {origin:base,'content-type':'application/json'},body:JSON.stringify(body)})
  const get = (path,owner=true,extra={},method='GET')=>fetch(base+path,{method,headers:{...(owner ? headers : {}),...extra}})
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
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')) { inputs.push(JSON.parse(body.input)); return answer(body.text.format.name==='music_brief' ? JSON.stringify({...titles(),brief:'Amber keys and bright horns over a steady pulse',lyricMode:'none',lyrics:'',hasNamedReferences:false,references:[]}) : ideaText('bright horns')) }
    if(url.endsWith('/generations')) { await wait; return cover() }
    tracks.push(body)
    return audio(127)
  },{OPENAI_API_KEY:'mock'})
  assert.deepEqual(await list(),[])
  assert.equal((await post('/suggest',{})).status,200)
  assert.deepEqual(inputs.shift(),{recent:[]})
  assert.equal((await (await get('/credits')).json()).remaining,800)
  const job=song({seconds:600,refine:false,public:false}), id=job.requestId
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
  assert.equal((await get(base+'/audio',true,{range:'bytes=20000000-'})).status,416)
  const seek=await get(base+'/audio',true,{range:'bytes=3-5'})
  assert.equal(seek.status,206)
  assert.equal(seek.headers.get('content-range'),'bytes 3-5/'+mp3(600).length)
  assert.deepEqual(Buffer.from(await seek.arrayBuffer()),mp3(600).subarray(3,6))
  assert.equal((await post('/share',{id,public:true})).status,200)
  const page=await get(link,false)
  assert.equal(page.status,200)
  assert.match(page.headers.get('cache-control'),/no-store/)
  assert.doesNotMatch(await page.text(),/private amber keys|bright horns|127 credits|like|rating|cost|prompt/i)
  assert.equal(await (await get(base+'/audio',false,{range:'bytes=-2'})).text(),'\0\0')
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

http('invalid durations stop early and legacy bypass flags still require a valid enhancement',async t=>{
  let used=30,refines=0,images=0
  const requests=[]
  const {post,get,list}=await fixture(t,async(url,opts)=>{
    if(url.endsWith('/subscription')) return Response.json({character_count:used,character_limit:200})
    if(url.endsWith('/responses')) return answer(JSON.stringify({...titles(refines++),
      brief:'Piano syncopation with soft bells.',references:[],hasNamedReferences:false,lyricMode:'none',lyrics:''}))
    if(url.endsWith('/generations')) {images++;throw new Error('hidden')}
    requests.push(fixtureBrief(JSON.parse(opts.body)))
    used+=17
    return audio()
  },{OPENAI_API_KEY:'mock'})
  for (const seconds of [2,601,3.5,null,'30']) assert.equal((await post('/song',song({seconds}))).status,400)
  assert.deepEqual([requests.length,refines,images],[0,0,0])
  for (const refine of [undefined,false]) {
    const track=await (await post('/song',song({seconds:3,refine}))).json()
    assert.equal(track.refineFailed,false)
    assert.equal(track.estimated,false)
    assert.equal(track.cost,null)
    assert.equal(track.costPending,true)
    assert.notEqual(track.prompt,requests.at(-1).prompt)
    assert.equal(track.refinedPrompt,requests.at(-1).prompt)
    assert.equal(requests.at(-1).music_length_ms,3000)
  }
  assert.deepEqual([requests.length,refines,images],[2,2,2])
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
  for (const path of ['/song','/refine']) await terminal(await post(path,song()),'unconfigured',503)
  assert.equal(calls,0)
  const saved=await (await post('/song',direct('Lunar Station'))).json()
  assert.equal(saved.cost,null)
  assert.equal(saved.enhance,false)
  assert.equal(saved.refineFailed,false)
  rmSync(dir,{recursive:true})
  writeFileSync(dir,'read-only fixture')
  assert.equal((await post('/song',direct('Night Edition'))).status,507)
  assert.equal(calls,1)
})

http('long jobs poll safely and duplicate delivery cannot compose twice',async t=>{
  let finish,calls=0
  const {post,get}=await fixture(t,async url=>{
    if(url.endsWith('/subscription')) return new Response(null,{status:403})
    calls++
    return new Promise(r=>finish=r)
  })
  const job=direct('Open Road'),path='/jobs/'+job.requestId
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
  const job=direct('Distant Rain'), path='/jobs/'+job.requestId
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
    if (url.includes('/music/detailed/stream')) return audio()
    if (!url.endsWith('/usage-by-product-over-time')) throw new Error('Unexpected request')
    reads++
    return Response.json({
      columns:['product_type','model','timestamp','total_usage','total_minutes','usage_count','request_source'],
      column_units:[null,null,null,'credits','min',null,null],
      rows:[['Music','music_v2_5',new Date(start).toISOString(),74,0.5,1,'api']]
    })
  })
  const job=direct('Signal Bridge'),id=job.requestId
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
      return answer(JSON.stringify({...titles(),brief,lyricMode:'none',lyrics:'',hasNamedReferences:true,references:['Plum Festival']}))
    }
    if(url.endsWith('/generations'))return cover()
    submissions.push(fixtureBrief(JSON.parse(opts.body)).prompt)
    return audio(5)
  },{OPENAI_API_KEY:'mock'})
  const job=song({refine:true,prompt:'Strings inspired by Plum Festival'})
  const review=await (await post('/refine',job)).json()
  assert.equal(review.brief,brief)
  assert.ok(review.token)
  job.preview=review.token
  for(const change of [{public:false},{seconds:31},{prompt:'changed'},{preview:'wrong'}]){
    assert.equal((await post('/song',{...job,...change})).status,409)
  }
  assert.deepEqual(submissions,[])
  const saved=await (await post('/song',job)).json()
  assert.equal(saved.prompt,job.prompt)
  assert.equal(saved.refinedPrompt,brief)
  assert.equal(saved.public,true)
  assert.equal((await post('/song',{...job,requestId:randomUUID()})).status,409)
  assert.deepEqual(submissions,[brief])
  assert.equal(calls,1)
})

http('Generate sends the refined imagery brief to compose with no fallback or retry',async t=>{
  const prompt='A slow waltz inspired by rain on stone'
  const brief='Slow waltz with pizzicato strings, soft low piano and a rippling finish.'
  const music=[]
  const {post}=await fixture(t,async(url,options)=>{
    if(url.endsWith('/responses')) return answer(JSON.stringify({...titles(),hasNamedReferences:false,references:[],brief,lyricMode:'none',lyrics:''}))
    if(url.endsWith('/generations')) return cover()
    music.push(fixtureBrief(JSON.parse(options.body)))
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

http('old tag data survives updates but cannot be edited or seen by guests',async t=>{
  const {post,get,restart,dir}=await fixture(t,async()=>audio(22))
  const track=await (await post('/song',direct('Brass Lantern'))).json()
  const {id}=track
  const tags={genre:['Secret brass'],mood:['Private fog']}
  writeFileSync(join(dir,id,'song.json'),JSON.stringify({...track,tags,tagVersion:1}))
  assert.equal((await post('/tags',{id,tags,version:1})).status,404)
  await post('/rate',{id,rating:'like'})
  await post('/share',{id,public:true})
  await restart()
  const result=await (await get('/jobs/'+id)).json()
  assert.deepEqual(result.tags,tags)
  assert.equal(result.tagVersion,1)
  assert.equal(result.rating,'like')
  const page=await get('/s/'+id,false)
  assert.equal(page.status,200)
  const html=await page.text()
  assert.match(html,/<a href="\/">Jinx<\/a>/)
  assert.match(html,/ · Jinx<\/title>/)
  assert.doesNotMatch(html,/secret brass|private fog|tagVersion|private amber/i)
  assert.equal((await get('/library',false)).status,404)
})

http('Dynamic preview binds title, duration and lyrics to a single composition and survives reload',async t=>{
  let calls=0
  const submissions=[]
  const lyrics='[Hook]\nA quarter for tomorrow\nA nickel for today'
  const {post,get,restart,list}=await fixture(t,async(url,opts)=>{
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')) {
      calls++
      assert.equal(JSON.parse(body.input).seconds,'dynamic')
      assert(body.text.format.schema.required.includes('seconds'))
      return answer(JSON.stringify({brief:'Sung lead, handclaps and electric bass in a loping shuffle.',lyrics,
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

http('Dynamic publishes resolved job timing for a valid enhancement with an out-of-range duration',async t=>{
  let finish
  const {post,get}=await fixture(t,async(url,opts)=>{
    if (url.endsWith('/responses')) return answer(JSON.stringify({...titles(),seconds:89,
      brief:'Bells answer a soft drum roll.',lyrics:'',lyricMode:'none',hasNamedReferences:false,references:[]}))
    if (url.endsWith('/generations')) return cover()
    assert.equal(fixtureBrief(JSON.parse(opts.body)).music_length_ms,180000)
    return new Promise(resolve=>finish=resolve)
  },{OPENAI_API_KEY:'mock'})
  const job=song({seconds:'dynamic'})
  const wait=post('/song',job)
  for(let i=0;i<200 && !finish;i++)await new Promise(resolve=>setTimeout(resolve,20))
  const progress=await (await get('/jobs/'+job.requestId)).json()
  assert.equal(progress.seconds,180)
  assert.equal(progress.durationFallback,true)
  assert.equal(progress.refineFailed,false)
  assert.equal(progress.title,titles().title)
  finish(audio(45))
  const saved=await (await wait).json()
  assert.equal(saved.seconds,180)
  assert.equal(saved.title,progress.title)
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

http('Dynamic choices survive preview binding, provider serialization and private restore',async t=>{
  const requests=[], music=[]
  const lyrics='[Verse]\nA train at noon\nA door ajar'
  const prompt='Keep the words exact. Lyrics:\n'+lyrics
  const choices={bass:'heavy',pace:'slow',energy:'intense',voice:'rap',style:'Dusty brass',mood:'Expectant'}
  const {post,get,restart,list}=await fixture(t,async(url,opts)=>{
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')) {
      requests.push(body)
      return answer(JSON.stringify({brief:'Muted brass breaks with restless hand percussion.',
        hasNamedReferences:false,references:[],seconds:90,lyricMode:'supplied',lyrics,title:'Window Seat',alternateTitle:'Miles Away'}))
    }
    if(url.endsWith('/generations')) return new Response(null,{status:503})
    music.push(body)
    return audio(111)
  },{OPENAI_API_KEY:'mock'})
  const job=song({prompt,seconds:'dynamic',choices})
  const review=await (await post('/refine',job)).json()
  assert.equal(review.seconds,90)
  const request=requests[0]
  const input=JSON.parse(request.input)
  assert.deepEqual(input.choices,choices)
  assert.equal(input.prompt,prompt)
  assert.equal(input.seconds,'dynamic')
  assert.match(input.direction,/prominent low end.*unhurried tempo.*powerful attack.*rap delivery/)
  assert.deepEqual(request.text.format.schema.properties.seconds,{type:'integer',minimum:90,maximum:240})
  assert.match(request.instructions,/90–150/)
  assert.ok(review.brief.includes(input.direction))
  assert.ok(review.brief.endsWith('\n\nLyrics:\n'+lyrics))
  job.preview=review.token
  for (const change of [{choices:{...choices,pace:'fast'}},{choices:{}},{prompt:prompt+'!'}, {seconds:90}]) {
    assert.equal((await post('/song',{...job,...change})).status,409)
  }
  assert.equal(music.length,0)
  const saved=await (await post('/song',{...job,choices:Object.fromEntries(Object.entries(choices).reverse())})).json()
  assert.equal(saved.refineFailed,false)
  assert.equal(saved.submittedPrompt,review.brief)
  assert.equal(music[0].music_length_ms,90000)
  assert.equal(music[0].prompt,saved.submittedPrompt)
  assert.equal((await post('/song',job)).status,409)
  assert.equal(requests.length,1)
  assert.equal(music.length,1)
  await restart()
  const [restored]=await list()
  assert.equal(restored.prompt,prompt)
  assert.deepEqual(restored.choices,choices)
  assert.equal(restored.submittedPrompt,review.brief)
  await post('/share',{id:saved.id,public:true})
  assert.doesNotMatch(await (await get('/s/'+saved.id,false)).text(),/heavy|train at noon|Dusty brass|powerful attack|Expectant/i)
})

http('builder alone supports manual timing, private suggestions and no vocals',async t=>{
  const requests=[], music=[]
  const {post}=await fixture(t,async(url,opts)=>{
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')) {
      requests.push(body)
      if(body.text.format.name==='song_idea') return answer(ideaText('A string quartet over city bells.'))
      return answer(JSON.stringify({...titles(),brief:'Quick staccato leads under a rippling piano.',
        hasNamedReferences:false,references:[],seconds:211,lyricMode:'none',lyrics:''}))
    }
    if(url.endsWith('/generations')) return new Response(null,{status:503})
    music.push(body)
    return audio(40)
  },{OPENAI_API_KEY:'mock'})
  const choices={bass:'light',pace:'fast',voice:'instrumental'}
  const saved=await (await post('/song',song({prompt:undefined,seconds:14,choices}))).json()
  assert.deepEqual(JSON.parse(requests[0].input).choices,choices)
  assert.equal(JSON.parse(requests[0].input).prompt,'')
  assert.equal(requests[0].text.format.schema.properties.seconds,undefined)
  assert.equal(saved.prompt,'')
  assert.equal(saved.refineFailed,false)
  assert.equal(music[0].music_length_ms,14000)
  assert.match(music[0].prompt,/light \(subtle low end\).*fast \(quick tempo\).*instrumental \(no vocals or lyrics\)/)
  assert.doesNotMatch(music[0].prompt,/Lyrics:/)
  await post('/suggest',{})
  assert.match(JSON.parse(requests[1].input).recent[0].prompt,/light.*fast.*instrumental/)
})

http('invalid choices and explicit lyrics with instrumental are blocked before any provider',async t=>{
  let calls=0
  const {post}=await fixture(t,async()=>{ calls++;throw new Error() },{OPENAI_API_KEY:'mock'})
  for(const choices of [null,[],42,{genre:'jazz'},{bass:'loud'},{pace:'toString'},{energy:true},
    {voice:'opera'},{style:'x'.repeat(51)},{mood:'x\ny'},{bass:'heavy',style:4}]) {
    assert.equal((await post('/song',song({choices}))).status,400)
  }
  for(const path of ['/refine','/song']) {
    for (const prompt of ['Lyrics: Shout now','[Verse]\nShout now','Rap "Shout now"','Sing these lines: “Shout now”','Lyrics are “Shout now”','Sing the words "Shout now"']) {
      const response=await post(path,song({prompt,choices:{voice:'instrumental'}}))
      assert.equal(response.status,400)
      assert.match((await response.json()).error,/lyrics/i)
    }
    assert.equal((await post(path,song({prompt:'',choices:{style:' '}}))).status,400)
  }
  assert.equal(calls,0)
})

http('conflicts and unavailable enhancement fail closed on review and submission, including a legacy bypass flag',async t=>{
  const requests=[],unexpected=[]
  const {post,get,list}=await fixture(t,async(url,opts)=>{
    if(!url.endsWith('/responses')) {
      unexpected.push(url)
      return new Response(null,{status:503})
    }
    const body=JSON.parse(opts.body)
    const input=JSON.parse(body.input)
    requests.push(input)
    if (input.revision) return answer(JSON.stringify(input.revision.previous))
    if (input.prompt==='Velvet strings') return answer(JSON.stringify({...titles(),
      brief:'Fast tempo and light bass lead an airy waltz.',seconds:154,hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''}))
    return new Response('provider sentinel',{status:503})
  },{OPENAI_API_KEY:'mock'},()=>reviewAnswer([{section:0,target:'styles',reason:'contradiction',detail:'Respect the explicit sound request'}]))
  const choices={bass:'heavy',pace:'slow',energy:'intense',style:'x'.repeat(50),mood:'y'.repeat(50)}
  for(const [prompt,reason] of [['Velvet strings','review-rejected'],['A'.repeat(500),'provider']]) {
    for (const path of ['/refine','/song']) {
      const job=song({seconds:'dynamic',prompt,choices,refine:false})
      const before=requests.length
      const failure=await terminal(await post(path,job),reason)
      assert(!JSON.stringify(failure).includes(prompt))
      assert.equal(requests.length,before+2)
      for (const input of requests.slice(before)) {
        assert.equal(input.prompt,prompt)
        assert.deepEqual(input.choices,choices)
        assert.match(input.direction,/prominent low end.*unhurried tempo.*powerful attack/)
      }
      if (path==='/song') await terminal(await get('/jobs/'+job.requestId),reason)
    }
  }
  assert.deepEqual(unexpected,[])
  assert.deepEqual(await list(),[])
})

http('exhausted naming repair blocks both review and recording before music or artwork',async t=>{
  const calls=[],unexpected=[]
  const {post,get,list,restart}=await fixture(t,async(url,opts)=>{
    if (!url.endsWith('/responses')) {
      unexpected.push(url)
      return new Response(null,{status:503})
    }
    const name=JSON.parse(opts.body).text.format.name
    calls.push(name)
    const names={title:'Recording 52',alternateTitle:'Untitled'}
    return answer(JSON.stringify(name==='song_titles' ? names : {...names,
      brief:'Muted trumpet over a low drum pulse.',hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''}))
  },{OPENAI_API_KEY:'mock'})
  const job=song()
  for (const path of ['/refine','/song']) {
    await terminal(await post(path,job),'title')
    assert.deepEqual(calls.splice(0),['music_brief','song_titles'])
  }
  await restart()
  await terminal(await get('/jobs/'+job.requestId),'title')
  assert.deepEqual(await list(),[])
  assert.deepEqual(unexpected,[])
})

http('Dynamic endpoints reach the music provider exactly, outside values use the warned fallback',async t=>{
  let seconds
  const music=[]
  const {post}=await fixture(t,async(url,opts)=>{
    if(url.endsWith('/responses')) return answer(JSON.stringify({
      ...titles(music.length),brief:'A solo cello plays over a muted piano pulse.',lyricMode:'none',lyrics:'',
      references:[],hasNamedReferences:false,seconds
    }))
    if(url.endsWith('/generations')) return new Response(null,{status:503})
    music.push(fixtureBrief(JSON.parse(opts.body)).music_length_ms)
    return audio(11)
  },{OPENAI_API_KEY:'mock'})
  for(const [chosen,expected] of [[89,180],[90,90],[240,240],[241,180]]) {
    seconds=chosen
    const saved=await (await post('/song',song({seconds:'dynamic'}))).json()
    assert.equal(saved.seconds,expected)
    assert.equal(saved.refineFailed,false)
    assert.equal(saved.durationFallback,expected!==chosen)
  }
  assert.deepEqual(music,[180000,90000,240000,180000])
})

function photoFixture(jpeg,width,height,color) {
  const data=Buffer.alloc(width*height*4,Buffer.from([...color,255]))
  return 'data:image/jpeg;base64,'+jpeg.encode({width,height,data,
    exifBuffer:Buffer.from('secret-marker')}).data.toString('base64')
}

http('photo songs bind their own sanitized sleeve through preview and restart, even when sharing audio',async t=>{
  const jpeg=(await import('jpeg-js')).default
  const photo=photoFixture(jpeg,8,16,[255,0,0])
  const landscape=photoFixture(jpeg,16,8,[0,0,255])
  const requests=[],music=[],covers=[]
  const composing=Promise.withResolvers(),finish=Promise.withResolvers()
  const {post,get,list,restart,dir}=await fixture(t,async(url,opts)=>{
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')) {
      requests.push(body)
      const lyrics=requests.length===1 ? '' : 'Sing the bells to sleep'
      return answer(JSON.stringify({...titles(requests.length-1),brief:'A rising wash of guitars turning to chimes.',
        hasNamedReferences:false,references:[],lyricMode:lyrics?'supplied':'none',lyrics,seconds:105}))
    }
    if (url.endsWith('/generations')) {covers.push(body);return new Response(null,{status:503})}
    music.push(body)
    if (music.length===1) { composing.resolve();await finish.promise }
    return audio(14)
  },{OPENAI_API_KEY:'mock'})
  const first=song({photo,prompt:'',seconds:'dynamic'})
  assert.equal((await post('/song',first,false)).status,401)
  const pending=post('/song',first)
  await composing.promise
  try {
    assert.equal((await post('/song',song({photo:landscape}))).status,409)
    assert.equal((await post('/song',{...first,photo:landscape})).status,202)
  } finally { finish.resolve() }
  const firstSong=await (await pending).json()
  assert.equal(firstSong.seconds,105)
  assert.equal(firstSong.prompt,'')
  assert.equal(firstSong.refinedPrompt,music[0].prompt)
  assert.equal((await post('/song',first)).status,409)
  const second=song({photo:landscape,prompt:'Waltz. Lyrics: Sing the bells to sleep',choices:{voice:'sung'},seconds:21})
  const review=await (await post('/refine',second)).json()
  assert.ok(review.token)
  const mismatch={...second,preview:review.token,photo:undefined}
  assert.equal((await post('/song',mismatch)).status,409)
  assert.equal((await post('/song',{...mismatch,photo})).status,409)
  assert.equal((await post('/song',{...second,preview:review.token})).status,200)
  assert.equal(covers.length,0)
  assert.equal(requests.length,2)
  assert.equal(music.length,2)
  assert.equal(music[1].music_length_ms,21000)
  assert.match(music[1].prompt,/voice: sung/)
  assert.ok(music[1].prompt.endsWith('Lyrics:\nSing the bells to sleep'))
  assert.deepEqual(JSON.parse(requests[1].input[0].content[0].text).choices,second.choices)
  assert.equal(firstSong.public,true)
  await restart()
  const saved=await list()
  for (const [index,request] of requests.entries()) {
    assert.equal(request.store,false)
    const image=request.input[0].content[1]
    assert.equal(image.type,'input_image')
    const bytes=Buffer.from(image.image_url.split(',')[1],'base64')
    assert(!bytes.includes('secret-marker'))
    const {width,height,data}=jpeg.decode(bytes)
    assert.deepEqual([width,height],index ? [16,8] : [8,16])
    assert(data[index ? 2 : 0]>240)
    const id=[first,second][index].requestId
    const record=saved.find(item=>item.id===id)
    assert.equal(record.photoCover,true)
    assert.equal(record.cover,true)
    assert.equal(record.coverPending,false)
    assert.deepEqual(readdirSync(join(dir,id)).sort(),['audio.mp3','generation.json','photo.jpg','recipe.json','song.json'])
    const audit=await (await get('/songs/'+id+'/generation')).json()
    assert.equal(audit.photo,true)
    assert.doesNotMatch(JSON.stringify(audit),/base64|data:image|secret-marker/)
    const url='/songs/'+id+'/cover'
    const owner=await get(url)
    assert.equal(owner.headers.get('content-type'),'image/jpeg')
    assert.match(owner.headers.get('cache-control'),/no-store/)
    assert.deepEqual(Buffer.from(await owner.arrayBuffer()),bytes)
    const partial=await get(url,true,{range:'bytes=0-7'})
    assert.equal(partial.status,206)
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()),bytes.subarray(0,8))
    for (const method of ['GET','HEAD']) {
      for (const headers of [{},{range:'bytes=0-7'},{range:'bytes=-15'}]) {
        const guest=await get(url,false,headers,method)
        assert.equal(guest.status,404)
        assert.equal(guest.headers.get('content-range'),null)
      }
    }
  }
  const path='/s/'+firstSong.id
  const page=await (await get(path,false)).text()
  assert.match(page,/src="\/icon-512.png"/)
  assert.doesNotMatch(page,/\/cover|photoCover/)
  assert.equal(await (await get(path)).text(),page)
  assert.equal((await get('/songs/'+firstSong.id+'/audio',false)).status,200)
  const outputs=JSON.stringify([page,saved,covers,music])
  assert.doesNotMatch(outputs,/secret-marker|data:image|input_image|photoId/)
  for (const input of [photo,landscape]) assert(!outputs.includes(input.split(',')[1]))
  await post('/share',{id:firstSong.id,public:false})
  assert.equal((await get(path,false)).status,404)
  await post('/share',{id:firstSong.id,public:true})
  assert.equal((await get('/songs/'+firstSong.id+'/cover',false)).status,404)
  await post('/lock',{})
  assert.equal((await get('/songs/'+firstSong.id+'/cover')).status,404)
})

http('photo write failure keeps the paid audio and a failed metadata commit leaves no photo',async t=>{
  const jpeg=(await import('jpeg-js')).default
  const photo=photoFixture(jpeg,16,8,[0,255,0])
  const first=song({photo}),second=song({photo})
  const calls=[]
  const {post,get,dir,restart}=await fixture(t,async url=>{
    calls.push(url)
    if (url.endsWith('/responses')) return answer(JSON.stringify({...titles(calls.length-1),brief:'Quiet green piano against shimmering bells.',
      hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''}))
    // Simulate a collision at the exclusive image or atomic metadata write.
    if (calls.length===2) writeFileSync(join(dir,first.requestId,'photo.jpg'),'unrelated')
    else mkdirSync(join(dir,second.requestId,'new.json'))
    return audio(14)
  },{OPENAI_API_KEY:'mock'})
  const saved=await (await post('/song',first)).json()
  assert.equal(saved.id,first.requestId)
  assert.equal(saved.photoCover,true)
  assert.equal(saved.cover,false)
  assert.equal((await post('/song',second)).status,507)
  assert(!readdirSync(join(dir,second.requestId)).includes('photo.jpg'))
  await restart()
  assert.equal((await get('/songs/'+saved.id+'/audio')).status,200)
  assert.equal((await get('/songs/'+saved.id+'/cover')).status,404)
  for (const job of [first,second]) assert.equal((await post('/song',job)).status,409)
  assert.equal(calls.length,4)
})

http('invalid attachments and unavailable vision never spend music credits',async t=>{
  const jpeg=(await import('jpeg-js')).default
  const makePhoto=width=>'data:image/jpeg;base64,'+jpeg.encode({
    width,height:1,data:Buffer.alloc(width*4,120)
  }).data.toString('base64')
  const calls=[]
  const {post,list}=await fixture(t,async url=>{
    calls.push(url)
    return new Response('private details',{status:503})
  },{OPENAI_API_KEY:'mock'})
  for(const photo of [null,'data:image/png;base64,AAAA','data:image/jpeg;base64,/9j/2Q==',makePhoto(1025)]) {
    assert.equal((await post('/song',song({photo}))).status,400)
  }
  assert.equal((await post('/song',song({photo:'x'.repeat(1120001)}))).status,413)
  assert.equal(calls.length,0)
  const job=song({photo:makePhoto(10)})
  const response=await post('/song',job)
  await terminal(response,'provider')
  assert.equal((await post('/song',job)).status,409)
  assert.deepEqual(calls,Array(2).fill('https://api.openai.com/v1/responses'))
  assert.deepEqual(await list(),[])
})

// One short WebM Opus block in the layout emitted by MediaRecorder.
const recording=(start=0)=>{
  const webm=Buffer.from('1a45dfa3874282847765626d18538067ff1654ae6b8dae8b8381028686415f4f5055531f43b675ffe78100a38881000080f8123456','hex')
  webm.writeInt16BE(start,webm.length-7)
  return 'data:audio/webm;codecs=opus;base64,'+webm.toString('base64')
}

http('dictation validates before upload, sends only WebM and never generates or stores',async t=>{
  const calls=[]
  const {post,list}=await fixture(t,async(url,opts)=>{
    calls.push({url,...opts})
    return Response.json({text:'  A little faster  '})
  },{OPENAI_API_KEY:'mock'})
  const clip=recording()
  assert.equal((await post('/transcribe',{clip},false)).status,401)
  for(const invalid of [null,'data:audio/webm;base64,invalid',recording(31000),clip.replace('audio/webm','video/webm')]) {
    assert.equal((await post('/transcribe',{clip:invalid})).status,400)
  }
  assert.equal((await post('/transcribe',{clip:'x'.repeat(2670000)})).status,413)
  assert.equal(calls.length,0)
  const result=await post('/transcribe',{clip,other:'private text'})
  assert.deepEqual(await result.json(),{text:'A little faster'})
  assert.equal(calls.length,1)
  assert.equal(calls[0].url,'https://api.openai.com/v1/audio/transcriptions')
  const form=calls[0].body
  assert.deepEqual([...form.keys()],['model','file'])
  assert.equal(form.get('model'),'gpt-4o-mini-transcribe')
  assert.equal(form.get('file').type,'audio/webm')
  assert.deepEqual(Buffer.from(await form.get('file').arrayBuffer()),Buffer.from(clip.split(',')[1],'base64'))
  assert.deepEqual(await list(),[])
})

http('dictation suppresses silent, failed and stale responses and concurrent work',async t=>{
  let calls=0
  const ready=Promise.withResolvers(),done=Promise.withResolvers()
  const {post}=await fixture(t,async()=>{
    if (++calls===1) return Response.json({text:' '})
    if (calls===2) throw new Error('private details')
    ready.resolve()
    return done.promise
  },{OPENAI_API_KEY:'mock'})
  const submit=()=>post('/transcribe',{clip:recording()})
  assert.equal((await submit()).status,422)
  assert.doesNotMatch(await (await submit()).text(),/private details/)
  const pending=submit()
  await ready.promise
  assert.equal((await submit()).status,429)
  await post('/lock',{})
  done.resolve(Response.json({text:'private speech'}))
  const result=await pending
  assert.equal(result.status,401)
  assert.doesNotMatch(await result.text(),/private speech/)
})

http('retired planning and stale song grants cannot spend even on an unlocked client',async t=>{
  let calls=0
  const {post}=await fixture(t,()=>{calls++},{OPENAI_API_KEY:'fake'})
  for(const action of ['start','plan','update','progress']) assert.equal((await post('/radio',{action})).status,410)
  for(const radioId of [null,randomUUID(),'']) assert.equal((await post('/song',song({radioId}))).status,410)
  assert.equal(calls,0)
})

http('streaming and saved audio share one submission, no partial guest or library access',async t=>{
  const bytes=mp3(15)
  let calls=0,controller
  const {post,get,list}=await fixture(t,(url,options)=>{
    calls++
    assert.match(url,/music\/detailed\/stream\?output_format=mp3_48000_192/)
    assert.equal(fixtureBrief(JSON.parse(options.body)).model_id,'music_v2_5')
    return new Response(new ReadableStream({start(c){controller=c;c.enqueue(bytes.subarray(0,60000))}}),
      {headers:{'content-type':'audio/mpeg','character-cost':'77'}})
  })
  for(const cut of [false,true]){
    const job=direct(cut?'Split Horizon':'Green River',{seconds:15,progressive:true}), id=job.requestId
    const url='/songs/'+id+'/audio'
    const pending=await (await post('/song',job)).json()
    assert.equal(pending.playable,true)
    assert.equal(pending.public,undefined)
    assert.equal((await post('/song',job)).status,202)
    assert.equal((await get(url,false)).status,404)
    assert.equal((await get('/s/'+id,false)).status,404)
    assert(!(await list()).some(item=>item.id===id))
    const live=await get(url)
    assert.equal(live.status,200)
    const body=live.arrayBuffer().catch(()=>null)
    controller.enqueue(bytes.subarray(60000,cut?-7:undefined))
    controller.close()
    const data=await body
    if (cut) {
      assert.equal((await get(url)).status,404)
      assert.equal((await get('/jobs/'+id)).status,502)
    } else {
      assert.deepEqual(Buffer.from(data),bytes)
      const saved=await (await get('/jobs/'+id)).json()
      assert.equal(saved.cost,77)
      assert.equal(saved.public,true)
      assert.equal((await get('/s/'+id,false)).status,200)
      const range=await get(url,false,{range:'bytes=50-89'})
      assert.equal(range.status,206)
      assert.deepEqual(Buffer.from(await range.arrayBuffer()),bytes.subarray(50,90))
    }
  }
  assert.equal(calls,2)
})

http('current constraints survive creative defaults and exact music serialization',async t=>{
  const defaults='Fictional orchard orchestra with tinkling glasses'
  const cases=[
    ['brshd snare, odd pulse','Brushed snare leads a lopsided five-beat groove.'],
    ['Snow behind glass','A frosted piano figure blurs into the sound of falling snow.'],
    ['Like the album "Amber Lagoon" with lead cello','Cello leads a hazy psychedelic instrumental with a distant echo.'],
    ['Sing about a harbor in Spanish','A lilting Spanish harbor song sung over mandolin.'],
    ['Slow and fierce','Slow cello melody over intense drum hits. No guitar. No vocals.'],
    ['Mist '.repeat(97)+'No guitar','A quiet, misty piano and bass duet. No guitar.'],
    ['','A plucked fiddle circles a brushed snare.']
  ]
  let index=0
  const sent=[]
  const {post,get}=await fixture(t,(url,opts)=>{
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')){
      assert(body.instructions.includes(defaults))
      assert.equal(JSON.parse(body.input).prompt,cases[index][0])
      const refs=index===2?['Amber Lagoon']:[]
      return answer(JSON.stringify({brief:cases[index][1],...titles(index),
        hasNamedReferences:!!refs.length,references:refs,lyricMode:index===3?'original':'none',lyrics:index===3?'Puerto de mi alma':''}))
    }
    if(url.endsWith('/generations'))return cover()
    sent.push(body)
    return audio(10)
  },{OPENAI_API_KEY:'mock',MUSIC_PREFERENCES:defaults})
  for(const [prompt,brief] of cases){
    const choices=index===4?{voice:'instrumental',pace:'slow',energy:'intense',instruments:'Lead cello, no guitar'}:
      index===6?{instruments:'Plucked fiddle'}:undefined
    const job=song({prompt,choices,public:false})
    const result=await (await post('/song',job)).json()
    assert.equal(result.refineFailed,false)
    assert(sent[index].prompt.includes(brief))
    if(choices)assert(sent[index].prompt.includes(choices.instruments))
    if(index===3)assert(sent[index].prompt.includes('Puerto de mi alma'))
    assert(!sent[index].prompt.includes('Amber Lagoon'))
    assert(!JSON.stringify([result,sent[index]]).includes(defaults))
    assert.equal((await get('/s/'+job.requestId,false)).status,404)
    index++
  }
  assert.equal(sent.length,cases.length)
})

http('Dynamic preserves negated choices, filters optional titles and logs a bounded reason on real conflicts',async t=>{
  const prompt='A mysterious midnight road trip through a desert. Follow the sweep of passing headlights with a wide, gritty beat, a bright electric piano riff and a short bridge. Let the ending hang for a breath and drop to a whisper. Keep the groove unhurried.'
  const choices={bass:'heavy',pace:'slow',energy:'intense',voice:'instrumental'}
  const brief='Slow piano ostinato. No vocal chops, no sung lines. Avoid a fast tempo.'
  const profile='Fictional orchard orchestra with crisp mallet percussion'
  const music=[]
  let images=0
  const warnings=t.mock.method(console,'warn',()=>{})
  const {post,get,list,restart}=await fixture(t,async(url,opts)=>{
    if (url.endsWith('subscription')) return Response.json({character_limit:2000,character_count:0})
    if (url.endsWith('/responses')) {
      const {revision}=JSON.parse(JSON.parse(opts.body).input)
      if (revision) return answer(JSON.stringify(revision.previous))
    }
    if (url.endsWith('/responses')) return answer(JSON.stringify({
      brief:music.length ? brief+' Add a fast tempo.' : brief,seconds:164,
      references:[],hasNamedReferences:false,lyrics:'',lyricMode:'none',
      title:music.length?'Across the Pass':'Low Beams',alternateTitle:'Fictional Orchard Orchestra'
    }))
    if (url.endsWith('/generations')) {images++;return cover()}
    music.push(fixtureBrief(JSON.parse(opts.body)))
    return audio(41)
  },{OPENAI_API_KEY:'fixture',MUSIC_PREFERENCES:profile},({request})=>music.length ? reviewAnswer([{section:0,target:'styles',reason:'contradiction',detail:'Respect the explicit sound request'}]) : reviewAnswer())
  const response=await post('/song',song({choices,prompt,seconds:'dynamic'}))
  assert.equal(response.headers.get('server-timing'),null)
  const result=await response.json()
  assert.equal(result.seconds,164)
  assert.equal(result.title,'Low Beams')
  assert(!JSON.stringify(result).includes(profile))
  const job=song({choices,prompt,seconds:'dynamic'})
  await terminal(await post('/song',job),'review-rejected')
  assert.deepEqual(music,[{with_timestamps:true,model_id:'music_v2_5',music_length_ms:164000,prompt:withDirection(choices,brief)}])
  assert.equal(images,1)
  const failures=warnings.mock.calls.filter(call=>call.arguments[0]==='Refinement failed')
  assert.equal(failures.length,1)
  for (const {arguments:[,fields]} of failures) {
    assert.deepEqual(fields,{reason:'review-rejected',stage:'review',elapsedMs:fields.elapsedMs})
    assert(fields.elapsedMs>=0 && fields.elapsedMs<=120000)
  }
  await restart()
  await terminal(await get('/jobs/'+job.requestId),'review-rejected')
  assert.deepEqual((await list()).map(s=>s.id),[result.id])
})

http('owner learning changes subsequent briefs, never leaks into shares and resets independently',async t=>{
  const music=[],drafts=[]
  const {post,get,restart,list}=await fixture(t,async(url,opts)=>{
    if (url.endsWith('subscription')) return Response.json({character_limit:2000,character_count:0})
    if (url.endsWith('/generations')) return new Response(null,{status:503})
    const body=fixtureBrief(JSON.parse(opts.body))
    if (url.endsWith('/responses')) {
      drafts.push(body)
      const chosen=JSON.parse(body.input).choices
      const brief=chosen?.voice==='chopped'?'Slow and bouncy with intense drums and clipped wordless vocal chops.':
        body.instructions.includes('Prefer light bass')?'Subtle bass and quiet swinging jazz. No vocals.':'Thick strings, brushed drums and mellow brass.'
      return answer(JSON.stringify({...titles(music.length),brief,seconds:146,hasNamedReferences:false,references:[],lyrics:'',lyricMode:'none'}))
    }
    music.push(body)
    return audio(11)
  },{OPENAI_API_KEY:'mock'})
  const job=song({prompt:'Dreamy Jazz',seconds:'dynamic'})
  const first=await (await post('/song',job)).json()
  assert.equal(first.refineFailed,false)
  const data={id:job.requestId,event:randomUUID(),slot:'morning',action:'replay',epoch:0}
  assert.equal((await post('/taste',data,false)).status,401)
  assert.equal((await post('/taste',{...data,action:'invalid'})).status,400)
  assert.equal((await post('/taste',data)).status,200)
  assert.equal((await (await post('/taste',data)).json()).metrics.replay,1)
  const update=await post('/taste',{action:'answer',epoch:0,event:randomUUID(),trait:'bass',value:'light'})
  assert.equal(update.status,200)
  await restart()
  assert.equal((await (await get('/library')).json()).learning.answers.bass,'light')
  await post('/share',{id:data.id,public:true})
  const shared=await (await get('/s/'+data.id,false)).text()
  assert.doesNotMatch(shared,/morning|replay|learning|Dreamy Jazz|metrics/)
  await post('/song',song({prompt:'Quiet instrumental'}))
  assert.match(music[1].prompt,/Subtle bass/)
  assert.match(drafts[1].instructions,/Optional colors: Jazz/)
  assert.doesNotMatch(JSON.stringify(drafts[1]),/morning|metrics|replay|Dreamy Jazz/)
  const choices={bass:'heavy',groove:'bouncy',pace:'slow',energy:'intense',voice:'chopped',texture:'distortion'}
  const result=await (await post('/song',song({prompt:'Wordless vocal chops only',choices,seconds:'dynamic'}))).json()
  assert.equal(result.refineFailed,false)
  assert.equal(music.length,3)
  assert.equal(music[2].music_length_ms,146000)
  assert.match(music[2].prompt,/springy syncopation.*prominent low end.*unhurried tempo.*powerful attack.*vocal chops without words.*distortion/)
  assert.doesNotMatch(music[2].prompt,/Lyrics:/)
  await post('/rate',{id:data.id,rating:'like'})
  await post('/taste',{action:'reset',event:randomUUID()})
  assert.equal((await list()).find(s=>s.id===data.id).rating,'like')
  assert.deepEqual((await (await get('/library')).json()).learning.answers,{})
})

function ideaText(prompt) { return JSON.stringify({prompt,choices:{groove:'bouncy',bass:'heavy',pace:'slow',energy:'intense',voice:'instrumental'}}) }

http('serialize lyrical chops, backing cuts and explicit exceptions without extra calls',async t=>{
  const hook='[Verse 1]\nBright lines on my street\n[Hook]\nOn the wire\n[Verse 2]\nThe door turns to gold\n[Hook]\nOn the wire'
  const cases=[
    ['Chopped vocals over a bouncing beat','chopped',hook],
    ['Wordless vocal chops behind sung verses','sung',hook],
    ['No words, only chopped vocal textures','chopped',''],
    ['Absolutely no vocals','instrumental',''],
    ['Lyrics:\nΣτη στροφή\nτου δρόμου','chopped','Στη στροφή\nτου δρόμου'],
    ['I do not care what the lyrics say','chopped',hook],
    ['Three second voice cut','chopped','Left right',3],
    ['Loop just one line','chopped','Keep it moving'],
    ['Desert night','chopped',null]
  ]
  const submitted=[]
  let calls=0,images=0
  const {post}=await fixture(t,(url,opts)=>{
    if(url.endsWith('/subscription'))return Response.json({character_limit:10000,character_count:0})
    if(url.endsWith('/generations')) {images++;return cover()}
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')) {
      calls++
      const {prompt}=JSON.parse(body.input)
      const [,,lyrics]=cases.find(c=>c[0]===prompt)
      if (lyrics===null) return new Response(null,{status:503})
      const brief=prompt.includes('no vocals') ? 'Slap bass in a quiet instrumental trio.' : 'Crisp rhythmic voice cuts with shifting drum fills.'
      return answer(JSON.stringify({...titles(submitted.length),brief,lyrics,lyricMode:lyrics?prompt.startsWith('Lyrics:')?'supplied':'original':'none',references:[],hasNamedReferences:false}))
    }
    submitted.push(body)
    return audio(2)
  },{OPENAI_API_KEY:'mock'})
  for (const [prompt,voice,lyrics,seconds=120] of cases) {
    const response=await post('/song',song({prompt,choices:{voice},seconds}))
    if (lyrics===null) {
      await terminal(response,'provider')
      continue
    }
    assert.equal((await response.json()).refineFailed,false,prompt)
    const outgoing=submitted.at(-1)
    assert.equal(outgoing.music_length_ms,seconds*1000)
    assert.equal(outgoing.prompt.split('\n\nLyrics:\n')[1] || '',lyrics || '')
    if (prompt.includes('no vocals')) assert.match(outgoing.prompt,/voice: instrumental/)
    else if (voice==='chopped' && lyrics!=='') assert.match(outgoing.prompt,/rhythmic vocal chops/)
  }
  assert.equal(calls,cases.length+1)
  assert.equal(submitted.length,cases.length-1)
  assert.equal(images,submitted.length)
})

http('vocal placement preserves full lyrics while true instrumental requests exclude voices',async t=>{
  const lyrics='[Verse]\nDown by the lake\n[Chorus]\nWait for the wake'
  const brief='Chop the syllables of the singing softly inside the instrumental mix with a wordless choir.'
  const tracks=[]
  let images=0
  const {post}=await fixture(t,(url,opts)=>{
    if(url.endsWith('subscription'))return Response.json({character_limit:10000,character_count:0})
    if(url.endsWith('/generations')) {images++;return cover()}
    const body=fixtureBrief(JSON.parse(opts.body))
    if(url.endsWith('/responses')) {
      const {prompt}=JSON.parse(body.input)
      return answer(JSON.stringify({...titles(tracks.length),brief,lyrics,lyricMode:prompt.includes('Lyrics:')?'supplied':'original',references:[],hasNamedReferences:false}))
    }
    tracks.push(body)
    return audio(11)
  },{OPENAI_API_KEY:'mock'},({request})=>['Instrumental only','No vocals'].includes(request) ? reviewAnswer([{section:0,target:'styles',reason:'contradiction',detail:'Respect the explicit sound request'}]) : reviewAnswer())
  for (const choices of [undefined,{voice:'chopped'}]) {
    for (const prompt of ['Keep the sung verses nestled inside an instrumental mix','Process the vocals over instrumental backing',
      'After an instrumental intro, sing with a wordless choir. Lyrics:\n'+lyrics,'Instrumental only','No vocals']) {
      const response=await post('/song',song({choices,prompt,seconds:120}))
      if (['Instrumental only','No vocals'].includes(prompt)) {
        if (choices) assert.equal(response.status,400)
        else await terminal(response,'review-rejected')
        continue
      }
      assert.equal((await response.json()).refineFailed,false,prompt)
      const outgoing=tracks.at(-1).prompt
      assert(outgoing.endsWith(brief+'\n\nLyrics:\n'+lyrics))
      if (choices) assert.match(outgoing,/rhythmic vocal chops/)
    }
  }
  assert.equal(tracks.length,6)
  assert.equal(images,tracks.length)
})

http('new links survive restart and revocation wins over delayed art and retries',async t=>{
  const art=Promise.withResolvers()
  let calls=0,drafts=0
  const {post,get,list,restart}=await fixture(t,async url=>{
    calls++
    if (url.endsWith('/responses')) return answer(JSON.stringify({...titles(drafts++),brief:'Slow strings over soft drums.',lyricMode:'none',lyrics:'',hasNamedReferences:false,references:[]}))
    if (url.endsWith('/generations')) {await art.promise;return cover()}
    return audio(7)
  },{OPENAI_API_KEY:'mock'})
  for (const path of ['/refine','/song']) for (const value of [null,'false',0,1,[],{}]) {
    assert.equal((await post(path,song({public:value}))).status,400)
  }
  assert.equal(calls,0)
  const job=song()
  const saved=await (await post('/song',job)).json()
  const id=job.requestId
  assert.equal(saved.public,true)
  assert.equal(saved.coverPending,true)
  const page=await get('/s/'+id,false)
  assert.equal(page.status,200)
  assert.doesNotMatch(await page.text(),/private amber keys|Slow strings|credits|rating/i)
  assert.equal((await post('/share',{id,public:false})).status,200)
  art.resolve()
  for(let i=0;i<50 && !(await list())[0].cover;i++) await new Promise(r=>setTimeout(r,10))
  const hidden=song({public:false})
  const {token}=await (await post('/refine',hidden)).json()
  assert.ok(token)
  hidden.preview=token
  for (const value of [undefined,true]) assert.equal((await post('/song',{...hidden,public:value})).status,409)
  assert.equal((await (await post('/song',hidden)).json()).public,false)
  const shared=await (await post('/song',song({public:true}))).json()
  await restart()
  assert.equal((await post('/song',job)).status,409)
  const library=await list()
  assert.equal(library.find(item=>item.id===id).cover,true)
  for (const key of [id,hidden.requestId]) {
    assert.equal(library.find(item=>item.id===key).public,false)
    for (const path of ['/s/'+key,'/songs/'+key+'/cover','/songs/'+key+'/audio']) {
      assert.equal((await get(path,false,{range:'bytes=0-1'})).status,404)
    }
  }
  assert.equal((await get('/s/'+shared.id,false)).status,200)
})

http('direct briefs reach music unchanged, keep a separate public title and use only the image provider for art',async t=>{
  const tracks=[],images=[],unexpected=[]
  const {post,get,list,restart}=await fixture(t,async(url,options)=>{
    if(url.endsWith('/generations')) {images.push(fixtureBrief(JSON.parse(options.body)));return cover()}
    if(url.includes('/music')) {tracks.push(fixtureBrief(JSON.parse(options.body)));return audio(41)}
    unexpected.push(url)
    throw new Error()
  },{OPENAI_API_KEY:'mock',MUSIC_PREFERENCES:'Synthetic preference sentinel'})
  assert.equal((await (await get('/session')).json()).directBrief,true)
  assert.equal((await (await get('/session',false)).json()).directBrief,undefined)
  const text='Title: "Private specimen"\r\n\r\n'+('Clipped keys,  muted drums.\n'.repeat(22))+'Lyrics:\nCafé au lait\n   Second line.'
  const job=song({enhance:false,title:'  Tide & Glass  ',prompt:' \n'+text+'\t ',slot:'afternoon',seconds:600})
  const id=job.requestId
  assert.equal((await post('/song',job,false)).status,401)
  const saved=await (await post('/song',job)).json()
  assert.equal(saved.public,true)
  assert.equal(saved.prompt,text)
  assert.equal(saved.refinedPrompt,null)
  assert.equal(saved.refineFailed,false)
  assert.equal(saved.durationFallback,false)
  assert.equal(saved.enhance,false)
  assert.equal(saved.cost,41)
  assert.equal(saved.title,'Tide & Glass')
  assert.equal(tracks.length,1)
  assert.deepEqual(Buffer.from(tracks[0].prompt),Buffer.from(text))
  assert.equal(tracks[0].music_length_ms,600000)
  assert.equal(tracks[0].model_id,'music_v2_5')
  assert.equal(images.length,1)
  assert.doesNotMatch(images[0].prompt,/Second line|preference sentinel/)
  const page=await get('/s/'+id,false)
  assert.equal(page.status,200)
  assert.match(await page.clone().text(),/<h1>Tide &amp; Glass<\/h1>/)
  assert.doesNotMatch(await page.text(),/Private specimen|Clipped keys|Second line|preference sentinel/i)
  for(let i=0;i<30 && !(await list())[0].cover;i++) await new Promise(r=>setTimeout(r,10))
  await restart()
  assert.equal((await list())[0].cover,true)
  assert.equal((await list())[0].title,'Tide & Glass')
  assert.equal((await (await get('/jobs/'+id)).json()).prompt,text)
  assert.equal((await post('/song',job)).status,409)
  assert.equal(tracks.length,1)
  assert.deepEqual(unexpected,[])
})

http('direct validation rejects conflicts before provider work or reservation, normal true and omitted still refine',async t=>{
  const calls=[]
  let drafts=0
  const brief='Dry percussion and an organ figure.'
  const {post}=await fixture(t,async(url,options)=>{
    if(url.endsWith('/responses')){
      calls.push('refine')
      return answer(JSON.stringify({...titles(drafts++),brief,hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''}))
    }
    if(url.endsWith('/generations')) {calls.push('art');return cover()}
    calls.push(fixtureBrief(JSON.parse(options.body)).prompt)
    return audio(2)
  },{OPENAI_API_KEY:'mock'})
  const job=song({enhance:false,title:'Half Moon'})
  for(const enhance of [null,0,'false',{},[]]) for(const path of ['/song','/refine']) {
    assert.equal((await post(path,{...job,enhance})).status,400)
  }
  assert.equal((await post('/refine',job)).status,400)
  for(const conflict of [{seconds:'dynamic'},{seconds:2},{seconds:3.5},{seconds:601},{seconds:'15'},
    {slot:'other'},{progressive:0},{public:'true'},{requestId:'wrong'},{prompt:null},{prompt:'  \n '},
    {prompt:'q'.repeat(4101)},{photo:null},{choices:{}},{preview:''},{resolvedSeconds:null}]){
    assert.equal((await post('/song',{...job,...conflict})).status,400)
  }
  assert.deepEqual(calls,[])
  for (const enhance of [true,undefined]) {
    const input=song({enhance,prompt:'Add dry percussion'})
    if (enhance) input.preview=(await (await post('/refine',input)).json()).token
    const track=await (await post('/song',input)).json()
    assert.equal(track.refinedPrompt,brief)
    assert.equal(track.refineFailed,false)
  }
  assert.deepEqual(calls,['refine',brief,'art','refine',brief,'art'])
  assert.equal((await post('/song',job)).status,200)
})

http('direct streaming without OpenAI recovers by ID after losing the submit response and never retries a refusal',async t=>{
  const tracks=[]
  const {post,get}=await fixture(t,async(url,options)=>{
    tracks.push(fixtureBrief(JSON.parse(options.body)))
    if (tracks.length===1) return new Response(mp3(15),{headers:{'content-type':'audio/mpeg','character-cost':'21'}})
    return Response.json({detail:{code:'bad_prompt',message:'private response'}},{status:400})
  })
  const job=song({enhance:false,title:'Signal Lost',prompt:'Z'.repeat(4100),seconds:15,public:false,progressive:true})
  const id=job.requestId
  await (await post('/song',job)).body.cancel()
  let response
  for(let i=0;i<30;i++) {
    response=await get('/jobs/'+id)
    if(response.status!==202) break
    await new Promise(r=>setTimeout(r,10))
  }
  assert.equal(response.status,200)
  const saved=await response.json()
  assert.equal(saved.refineFailed,false)
  assert.equal(saved.title,'Signal Lost')
  assert.equal(saved.cost,21)
  assert.equal(saved.public,false)
  assert.equal(tracks[0].prompt,job.prompt)
  assert.equal((await get('/songs/'+id+'/audio',false)).status,404)
  assert.equal((await get('/songs/'+id+'/audio',true,{range:'bytes=0-19'})).status,206)
  assert.equal((await post('/song',job)).status,409)
  const failed=song({enhance:false,title:'Second Wave',seconds:3})
  const result=await post('/song',failed)
  assert.equal(result.status,502)
  const data=await result.json()
  assert.equal(data.refineFailed,false)
  assert.equal(data.code,'bad_prompt')
  assert.doesNotMatch(JSON.stringify(data),/private response/)
  assert.equal((await post('/song',failed)).status,409)
  assert.equal(tracks.length,2)
})

http('explicit title validation and preview binding protect pending and saved titles before spending',async t=>{
  let drafts=0,tracks=0
  const started=Promise.withResolvers(),resume=Promise.withResolvers()
  const {post,get,list}=await fixture(t,async url=>{
    if(url.endsWith('/responses')){
      drafts++
      started.resolve()
      await resume.promise
      return answer(JSON.stringify({...titles(),brief:'Gentle piano and bells.',hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''}))
    }
    if(url.endsWith('/generations')) return cover()
    tracks++
    return audio(3)
  },{OPENAI_API_KEY:'mock'})
  assert.equal((await (await get('/session')).json()).explicitTitle,true)
  assert.equal((await (await get('/session',false)).json()).explicitTitle,undefined)
  assert.equal((await post('/song',song({enhance:false}))).status,400)
  for(const title of [null,[],42,' ','<>','A\nB','\u202eDanger','Recording ７','recording-98','www.example.com','n'.repeat(73)]) {
    for(const path of ['/song','/refine']) assert.equal((await post(path,song({title}))).status,400)
  }
  assert.deepEqual([drafts,tracks],[0,0])
  const input=song({title:'  Painted   Rain ',public:false})
  const other=song({title:'painted-rain',enhance:false})
  const pending=post('/refine',input)
  await started.promise
  try { assert.equal((await post('/song',other)).status,409) }
  finally { resume.resolve() }
  const plan=await (await pending).json()
  assert.equal(plan.title,'Painted   Rain')
  assert.equal((await post('/song',other)).status,409)
  for(const title of [undefined,'Painted Rain','Replacement']) {
    assert.equal((await post('/song',{...input,preview:plan.token,title})).status,409)
  }
  assert.deepEqual([drafts,tracks],[1,0])
  const saved=await (await post('/song',{...input,preview:plan.token,title:plan.title})).json()
  assert.equal(saved.title,plan.title)
  assert.equal((await list())[0].title,plan.title)
  assert.equal((await get('/s/'+saved.id,false)).status,404)
  for (const path of ['/song','/refine']) {
    const conflict=await post(path,song({title:other.title}))
    assert.equal(conflict.status,409)
    assert.match((await conflict.json()).error,/Title already/)
  }
  assert.deepEqual([drafts,tracks],[1,1])
  const title='A'.repeat(72)
  assert.equal((await (await post('/song',song({title}))).json()).title,title)
  assert.deepEqual([drafts,tracks],[2,2])
})

http('unreadable title history stops review and submission without a provider call',async t=>{
  let calls=0
  const {dir,post}=await fixture(t,async()=>{calls++;throw Error()},{OPENAI_API_KEY:'mock'})
  const path=join(dir,randomUUID())
  mkdirSync(path)
  writeFileSync(join(path,'song.json'),'{broken fixture')
  for(const route of ['/refine','/song']) {
    const response=await post(route,song({title:'Winter Window'}))
    assert.equal(response.status,507)
    assert.deepEqual(await response.json(),{failed:true,error:'Library storage unavailable. Nothing submitted.'})
  }
  assert.equal(calls,0)
})

http('detailed streams persist only timed performance words and honor guest revocation even for the owner',async t=>{
  const bytes=mp3(3)
  const timed=[{word:'Café',start_ms:200,end_ms:600},{word:'lights',start_ms:850,end_ms:1300}]
  const submissions=[]
  const {post,get,list,restart}=await fixture(t,async(url,opt)=>{
    if(url.endsWith('/responses')) return answer(JSON.stringify({...titles(),brief:'A heavy pulse and low singing.',lyricMode:'original',
      lyrics:'Different draft',hasNamedReferences:false,references:[]}))
    if(url.endsWith('/generations')) return cover()
    assert.match(url,/music\/detailed\/stream\?output_format=mp3_48000_192/)
    const input=fixtureBrief(JSON.parse(opt.body))
    assert.equal(input.with_timestamps,true)
    submissions.push(input.prompt)
    const invalid=submissions.length>2
    const event=(name,data)=>'event: '+name+'\r\ndata: '+JSON.stringify(data)+'\r\n\r\n'
    const body=Buffer.from(': keepalive\r\n\r\n'+event('composition_plan',{words_timestamps:timed,private:'confidentialSentinel'})+
      event('song_metadata',{title:'Not a title'})+[0,1].map(i=>event('audio_chunk',{
        audio_base64:bytes.subarray(i*36000,(i+1)*36000).toString('base64'),
        words_timestamps:[{...timed[i],secret:'confidentialSentinel',...(invalid && {word:'<script>'})}]
      })).join('')+event('complete',{}))
    return new Response(new ReadableStream({start(c){
      for(let i=0;i<body.length;i+=37) c.enqueue(body.subarray(i,i+37))
      c.close()
    }}),{headers:{'content-type':'text/event-stream; charset=utf-8','character-cost':'12'}})
  },{OPENAI_API_KEY:'mock'})
  for(const [i,title] of ['Last Light','Evening Tide','Final Cut'].entries()){
    const input=song({prompt:'Sing a song about dusk',title,enhance:i===1,seconds:3})
    const link='/s/'+input.requestId
    const saved=await (await post('/song',input)).json()
    assert.equal(saved.cost,12)
    assert.equal(saved.title,title)
    assert.deepEqual(saved.lyrics,i===2?undefined:timed)
    assert.deepEqual(Buffer.from(await (await get('/songs/'+saved.id+'/audio',false)).arrayBuffer()),bytes)
    assert.equal((await post('/song',input)).status,409)
    await restart()
    assert.deepEqual((await list()).find(s=>s.id===saved.id).lyrics,saved.lyrics)
    const html=await (await get(link,false)).text()
    assert.doesNotMatch(html,/Café|confidentialSentinel|Different draft|Sing a song|Not a title|start_ms/)
    const response=await get(link+'/lyrics',false)
    if(i===2) assert.equal(response.status,404)
    else assert.deepEqual(await response.json(),timed)
    await post('/share',{id:saved.id,public:false})
    for(const owner of [false,true]) assert.equal((await get(link+'/lyrics',owner)).status,404)
  }
  assert.deepEqual(submissions,['Sing a song about dusk','A heavy pulse and low singing.\n\nLyrics:\nDifferent draft','Sing a song about dusk'])
})

http('seeded plans survive restart, exact and edited reuses spend once and stay private',async t=>{
  const sent=[],ai=[]
  const job=song({seconds:'dynamic',title:'Last Ferry',prompt:'Sung test fixture',choices:{bass:'heavy'}})
  const {dir,post,get,list,restart}=await fixture(t,async(url,opts)=>{
    const input=JSON.parse(opts.body)
    if(url.endsWith('/responses')) {
      ai.push(input.text.format.name)
      return answer(JSON.stringify(ai.length===1 ?
        {...titles(),brief:'Dry drums. Airy strings. No brass.',positive:['Dry drums.','Airy strings.','Sung lead'],negative:['brass'],seconds:137,lyricMode:'original',
          lyrics:'[A]\nFixture one\n[B]\nFixture two',hasNamedReferences:false,references:[]} :
        {index:1,value:'Muted strings.'}))
    }
    if(url.endsWith('/generations')) return cover()
    assert.match(url,/music\/detailed\/stream\?output_format=mp3_48000_192$/)
    sent.push(input)
    return new Response(mp3(137),{headers:{'content-type':'audio/mpeg','character-cost':'42','song-id':'private-id'}})
  },{OPENAI_API_KEY:'fixture'})
  const setPreference=feel=>writeFileSync(join(dir,'taste.json'),JSON.stringify({revision:1,epoch:0,songs:{},answers:{feel,bass:'light'}}))
  setPreference('balanced')
  await restart()
  const file=id=>join(dir,id,'recipe.json')
  const read=id=>JSON.parse(readFileSync(file(id),'utf8'))
  const first=await (await post('/song',job)).json()
  assert.equal(first.cost,42)
  const frozen=read(first.id)
  assert.equal(frozen.version,2)
  assert.equal(frozen.format,'mp3_48000_192')
  assert.deepEqual(frozen.choices,job.choices)
  assert.deepEqual(frozen.payload,sent[0])
  assert.equal(readFileSync(join(dir,first.id,'provider-id'),'utf8'),'private-id')
  assert(!JSON.stringify(frozen).includes('private amber'))
  const {seed,composition_plan:{chunks}}=sent[0]
  assert(Number.isInteger(seed) && seed>=0 && seed<2**31)
  assert.deepEqual(chunks.map(c=>c.text),['[A]\nFixture one','[B]\nFixture two'])
  assert(chunks.every(c=>c.duration_ms===68500 && c.context_adherence==='high' && c.negative_styles[0]==='brass'))
  await restart()
  setPreference('heavy')
  await restart()
  const original=await (await get('/songs/'+first.id+'/generation')).json()
  assert.equal(original.hints.feel,'balanced')
  assert.equal(original.hints.bass,undefined)
  assert.equal(original.mode,'dynamic')
  assert.equal(original.seconds,137)
  assert.equal((await list())[0].reusable,true)
  for (const response of [JSON.stringify(await list()),await (await get('/s/'+first.id,false)).text()]) {
    assert.doesNotMatch(response,/composition_plan|private-id|"seed"|recipe.json/)
  }
  assert.equal((await get('/songs/'+first.id+'/recipe.json',false)).status,404)
  const repeat=(fields={})=>({requestId:randomUUID(),reuse:{id:first.id,fresh:false,tweak:'',...fields}})
  const same=repeat()
  assert.equal((await post('/song',same,false)).status,401)
  assert.equal((await post('/song',same)).status,200)
  assert.equal((await post('/song',same)).status,409)
  assert.deepEqual(sent[1],sent[0])
  assert.equal(read(same.requestId).parent,first.id)
  assert.equal((await list())[0].title,'Last Ferry · Take 2')
  assert.equal((await post('/song',repeat({fresh:true}))).status,200)
  assert.notEqual(sent[2].seed,seed)
  assert.deepEqual({...sent[2],seed},sent[0])
  assert.deepEqual(ai,['music_brief'])
  const edit=repeat({tweak:'Mute strings'})
  assert.equal((await post('/song',edit)).status,200)
  const expected=structuredClone(sent[0])
  for (const c of expected.composition_plan.chunks) c.positive_styles[1]='Muted strings.'
  assert.deepEqual(sent[3],expected)
  assert.deepEqual(ai,['music_brief','style_change'])
  assert.equal(read(edit.requestId).changes[0].tweak,'Mute strings')
  assert.equal((await list())[0].title,'Last Ferry · Take 4')
  assert.equal((await post('/share',{id:first.id,public:false})).status,200)
  const safe=await (await post('/song',repeat({tweak:'Mute strings'}))).json()
  assert.equal(safe.public,true)
  assert.equal(safe.title,'Another Turn · Take 2')
  assert.doesNotMatch(await (await get('/s/'+safe.id,false)).text(),/Last Ferry|Mute strings/)
  assert.deepEqual(read(first.id),frozen)
  const generation=async id=>(await get('/songs/'+id+'/generation')).json()
  for (const [i,id] of [[0,first.id],[1,same.requestId],[3,edit.requestId]]) {
    const settings=await generation(id)
    assert.equal(settings.path,i?'reuse':'enhanced')
    assert.deepEqual(settings.music,{query:{output_format:'mp3_48000_192'},body:sent[i]})
    assert.equal((await get('/songs/'+id+'/generation',false)).status,404)
    assert.doesNotMatch(JSON.stringify(settings),/private-id|Bearer|api-key|cookie/)
    if (i===3) assert.equal(settings.edits[0].tweak,'Mute strings')
  }
  rmSync(join(dir,first.id,'generation.json'))
  const legacy=await generation(first.id)
  assert.equal(legacy.legacy,true)
  assert.equal(legacy.decision,undefined)
  assert.deepEqual(legacy.music.body,sent[0])
  assert.equal((await post('/song',repeat({seed:1}))).status,400)
  assert.equal((await post('/song',{...repeat(),prompt:'unexpected'})).status,400)
  frozen.payload.composition_plan.chunks[0].duration_ms=123
  writeFileSync(file(first.id),JSON.stringify(frozen))
  assert.equal((await post('/song',repeat())).status,422)
  assert.equal(sent.length,5)
})

http('malformed sections stop before spend and interrupted submission keeps its reservation',async t=>{
  let calls=0
  const {dir,post,restart,list}=await fixture(t,async(url,opts)=>{
    if (url.endsWith('/responses')) {
      const {prompt}=JSON.parse(JSON.parse(opts.body).input)
      const lyrics=prompt.split('Lyrics:\n')[1] || ''
      return answer(JSON.stringify({...titles(),brief:'Dry drums and quiet piano.',hasNamedReferences:false,
        references:[],lyricMode:lyrics?'supplied':'none',lyrics}))
    }
    calls++
    return new Response(null,{status:503})
  },{OPENAI_API_KEY:'mock'})
  const broken=song({seconds:3,prompt:'Lyrics:\n[A]\nfirst\n[B]\nsecond'})
  const rejected=await post('/song',broken)
  assert.equal(rejected.status,422)
  assert.match((await rejected.json()).error,/arrangement/)
  assert.equal(calls,0)
  const request=song()
  assert.equal((await post('/song',request)).status,502)
  assert.equal(calls,1)
  assert.deepEqual(readdirSync(join(dir,request.requestId)).sort(),['generation.json','recipe.json'])
  await restart()
  assert.deepEqual(await list(),[])
  assert.equal((await post('/song',request)).status,409)
  assert.equal(calls,1)
})

http('interrupted seeded audio keeps a private provider reference without publishing partial bytes or retrying',async t=>{
  let calls=0
  const {dir,post,get,list}=await fixture(t,async url=>{
    if (url.endsWith('/responses')) return answer(JSON.stringify({...titles(),brief:'Quiet piano and bells.',
      hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''}))
    calls++
    return new Response(mp3(30).subarray(0,-1),{headers:{'content-type':'audio/mpeg','song-id':'safe-private-reference'}})
  },{OPENAI_API_KEY:'mock'})
  const input=song({seconds:30})
  const result=await post('/song',input)
  assert.equal(result.status,502)
  assert.match((await result.json()).error,/incomplete.*credits/)
  assert.equal(readFileSync(join(dir,input.requestId,'provider-id'),'utf8'),'safe-private-reference')
  assert.equal((await get('/songs/'+input.requestId+'/audio',false)).status,404)
  assert.equal((await list()).length,0)
  assert.equal((await post('/song',input)).status,409)
  assert.equal(calls,1)
})

http('legacy generated drafts are derived on read, without changing storage or revealing directions',async t=>{
  const {dir,post,get}=await fixture(t,async()=>audio(30))
  const input=direct('Winter Garden',{seconds:30,prompt:'Test mood'})
  const saved=await (await post('/song',input)).json()
  const file=join(dir,saved.id,'song.json')
  const old=JSON.stringify({...saved,enhance:undefined,public:true,refineFailed:false,refinedPrompt:'Private sentinel\n\nLyrics:\n[Verse]\nOne line\nAnother line'})
  writeFileSync(file,old)
  const link='/s/'+saved.id+'/lyrics'
  assert.deepEqual(await (await get(link,false)).json(),{draft:'One line\nAnother line'})
  assert.equal(readFileSync(file,'utf8'),old)
  await post('/share',{id:saved.id,public:false})
  assert.equal((await get(link,false)).status,404)
  assert(!readFileSync(file,'utf8').includes('lyricDraft'))
})

http('owner profile preview, read and apply enforce privacy, revisions and persistent idempotency',async t=>{
  const {post,get,restart}=await fixture(t,assert.fail)
  const body={action:'preview',event:randomUUID(),revision:0,entries:[{trait:'feel',value:'light',slot:'morning',tentative:true}]}
  assert.equal((await get('/taste',false)).status,404)
  assert.equal((await post('/taste',body,false)).status,401)
  assert.equal((await post('/taste',{...body,entries:[{...body.entries[0],text:'sentinel'}]})).status,400)
  const preview=await (await post('/taste',body)).json()
  assert.equal(preview.profile.entries[0].source,'chat')
  assert.equal((await (await get('/taste')).json()).revision,0)
  body.action='apply'
  const saved=await (await post('/taste',body)).json()
  assert.equal(saved.revision,1)
  await restart()
  assert.deepEqual(await (await post('/taste',body)).json(),saved)
  assert.equal((await post('/taste',{...body,event:randomUUID()})).status,409)
  assert.equal((await (await get('/taste')).json()).revision,1)
})

http('targeted plan repair identifies the section without copying rejected content or dispatching twice',async t=>{
  const {prompt,sections}=await import('../scripts/producer-fixture.mjs')
  const warnings=t.mock.method(console,'warn',()=>{})
  const instructions=[]
  let dispatches=0
  const {post}=await fixture(t,async(url,options)=>{
    if (url.endsWith('/subscription')) return Response.json({character_limit:5000,character_count:0})
    if (url.endsWith('/generations')) return cover()
    if (url.endsWith('/responses')) {
      instructions.push(JSON.parse(options.body).instructions)
      const parts=structuredClone(sections)
      if (instructions.length===1) Object.assign(parts[1],{bars:9,name:'Verse',positive:['English female rap','private sentinel']})
      return answer(JSON.stringify({...titles(),seconds:108,brief:'Piano opens against a close rainfall texture.',
        references:[],hasNamedReferences:false,positive:[],negative:[],lyricMode:'original',sections:parts}))
    }
    dispatches++
    return audio(41)
  },{OPENAI_API_KEY:'mock'})
  const invalid=await post('/song',song({prompt:prompt.replace('17–24','16–24'),seconds:'dynamic'}))
  await terminal(invalid,'input')
  assert.equal(instructions.length,0)
  const job=await post('/song',song({prompt,seconds:'dynamic'}))
  assert.equal(job.status,200)
  assert.equal(dispatches,1)
  assert.equal(instructions.length,2)
  assert.match(instructions[1],/bar-count in section 2/)
  const logs=warnings.mock.calls.map(c=>c.arguments)
  assert.doesNotMatch(JSON.stringify([logs,instructions]),/private sentinel|rainfall texture/)
  assert(logs.some(([,d])=>d?.phase==='compile' && d.rule==='bar-count' && d.section===2))
})
