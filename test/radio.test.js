// Keep cold SDK imports outside the four-second fixture response window.
import '@elevenlabs/elevenlabs-js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtempSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { station } from '../server.js'
import { library } from '../library.js'

const answer=value=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]})
const audio=()=>new Response('fake music',{headers:{'content-type':'audio/mpeg','character-cost':'12'}})
const plan=(overrides={})=>({action:'plan',turn:randomUUID(),mood:'A rainy night',...overrides})
const song=(radioId,turn,prompt,choices)=>({radioId,requestId:turn,prompt,choices,seconds:15})

async function fixture(t) {
  let now=Date.now()
  t.mock.method(Date,'now',()=>now)
  const dir=mkdtempSync(join(tmpdir(),'radio-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const password='radio-fixture-password'
  const calls={plans:[],audio:[],covers:0,refines:0}
  const provider={
    plan:()=>answer({pick:'',prompt:'Bells over a warm piano.'}),
    refine:()=>answer({hasNamedReferences:false,references:[],brief:'Bells over rain with a piano coda.',lyricMode:'none',lyrics:''}),
    music:audio,
    balance:()=>Response.json({character_count:1,character_limit:1000})
  }
  const env={RADIO_DATA_DIR:dir,OPENAI_API_KEY:'fixture',RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture'}
  const server=station(env,async(url,options)=>{
    if (url.endsWith('/subscription')) return provider.balance()
    const body=JSON.parse(options.body)
    if (url.endsWith('/music')) {calls.audio.push(body);return provider.music()}
    if (url.endsWith('/generations')) {calls.covers++;return new Response(null,{status:503})}
    if (body.text.format.name==='radio_plan') {
      calls.plans.push(JSON.parse(body.input))
      return provider.plan()
    }
    calls.refines++
    return provider.refine()
  })
  const handler=server.listeners('request')[0]
  const headers={host:'station.test',origin:'https://station.test','content-type':'application/json'}
  async function post(url,data,auth=headers,res=new EventEmitter()) {
    const req=Object.assign(data?[Buffer.from(JSON.stringify(data))]:[],{url,headers:auth,method:data?'POST':'GET'})
    const outgoing=new Headers()
    let response
    await handler(req,Object.assign(res,{
      setHeader:(k,v)=>outgoing.set(k,v),
      writeHead:status=>{response={status,headers:outgoing}},
      end:body=>{response.data=JSON.parse(body)}
    }))
    return response
  }
  const login=await post('/unlock',{password})
  headers.cookie=login.headers.get('set-cookie').split(';')[0]
  headers['x-radio-session']=login.data.session
  const store=library(dir)
  async function add(values={}) {
    const id=randomUUID()
    store.reserve(id,1000)
    await store.record({id,createdAt:new Date(now).toISOString(),seconds:60,prompt:'Private piano jazz',
      title:'Private title',rating:null,...values},Buffer.from('fake'))
    return id
  }
  const radioId=randomUUID()
  const radio=data=>post('/radio',{radioId,...data})
  return {headers,post,radio,radioId,calls,add,provider,tick:ms=>{now+=ms}}
}

test('explicit authenticated start, one original, then require advancing playback and a fresh turn',async t=>{
  const {post,headers,radio,radioId,calls,tick}=await fixture(t)
  const start={action:'start',radioId}
  assert.equal((await post('/radio',start,{...headers,cookie:''})).status,401)
  assert.equal((await radio(plan())).status,409)
  assert.equal((await radio(start)).status,200)
  assert.equal(calls.plans.length,0)
  const first=plan({choices:{pace:'slow'}})
  const {data}=await radio(first)
  assert.match(data.prompt,/A rainy night/)
  assert.equal((await radio(first)).status,409)
  const job=song(radioId,first.turn,data.prompt,first.choices)
  for (const change of [{prompt:'Other'},{choices:{}},{radioId:randomUUID()},{requestId:randomUUID()}]) {
    assert.equal((await post('/song',{...job,...change})).status,409)
  }
  assert.equal(calls.audio.length,0)
  const saved=await post('/song',job)
  assert.equal(saved.data.id,first.turn)
  assert.equal(saved.data.public,false)
  assert.equal((await post('/song',job)).status,409)
  assert.equal((await radio(start)).status,409)
  assert.equal((await radio(plan())).status,409)
  const playback=position=>({id:first.turn,position})
  assert.equal((await radio({action:'progress',playback:playback(0)})).status,200)
  assert.equal((await radio(plan({playback:playback(5)}))).status,409)
  tick(5000)
  assert.equal((await radio(plan({playback:playback(5)}))).status,409)
  tick(3000)
  const next=plan({playback:playback(8)})
  const second=await radio(next)
  assert.equal(second.status,200)
  assert.equal((await post('/song',song(radioId,next.turn,second.data.prompt))).status,200)
  tick(4000)
  assert.equal((await radio(plan({playback:playback(12)}))).status,409)
  assert.equal(calls.plans.length,2)
  assert.equal(calls.audio.length,2)
  assert.equal(calls.audio[0].music_length_ms,15000)
})

test('planner sees bounded musical descriptors and opaque candidates, never private library prose',async t=>{
  const {radio,add,provider,calls}=await fixture(t)
  const match=await add({rating:'like',choices:{voice:'instrumental'}})
  const skip=await add({rating:'dislike',choices:{voice:'instrumental'}})
  const recent=await add({choices:{voice:'instrumental'}})
  const singer=await add({choices:{voice:'sung'}})
  const ids=[skip,recent,singer,randomUUID(),match]
  const context=plan({mood:'no vocals',candidates:ids,recent:[recent]})
  await radio({action:'start'})
  provider.plan=()=>answer({pick:'1',prompt:''})
  assert.deepEqual((await radio(context)).data,{pick:match})
  const input=calls.plans[0]
  assert.equal(input.candidates.length,1)
  assert.equal(input.candidates[0].voice,'instrumental')
  assert.ok(input.taste.some(song=>song.rating==='like'))
  assert.ok(input.taste.some(song=>song.rating==='dislike'))
  assert.doesNotMatch(JSON.stringify(input),/private|title|prompt|lyrics/i)
  for (const id of ids) assert(!JSON.stringify(input).includes(id))
  assert.equal(calls.audio.length,0)
  for (const pick of [skip,'9']) {
    const radioId=randomUUID()
    await radio({action:'start',radioId})
    provider.plan=()=>answer({pick,prompt:''})
    assert.equal((await radio({...context,radioId,turn:randomUUID()})).status,409)
  }
})

test('retuning with a current track needs fresh playback and stale or paused sessions cannot redeem',async t=>{
  const {radio,radioId,add,tick,post,calls}=await fixture(t)
  const id=await add()
  const playback=position=>({id,position})
  await radio({action:'start',playback:playback(5)})
  assert.equal((await radio(plan())).status,409)
  tick(3000)
  await radio({action:'pause'})
  assert.equal((await radio(plan({playback:playback(8)}))).status,409)
  await radio({action:'resume'})
  await radio({action:'progress',playback:playback(8)})
  tick(3000)
  const next=plan({playback:playback(11)})
  const {data}=await radio(next)
  const job=song(radioId,next.turn,data.prompt)
  tick(16000)
  assert.equal((await post('/song',job)).status,409)
  const other=randomUUID()
  await radio({action:'start',radioId:other})
  assert.equal((await radio({action:'resume'})).status,409)
  assert.equal((await radio({action:'stop'})).status,409)
  assert.equal(calls.audio.length,0)
})

test('stop, takeover, pause, lock, disconnect, expiry or abandonment during refinement prevent composition',async t=>{
  for (const reason of ['stop','takeover','pause','lock','disconnect','expiry','abandon']) await t.test(reason,async t=>{
    const {radio,radioId,post,headers,tick,provider,calls}=await fixture(t)
    const {promise,resolve}=Promise.withResolvers()
    const ready=Promise.withResolvers()
    provider.refine=()=>{ ready.resolve();return promise }
    await radio({action:'start'})
    const first=plan()
    const {data}=await radio(first)
    const response=new EventEmitter()
    const pending=post('/song',song(radioId,first.turn,data.prompt),headers,response)
    await ready.promise
    if(reason==='lock') await post('/lock',{})
    else if(reason==='disconnect') response.emit('close')
    else if(reason==='takeover') await radio({action:'start',radioId:randomUUID()})
    else if(reason==='abandon') tick(21000)
    else if(reason==='expiry') tick(91*86400000)
    else await radio({action:reason})
    resolve(new Response(null,{status:503}))
    const result=await pending
    assert.equal(result.status,409)
    assert.equal(result.data.reason,'radio_cancelled')
    assert.equal(result.data.stage,'refinement')
    assert.equal(calls.audio.length,0)
    assert.equal(calls.covers,0)
  })
})

test('a superseded composition is saved privately, without another cover request or duplicate',async t=>{
  const {radio,radioId,post,calls,provider}=await fixture(t)
  const wait=Promise.withResolvers(),ready=Promise.withResolvers()
  provider.music=()=>{ready.resolve();return wait.promise}
  await radio({action:'start'})
  const first=plan()
  const {data}=await radio(first)
  const job=song(radioId,first.turn,data.prompt)
  const pending=post('/song',job)
  await ready.promise
  assert.equal((await post('/song',job)).status,202)
  assert.equal((await post('/song',{requestId:randomUUID(),seconds:15,prompt:'manual'})).status,409)
  await radio({action:'stop'})
  wait.resolve(audio())
  const result=await pending
  assert.equal(result.data.public,false)
  assert.equal(result.data.id,first.turn)
  assert.equal(calls.covers,0)
  assert.equal(calls.audio.length,1)
  assert.equal((await post('/song',job)).status,409)
})

test('known exhausted balance prevents refinement and composition',async t=>{
  const {radio,radioId,post,provider,calls}=await fixture(t)
  provider.balance=()=>Response.json({character_count:100,character_limit:100})
  await radio({action:'start'})
  const first=plan({mood:''})
  const {data}=await radio(first)
  const refused=await post('/song',song(radioId,first.turn,data.prompt))
  assert.equal(refused.status,429)
  assert.equal(refused.data.reason,'budget')
  assert.equal(calls.refines,0)
  assert.equal(calls.audio.length,0)
})

test('takeover invalidates a pending plan and neither its ID nor a failed turn can be replayed',async t=>{
  const {radio,radioId,calls,provider,post}=await fixture(t)
  const ready=Promise.withResolvers(),done=Promise.withResolvers()
  provider.plan=()=>{ ready.resolve();return done.promise }
  await radio({action:'start'})
  const first=plan()
  const pending=radio(first)
  await ready.promise
  const next=randomUUID()
  await radio({action:'start',radioId:next})
  done.resolve(answer({pick:'',prompt:'Delayed piano'}))
  assert.equal((await pending).status,409)
  assert.equal((await post('/song',song(radioId,first.turn,'A rainy night\nDelayed piano'))).status,409)
  assert.equal((await radio({...first,radioId:next})).status,409)
  provider.plan=()=>new Response(null,{status:503})
  const failed=plan({radioId:next})
  assert.equal((await radio(failed)).status,409)
  assert.equal((await radio(failed)).status,409)
  assert.equal((await radio(plan({radioId:next}))).status,409)
  assert.equal(calls.plans.length,2)
  assert.equal(calls.audio.length,0)
})

test('job polling extends an initial composition only while the session is live',async t=>{
  for (const expired of [false,true]) await t.test(expired?'expired':'live',async t=>{
    const {radio,radioId,calls,provider,tick,post}=await fixture(t)
    const ready=Promise.withResolvers(),done=Promise.withResolvers()
    const refine=provider.refine
    provider.refine=()=>{ ready.resolve();return done.promise }
    await radio({action:'start'})
    const first=plan()
    const {data}=await radio(first)
    const pending=post('/song',song(radioId,first.turn,data.prompt))
    await ready.promise
    tick(expired?21000:13000)
    const polling=await post('/jobs/'+first.turn)
    assert.equal(polling.status,202)
    assert.equal(polling.data.requestId,first.turn)
    tick(13000)
    done.resolve(refine())
    assert.equal((await pending).status,expired?409:200)
    assert.equal(calls.audio.length,expired?0:1)
  })
})

test('an expired playback grant at balance is recoverable only by a fresh selection',async t=>{
  const {radio,radioId,post,provider,tick,calls,add}=await fixture(t)
  const id=await add()
  const sample=position=>({id,position})
  const gate=Promise.withResolvers(),entered=Promise.withResolvers()
  const balance=provider.balance
  provider.balance=()=>{ entered.resolve();return gate.promise }
  await radio({action:'start',playback:sample(0)})
  tick(3000)
  const first=plan({playback:sample(3)})
  const {data}=await radio(first)
  const original=song(radioId,first.turn,data.prompt)
  const pending=post('/song',original)
  await entered.promise
  tick(16000)
  gate.resolve(balance())
  const denied=await pending
  assert.equal(denied.status,409)
  assert.equal(denied.data.reason,'radio_cancelled')
  assert.equal(denied.data.stage,'balance')
  assert.deepEqual((await post('/jobs/'+first.turn)).data,denied.data)
  assert.equal((await post('/song',original)).status,409)
  assert.equal(calls.audio.length,0)
  assert.equal(calls.refines,0)
  const fresh=randomUUID()
  await radio({radioId:fresh,action:'start',playback:sample(19)})
  assert.equal((await radio(plan({radioId:fresh,playback:sample(19)}))).status,409)
  tick(3000)
  const next=plan({radioId:fresh,playback:sample(22)})
  const approved=await radio(next)
  provider.balance=balance
  assert.equal((await post('/song',song(fresh,next.turn,approved.data.prompt))).status,200)
  assert.equal(calls.audio.length,1)
})

test('unknown, busy and failed provider work are never diagnosed as cancelled before dispatch',async t=>{
  const {radio,radioId,post,provider,calls}=await fixture(t)
  const missing=await post('/jobs/'+randomUUID())
  assert.equal(missing.data.reason,'status_unknown')
  const gate=Promise.withResolvers(),entered=Promise.withResolvers()
  provider.music=()=>{ entered.resolve();return gate.promise }
  await radio({action:'start'})
  const first=plan()
  const {data}=await radio(first)
  const pending=post('/song',song(radioId,first.turn,data.prompt))
  await entered.promise
  const busy=await post('/song',{requestId:randomUUID(),prompt:'Manual',seconds:15})
  assert.equal(busy.data.reason,'busy')
  await radio({action:'pause'})
  gate.resolve(new Response(null,{status:503}))
  const result=await pending
  assert.equal(result.status,502)
  assert.equal(result.data.reason,'provider')
  assert.equal(result.data.stage,'music')
  assert.equal(calls.audio.length,1)
})
