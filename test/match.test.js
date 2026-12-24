import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {station} from '../server.js'
import {mp3} from '../scripts/recording.mjs'
import {readChoices} from '../public/choices.js'

const start=(previous=null)=>({action:'start',id:randomUUID(),previous})
const clip=(cost=206)=>new Response(mp3(15),{headers:{'content-type':'audio/mpeg',...(cost && {'character-cost':String(cost)})}})
async function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'match-test-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const password='isolated-quiz-password'
  const env={RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',RADIO_DATA_DIR:root}
  const calls=[]
  const provider={remaining:5000,music:()=>clip()}
  const request=async(url,options)=>{
    if (url.endsWith('/subscription')) return Response.json({character_count:0,character_limit:provider.remaining})
    calls.push({url,body:JSON.parse(options.body)})
    return provider.music(calls.length)
  }
  let handler,owner={}
  async function send(url,body,headers=owner,method=body?'POST':'GET') {
    const req=Object.assign(body?[Buffer.from(JSON.stringify(body))]:[],{url,method,
      headers:{host:'quiz.test',origin:'https://quiz.test','content-type':'application/json',...headers}})
    const out=new Headers()
    let response
    await handler(req,{
      setHeader:(k,v)=>out.set(k,v),
      writeHead(status,values) {
        for (const [k,v] of Object.entries(values)) out.set(k,v)
        response={status,headers:out}
      },
      end(data){response.body=Buffer.isBuffer(data)?data:data && JSON.parse(data)}
    })
    return response
  }
  async function restart() {
    handler=station(env,request).listeners('request')[0]
    const login=await send('/unlock',{password})
    owner={cookie:login.headers.get('set-cookie').split(';')[0],'x-radio-session':login.body.session}
  }
  const get=async()=> (await send('/match')).body.round
  const command=data=>send('/match',data)
  async function wait(status) {
    for(let i=0;i<500;i++) {
      const round=await get()
      if (round.status===status && !round.finishing) return round
      await delay(10)
    }
    assert.fail('Round never reached '+status)
  }
  await restart()
  return {root,send,get,command,wait,restart,calls,provider,headers:()=>owner}
}

test('one explicit serial round, immediate first pair, private ranges and correct receipts after restart',async t=>{
  const {send,get,command,wait,restart,calls,provider,headers}=await fixture(t)
  const job=start(),id=job.id
  const url='/match/'+id+'/0'
  assert.equal(await get(),null)
  assert.equal((await send('/match',job,{})).status,401)
  assert.equal((await send('/match',job,{...headers(),origin:'https://elsewhere.test'})).status,403)
  assert.equal((await command({...job,previous:undefined})).status,409)
  assert.equal(calls.length,0)
  const pending=Promise.withResolvers(),ready=Promise.withResolvers()
  provider.music=i=>{
    if (i===3) { ready.resolve();return pending.promise }
    return clip(i===4?null:206)
  }
  assert.equal((await command(job)).body.round.status,'working')
  assert.equal((await command(job)).body.round.id,id)
  assert.equal((await command(start())).status,409)
  assert.equal((await command({action:'pick',id,revision:0,pick:1})).status,409)
  await ready.promise
  assert.equal(calls.length,3)
  assert.equal((await get()).clips.filter(Boolean).length,2)
  const pick={action:'pick',id,revision:0,pick:1,slot:'morning'}
  assert.deepEqual((await command(pick)).body.round.picks,[1])
  assert.equal((await command(pick)).status,409)
  assert.equal((await command({...pick,revision:1})).status,409)
  assert.equal((await send('/song',{prompt:'bass',seconds:15,requestId:randomUUID()})).status,409)
  assert.equal((await send(url)).status,200)
  pending.resolve(clip(207))
  const round=await wait('ready')
  assert.deepEqual(round.clips.map(c=>c.cost),[206,206,207,null])
  assert.equal(round.favorite,null)
  assert.equal(round.summary,'')
  assert.equal(calls.length,4)
  for (const {url,body} of calls) {
    assert.match(url,/music\/stream\?output_format=mp3_48000_192/)
    assert.equal(body.music_length_ms,15000)
    assert.equal(body.model_id,'music_v2_5')
    assert.ok(body.prompt.split('Lyrics:\n')[1].split('\n').length>=2)
  }
  assert.equal(new Set(calls.map(c=>c.body.prompt)).size,4)
  await restart()
  assert.deepEqual(await get(),round)
  assert.equal((await command(job)).body.round.status,'ready')
  assert.equal((await command({action:'resume',id,revision:1})).status,409)
  for (const path of ['/match',url,'/s/'+id,'/songs/'+id+'/audio']) {
    assert.equal((await send(path,null,{range:'bytes=0-3'})).status,404)
  }
  assert.equal((await send(url,null,{},'HEAD')).status,404)
  const bytes=await send(url,null,{...headers(),range:'bytes=0-3'})
  assert.equal(bytes.status,206)
  assert.match(bytes.headers.get('cache-control'),/no-store/)
  assert.deepEqual(bytes.body,mp3(15).subarray(0,4))
  assert.equal((await send(url,null,{...headers(),range:'bytes=900000-'})).status,416)
  assert.equal((await send('/share',{id,public:true})).status,404)
  assert.equal((await send('/rate',{id,rating:'like'})).status,404)
  assert.deepEqual((await send('/library')).body.songs,[])
  assert.equal(calls.length,4)
})

test('pair and final answers, undo, neither, pause and reset never commission music',async t=>{
  const {send,command,wait,calls,restart}=await fixture(t)
  const job=start(),id=job.id
  await command(job)
  let round=await wait('ready')
  const answer=async pick=>{
    const result=await command({action:pick===undefined?'undo':'pick',id,revision:round.revision,pick,slot:'evening'})
    assert.equal(result.status,200)
    return round=result.body.round
  }
  const votes=async()=>Object.values((await send('/library')).body.learning.matches || {})
  await answer(1)
  await answer(0)
  assert.equal(round.favorite,null)
  await answer(1)
  assert.deepEqual(await votes(),[1,2,2].map(winner=>({winner,slot:'evening'})))
  assert.ok(round.summary)
  assert.ok(readChoices(round.favorite.choices,round.favorite.prompt))
  assert.equal((await command({action:'pick',id,revision:3,pick:1})).status,409)
  await restart()
  await answer()
  await answer(null)
  assert.equal(round.favorite,null)
  assert.ok(round.summary)
  await answer()
  await answer()
  await answer(null)
  assert.ok(round.favorite)
  await answer()
  await answer()
  await answer(null)
  await answer(null)
  assert.ok(round.summary)
  assert.equal(round.favorite,null)
  assert.deepEqual(await votes(),[])
  const control=action=>send('/taste',{event:randomUUID(),action,value:true})
  await answer()
  await answer(1)
  assert.equal((await votes()).length,1)
  await control('reset')
  await control('paused')
  await answer()
  await answer(0)
  assert.deepEqual(await votes(),[])
  assert.equal(calls.length,4)
})

test('stop during paid work saves the current clip, waits, resumes only missing clips and replaces old media',async t=>{
  const {send,command,wait,restart,calls,provider,root}=await fixture(t)
  const job=start(),id=job.id
  const ready=Promise.withResolvers(),pending=Promise.withResolvers()
  provider.music=i=>{
    if (i===2) { ready.resolve();return pending.promise }
    return clip()
  }
  await command(job)
  await ready.promise
  const stop=await command({id,action:'stop',revision:0})
  assert.equal(stop.body.round.finishing,true)
  const resume={id,action:'resume',revision:1}
  assert.equal((await command(resume)).status,409)
  pending.resolve(clip())
  assert.equal((await wait('stopped')).clips.filter(Boolean).length,2)
  await restart()
  assert.equal(calls.length,2)
  assert.equal((await command(resume)).status,200)
  assert.equal((await command(resume)).status,409)
  await wait('ready')
  assert.equal(calls.length,4)
  const next=start(id)
  await command(next)
  await wait('ready')
  assert.equal((await send('/match/'+id+'/0')).status,404)
  assert.equal(readdirSync(join(root,'.match')).filter(file=>file.endsWith('.mp3')).length,4)
  assert.equal((await command({...job,previous:next.id})).status,409)
  assert.equal(calls.length,8)
})

test('preflight full-set credits, explicit resume after refusal, hourly limit across restarts',async t=>{
  const {command,wait,calls,provider,restart}=await fixture(t)
  const job=start(),id=job.id
  provider.remaining=824
  await command(job)
  assert.match((await wait('failed')).error,/credits/)
  assert.equal(calls.length,0)
  provider.remaining=825
  provider.music=i=>i===2?new Response('sensitive provider error',{status:429}):clip()
  const resume={action:'resume',id,revision:0}
  await command(resume)
  const failed=await wait('failed')
  assert.equal(failed.blocked,false)
  assert.equal(failed.clips.filter(Boolean).length,1)
  assert.doesNotMatch(JSON.stringify(failed),/sensitive/)
  await restart()
  assert.equal((await command(resume)).status,409)
  await command({...resume,revision:1})
  await wait('ready')
  assert.equal(calls.length,5)
  const next=start(id)
  await command(next)
  await wait('ready')
  await restart()
  const later=start(next.id)
  await command(later)
  const limited=await wait('failed')
  assert.match(limited.error,/limits/)
  assert.equal(calls.length,9) // Do not charge for three clips when the fourth would exceed the limit.
})

test('uncertain network and truncated audio are never retried, including after a restart',async t=>{
  for (const reason of ['network','truncated']) await t.test(reason,async t=>{
    const {command,wait,calls,provider,restart,send}=await fixture(t)
    const job=start()
    provider.music=()=>{
      if (reason==='network') throw new Error('private details')
      return new Response(mp3(4),{headers:{'content-type':'audio/mpeg'}})
    }
    await command(job)
    const failed=await wait('failed')
    assert.equal(failed.blocked,true)
    assert.equal(failed.clips.filter(Boolean).length,0)
    assert.doesNotMatch(JSON.stringify(failed),/private details/)
    await restart()
    assert.deepEqual((await command(job)).body.round,failed)
    assert.equal((await command({action:'resume',id:job.id,revision:0})).status,409)
    assert.equal((await send('/match/'+job.id+'/0')).status,404)
    assert.equal(calls.length,1)
  })
})

test('on startup a durable dispatch without completed audio blocks future attempts',async t=>{
  const {command,wait,get,root,restart,calls,provider}=await fixture(t)
  const job=start()
  provider.remaining=0
  await command(job)
  await wait('failed')
  const path=join(root,'.match','round.json')
  const saved=JSON.parse(readFileSync(path))
  writeFileSync(path,JSON.stringify({...saved,status:'working',pending:0}))
  provider.remaining=5000
  await restart()
  assert.equal((await get()).blocked,true)
  assert.equal((await command({action:'resume',id:job.id,revision:0})).status,409)
  assert.equal(calls.length,0)
})

test('ordinary composition blocks a round and locking the original session prevents further dispatches',async t=>{
  const {send,command,calls,provider,restart,wait}=await fixture(t)
  const playing=Promise.withResolvers(),done=Promise.withResolvers()
  const paid=Promise.withResolvers(),finish=Promise.withResolvers()
  provider.music=i=>{
    if (i===1) { playing.resolve();return done.promise }
    paid.resolve()
    return finish.promise
  }
  const pending=send('/song',{prompt:'test',enhance:false,title:'Crossing Miles',seconds:15,requestId:randomUUID()})
  await playing.promise
  const job=start()
  assert.equal((await command(job)).status,409)
  done.resolve(clip())
  assert.equal((await pending).body.public,true)
  await command(job)
  await paid.promise
  await send('/lock',{})
  finish.resolve(clip())
  assert.equal((await send('/match')).status,401)
  await delay(20)
  await restart()
  assert.equal((await wait('stopped')).clips.filter(Boolean).length,1)
  assert.equal(calls.length,2)
})
