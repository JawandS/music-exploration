import test from 'node:test'
import assert from 'node:assert/strict'
import {compose} from '../music.js'
import {performanceWords} from '../performance.js'
import {mp3} from '../scripts/recording.mjs'
import {progressive} from '../progressive.js'
import '@elevenlabs/elevenlabs-js'

const bytes=mp3(3)
const event=(audio,words)=>Buffer.from('data: '+JSON.stringify({type:'audio_chunk',
  audio:audio.toString('base64'),words_timestamps:words})+'\n\n')
const valid={word:'test',start_ms:0,end_ms:300}

test('reject invalid word metadata as a unit',()=>{
  for(const bad of [null,{},[],[valid,valid],[{...valid,word:'<svg>'}],[{...valid,word:'private note'}],
    [{...valid,end_ms:3001}],[{...valid,start_ms:-1}],[{...valid,end_ms:1.2}],[{...valid,end_ms:0}]]){
    assert.equal(performanceWords(bad,3),null)
  }
})

test('never repeat malformed or interrupted detailed submissions and retain good audio without timing',async()=>{
  const good=event(bytes,[])
  for(const [body,ok] of [[good,true],[event(bytes,[{...valid,word:'[Verse]'}]),true],
    ['event: audio_chunk\ndata: {\n\n',false],['event: error\ndata: {}\n\n',false],
    [event(bytes.subarray(0,-10)),false],[Buffer.concat([good,Buffer.from('event: error\ndata: {}\n\n')]),false]]){
    let calls=0
    const result=compose('fixture',3,'test',async()=>{
      calls++
      return new Response(body,{headers:{'content-type':'text/event-stream'}})
    },undefined,true)
    if(ok){
      const saved=await result
      assert.deepEqual(saved.audio,bytes)
      assert.equal(saved.lyrics,null)
    } else await assert.rejects(result)
    assert.equal(calls,1)
  }
})

test('same progressive threshold for binary stream and fragmented detailed SSE before completion',{timeout:5000},async()=>{
  for(const detailed of [false,true]) {
    const feed=progressive('test')
    let controller
    const encode=part=>detailed?event(part):part
    const started=performance.now()
    const pending=compose('fixture',3,'test',async()=>new Response(new ReadableStream({start(c){
      controller=c
      setTimeout(()=>c.enqueue(encode(bytes.subarray(0,24000))),25)
      setTimeout(()=>c.enqueue(encode(bytes.subarray(24000,48000))),50)
    }}),{headers:{'content-type':detailed?'text/event-stream':'audio/mpeg'}}),feed,detailed)
    await feed.ready
    console.log(detailed?'detailed':'binary','fixture ms to playable',Math.round(performance.now()-started))
    assert(feed.available)
    controller.enqueue(encode(bytes.subarray(48000)))
    controller.close()
    assert.deepEqual((await pending).audio,bytes)
  }
})

test('an unexpected binary response must also be a complete recording without a progressive listener',async()=>{
  await assert.rejects(compose('fixture',3,'test',async()=>new Response(bytes.subarray(0,-30),
    {headers:{'content-type':'audio/mpeg'}}),undefined,true),/Incomplete recording/)
})
