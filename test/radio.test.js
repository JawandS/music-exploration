import test from 'node:test'
import assert from 'node:assert/strict'
import {progressive,completeMp3} from '../progressive.js'
import {mp3} from '../scripts/recording.mjs'
import {EventEmitter} from 'node:events'

test('complete 48 kHz recordings only, no truncated frame or early EOF',()=>{
  const bytes=mp3(30)
  assert.equal(completeMp3(bytes,30),true)
  assert.equal(completeMp3(bytes.subarray(0,-1),30),false)
  assert.equal(completeMp3(bytes.subarray(0,-576*100),30),false)
  assert.equal(completeMp3(Buffer.alloc(720000),30),false)
})

test('one private listener can rejoin from the same bounded recording',async()=>{
  const stream=progressive('owner')
  const chunks=[]
  const response=()=>Object.assign(new EventEmitter(),{writeHead(){},write:c=>chunks.push(c),end(){},destroy(){}})
  const first=response()
  stream.push(mp3(3))
  await stream.ready
  assert(stream.attach(first))
  assert.equal(stream.attach(response()),false)
  first.emit('close')
  assert(stream.attach(response()))
  stream.push(mp3(1))
  stream.finish(true)
  assert.equal(chunks.length,3)
  assert.equal(stream.available,false)
  assert.equal(stream.attach(response()),false)
})
