import test from 'node:test'
import assert from 'node:assert/strict'
import {ownerAPI} from './song.mjs'

test('chat song uses the exact preview once and recovers a lost response by reading',async t=>{
  const requestId=crypto.randomUUID()
  const input={prompt:'Quiet synths',requestId,choices:{bass:'heavy'},seconds:'dynamic',slot:'night'}
  let submitted=0, refuse=true, ready=false, shared=false
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'error')
    const {pathname,origin}=new URL(url)
    assert.equal(origin,'https://radio.jawand.dev')
    if (pathname==='/unlock') return Response.json({session:'fixture'},{headers:{'set-cookie':'token=fake; Secure'}})
    assert.equal(options.headers.Cookie,'token=fake')
    assert.equal(options.headers['x-radio-session'],'fixture')
    if (pathname==='/jobs/'+requestId) {
      if (ready) return Response.json({id:requestId,public:shared,seconds:123,refinedPrompt:'fixture'})
      return submitted?Response.json({requestId},{status:202}):Response.json({reason:'status_unknown'},{status:409})
    }
    if (pathname==='/refine') {
      if (refuse) return Response.json({},{status:422})
      return Response.json({brief:'fixture',token:'approved',seconds:123})
    }
    assert.equal(pathname,'/song')
    assert.deepEqual(JSON.parse(options.body),{...input,preview:'approved',resolvedSeconds:123})
    submitted++
    throw Error('lost reply')
  })
  const api=await ownerAPI('fictional password')
  await assert.rejects(api.generate(input),/No music submitted/)
  assert.equal(submitted,0)
  refuse=false
  assert.equal((await api.status(requestId)).url,undefined)
  assert.equal((await api.generate(input)).state,'unknown')
  assert.equal((await api.status(requestId)).state,'pending')
  ready=true
  assert.equal((await api.status(requestId)).private,true)
  assert.equal((await api.status(requestId)).url,undefined)
  shared=true
  assert.equal((await api.status(requestId)).url,'https://radio.jawand.dev/s/'+requestId)
  assert.equal((await api.generate(input)).state,'saved')
  assert.equal(submitted,1)
})
