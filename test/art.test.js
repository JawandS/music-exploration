import {cycle} from "../public/art.js"
import test from 'node:test'
import assert from 'node:assert/strict'
import { envelope, motionMap } from '../public/art.js'

test('40ms energy windows follow silence, quiet and loud audio without cancelling stereo',()=>{
  const samples=Float32Array.from([0,0,.01,-.01,.2,-.2,0,0,.1])
  const {levels}=envelope({sampleRate:50,length:samples.length,numberOfChannels:2,
    getChannelData:channel=>channel ? samples.map(value=>-value) : samples})
  assert.equal(levels.length,5)
  assert.equal(levels[0],0)
  assert.ok(levels[1]>0 && levels[2]>levels[1]*19)
  assert.equal(levels[3],0)
  assert.ok(levels[4]>0 && levels[4]<levels[2])
})

function tone(rate) {
  const samples=Float32Array.from({length:8000},(_,i)=>.55*Math.sin(2*Math.PI*rate*i/8000))
  return envelope({sampleRate:8000,length:samples.length,numberOfChannels:1,getChannelData:()=>samples})
}

test('bass swells depend on low frequencies, with no attack on a steady tone',()=>{
  const kick=motionMap(tone(60))
  const high=motionMap(tone(1800))
  assert.ok(kick.swell[24]>high.swell[24]*5)
  assert.ok(kick.attack[24]<.1 && high.attack[24]<.1)
  assert.ok(Math.abs(kick.energy[24]-high.energy[24])<.02)
})

test('a bright accent survives mastered levels and quiet or silent motion settles',()=>{
  const input=tone(60)
  const bright=tone(1800)
  input.edge[15]=bright.edge[15]
  const {attack,travel}=motionMap(input)
  assert.ok(attack[15]>.65 && attack[15]>attack[14]*3)
  assert.ok(travel[16]-travel[15]>travel[15]-travel[14])
  const power=Float32Array.from({length:80},(_,i)=>i<10 ? .01 : i<30 ? .4 : 0)
  const signal=motionMap({levels:power,bass:power,edge:power})
  assert.ok(signal.energy[28]>signal.energy[8]*4)
  assert.ok(signal.energy[79]<.001)
  assert.ok(signal.travel[79]-signal.travel[78]<.001)
})


test('radio crossfades to only the planned art, then home, from the audio clock',()=>{
  const ids=['a','b']
  const at=t=>cycle(t,ids)
  assert.deepEqual(at(0),{id:'a',amount:0})
  assert.equal(at(24).amount,0)
  assert.equal(at(27).amount,.5)
  assert.equal(at(30).amount,1)
  assert.equal(at(54).amount,1)
  assert.equal(at(57).amount,.5)
  assert.deepEqual(at(60),{id:'b',amount:0})
  assert.deepEqual(at(90),{id:'b',amount:1})
  assert.deepEqual(at(150),at(30))
  assert.deepEqual(cycle(90,['c']),{id:'c',amount:1})
  assert.deepEqual(cycle(90,[]),{id:undefined,amount:0})
})
