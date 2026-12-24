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
