import test from 'node:test'
import assert from 'node:assert/strict'
import {recording,offsets} from './review.mjs'

test('short clips need no duplicate samples and late returns fit',()=>{
  assert.deepEqual(offsets(3),[0])
  assert.deepEqual(offsets(120),[9,54,103])
})
test('guest check never writes or follows redirects and rejects lost access or partial audio',async t=>{
  let step=0
  const id=crypto.randomUUID()
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.method,undefined)
    assert.equal(options.redirect,'error')
    assert.deepEqual(Object.keys(options.headers??{}),options.headers?['Range']:[])
    if(url.endsWith('/s/'+id)) return new Response('',{status:step?200:404,headers:{'content-type':'text/html'}})
    assert.ok(url.endsWith('/songs/'+id+'/audio'))
    if(options.headers) return new Response(new Uint8Array(4096),{status:206,headers:{'content-range':'bytes 0-4095/5000'}})
    return new Response(new Uint8Array(step===1?4500:5000),{headers:{'content-type':'audio/mpeg'}})
  })
  await assert.rejects(recording('../song'),/UUID/)
  await assert.rejects(recording(id),/page unavailable/)
  step++
  await assert.rejects(recording(id),/Incomplete/)
  step++
  assert.equal((await recording(id)).data.length,5000)
})
