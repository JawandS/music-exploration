import test from 'node:test'
import assert from 'node:assert/strict'
import { accounting, matchUsage } from '../billing.js'

const saved = Date.parse('2026-06-01T12:00:00Z')
const track = {id:'a',seconds:15,cost:null,createdAt:new Date(saved).toISOString()}
function usage(...rows) {
  return {
    columns:['product_type','model','timestamp','total_usage','total_minutes','usage_count','request_source'],
    column_units:[null,null,null,'credits','min',null,null],
    rows:rows.map(({product='Music',model='music_v2_5',time=saved-3000,cost=91,
      minutes=0.25,calls=1,source='api'})=>[product,model,new Date(time).toISOString(),cost,minutes,calls,source])
  }
}
function fixture() {
  const song={...track}
  return {song, list:()=>[{...song}],update:(id,changes)=>Object.assign(song,changes)}
}

test('credit estimates require one API music entry and one matching recording',()=>{
  const estimate=(data,others=[])=>matchUsage(data,track,[track,...others])?.cost ?? null
  assert.equal(estimate(usage({product:'Speech',cost:500},{},{cost:0,calls:0})),91)
  assert.equal(estimate(usage({}),[{...track,id:'other',cost:91}]),null)
  for(const fields of [
    {minutes:0.5},{calls:2},{source:'web'},{model:'music_v1'},{cost:0},
    {cost:-1},{cost:null},{time:saved+3000},{time:saved-20000}
  ]) assert.equal(estimate(usage(fields)),null)
  assert.equal(estimate(usage({},{time:saved-25000})),null)
  assert.equal(estimate(usage({},{minutes:2})),null)
  assert.equal(estimate(usage()),null)
  assert.equal(estimate({...usage({}),column_units:[]}),null)
  const shortWindow = {...track,submittedAt:saved-500}
  assert.equal(matchUsage(usage({}),shortWindow,[shortWindow]),null)
})

test('billing waits, coalesces reads, preserves concurrent updates and persists an estimate',async t=>{
  const store=fixture()
  let now=saved, calls=0, requestBody
  t.mock.method(Date,'now',()=>now)
  const read=accounting(store,'fake',async(url,options)=>{
    calls++
    requestBody=JSON.parse(options.body)
    store.update('a',{rating:'like',public:true})
    return Response.json(usage({}))
  })
  assert.equal((await read())[0].costPending,true)
  assert.equal(calls,0)
  now+=61000
  const pending=await Promise.all([read(),read(),read()])
  assert.equal(calls,1)
  for(const [song] of pending) assert.equal(song.cost,null)
  now+=61000
  const results=await Promise.all([read(),read()])
  assert.deepEqual(Object.keys(requestBody).sort(),['end_time','group_by','interval_seconds','start_time'])
  assert.ok(requestBody.start_time<saved && requestBody.end_time>saved)
  for(const [song] of results) {
    assert.equal(song.cost,91)
    assert.equal(song.estimated,true)
    assert.equal(song.costPending,false)
    assert.equal(song.rating,'like')
    assert.equal(song.public,true)
  }
  now+=900000
  await read()
  assert.equal(calls,2)
})

test('ambiguous, inaccessible or empty billing stops after four attempts across restarts',async t=>{
  const store=fixture()
  let now=saved+90000,calls=0
  t.mock.method(Date,'now',()=>now)
  const provider=async()=>{
    calls++
    if (calls===1) return new Response(null,{status:403})
    if (calls===2) throw new Error('unavailable')
    return Response.json(calls===3 ? usage() : usage({},{}))
  }
  const first=await accounting(store,'fake',provider)()
  assert.equal(first[0].costPending,true)
  await accounting(store,'fake',provider)()
  assert.equal(calls,1)
  for(let i=0;i<7;i++) {
    now+=1000000
    await accounting(store,'fake',provider)()
  }
  assert.equal(calls,4)
  assert.equal(store.song.cost,null)
  assert.equal(store.song.costPending,false)
})

test('exact per-request costs never trigger analytics, including zero',async()=>{
  const store=fixture()
  for(const cost of [0,123]) {
    store.song.cost=cost
    const [song]=await accounting(store,'fake',assert.fail)()
    assert.equal(song.cost,cost)
    assert.equal(song.costChecks,undefined)
  }
})

test('a second delayed charge or changed timestamp prevents an early attribution',async t=>{
  const store=fixture()
  let now=saved+61000
  t.mock.method(Date,'now',()=>now)
  for(const rows of [[{}],[{time:saved-4000}],[{},{}],[{},{}]]) {
    const [song]=await accounting(store,'fake',async()=>Response.json(usage(...rows)))()
    assert.equal(song.cost,null)
    now+=1000000
  }
  assert.equal(store.song.costPending,false)
})
