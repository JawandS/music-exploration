import test from 'node:test'
import assert from 'node:assert/strict'
import { envelope } from '../public/art.js'

test('40ms energy windows follow silence, quiet and loud audio without cancelling stereo',()=>{
  const samples=Float32Array.from([0,0,.01,-.01,.2,-.2,0,0,.1])
  const levels=envelope({sampleRate:50,length:samples.length,numberOfChannels:2,
    getChannelData:channel=>channel ? samples.map(value=>-value) : samples})
  assert.equal(levels.length,5)
  assert.equal(levels[0],0)
  assert.ok(levels[1]>0 && levels[2]>levels[1]*19)
  assert.equal(levels[3],0)
  assert.ok(levels[4]>0 && levels[4]<levels[2])
})
