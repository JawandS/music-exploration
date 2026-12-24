import test from 'node:test'
import assert from 'node:assert/strict'
import { envelope, motionMap, estimateTempo, vinylClock } from '../public/art.js'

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

import {motionProfile} from '../library.js'
test('only an unambiguous style changes the public shape',()=>{
  for (const [prompt,shape] of [['phonk','sharp'],['synth-pop','round'],['house','pulse'],
    ['pop house','neutral'],['no phonk','neutral'],['plain\n\nLyrics:\nHouse','neutral']]) {
    assert.equal(motionProfile({prompt}),shape)
  }
})

function pulse(bpm,seconds=40) {
  const levels=new Float32Array(seconds*25).fill(.04)
  const bass=levels.slice()
  for (let at=0;at<levels.length;at+=1500/bpm) bass[Math.round(at)]+=.09
  return {levels,bass}
}

test('tempo resolves steady beats between analysis windows without doubling slow beats',()=>{
  for (const bpm of [65,72,80,90,100,113,120,131,145,160,175]) {
    assert.equal(estimateTempo(pulse(bpm)),bpm)
  }
})

test('short, silent, steady and scattered attacks have no reliable tempo',()=>{
  assert.equal(estimateTempo(pulse(120,3)),undefined)
  const flat=new Float32Array(500)
  assert.equal(estimateTempo({levels:flat,bass:flat}),undefined)
  flat.fill(.2)
  assert.equal(estimateTempo({levels:flat,bass:flat}),undefined)
  let seed=246
  const noise=flat.map(()=>((seed=seed*16807%2147483647)/2147483647)*.1)
  assert.equal(estimateTempo({levels:noise,bass:noise}),undefined)
})

test('vinyl follows media time through late analysis, freeze, seek and repeated passes',()=>{
  const fallback=vinylClock()
  assert.equal(fallback(10),3)
  for(const bpm of [80,144]) {
    const turns=vinylClock(bpm,8)
    assert.equal(turns(8),fallback(8))
    assert.ok(Math.abs(turns(8.01)-fallback(8.01))<.00002)
    assert.ok(Math.abs(turns(9+240/bpm)-turns(9)-1)<1e-10)
    const frozen=turns(12)
    assert.equal(turns(12),frozen)
    assert.ok(Math.abs(turns(1+240/bpm)-turns(1)-1)<1e-10)
    assert.equal(turns(12),frozen)
    const end=turns(19.95,20)
    assert.ok(Math.abs(turns(.05,20)-end-.1*bpm/240)<1e-10)
  }
})
