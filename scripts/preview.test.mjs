import {test} from 'node:test'
import assert from 'node:assert/strict'
import {watch} from './preview.mjs'

test('rollout starts over on a timeout or revision change',async()=>{
  const samples=['old','new','new',null,'new','other',...Array(6).fill('new')]
  const result=await watch('old',async()=>samples.shift(),async()=>{},samples.length)
  assert.equal(result,'new')
  assert.equal(samples.length,0)
})

test('a stable previous deployment cannot satisfy a rollout',async()=>{
  await assert.rejects(watch('old',async()=>'old',async()=>{},8),/stabilize/)
})

import {idle} from './preview.mjs'
test('deployment preflight fails closed on active or unreadable queue',async()=>{
  for (const busy of [true,undefined,false]) {
    const run=idle('https://example.test','fake',async(url,options)=>{
      if(url.endsWith('/unlock')) return Response.json({},{headers:{'set-cookie':'test=demo; Secure'}})
      assert.equal(options.headers.cookie,'test=demo')
      assert(url.endsWith('/jobs'))
      return Response.json({busy})
    })
    if (busy===false) await run
    else await assert.rejects(run,/busy/)
  }
})
