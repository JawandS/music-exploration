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

import {createRecipe} from '../recipe.js'
test('seeded SDK stream handles terminal metadata and encoder padding but rejects truncation',async()=>{
  const recipe=createRecipe({seconds:132,chunks:Array.from({length:2},()=>({text:'',duration_ms:66000,positive_styles:['Synthetic fixture'],negative_styles:[],context_adherence:'high'}))})
  const full=mp3(132)
  const padded=Buffer.concat([full,mp3(.144)])
  for(const [audio,tail,ok] of [
    [full,'event: complete\ndata: {}\n\nevent: optional\ndata: {',true],
    [full,'event: song_metadata\ndata: {',true],
    [padded,'data: [DONE]\n',true],
    [full.subarray(0,-1),'event: complete\ndata: {}\n\n',false],
    [full.subarray(0,-240*576),'data: [DONE]\n\n',false],
    [full,'event: audio_chunk\ndata: {',false],
    [full,'event: error\ndata: {}\n\n',false]
  ]) {
    let calls=0
    const result=compose('',132,'fake',async(url,options)=>{
      calls++
      assert.deepEqual(JSON.parse(options.body),recipe.payload)
      const body=Buffer.concat([event(audio.subarray(0,48000),[valid]),event(audio.subarray(48000)),Buffer.from(tail)])
      return new Response(new ReadableStream({start(controller){
        for(let i=0;i<body.length;i+=16381) controller.enqueue(body.subarray(i,i+16381))
        controller.close()
      }}),{headers:{'content-type':'text/event-stream'}})
    },undefined,true,recipe)
    if(ok) assert.deepEqual((await result).audio,audio)
    else await assert.rejects(result)
    assert.equal(calls,1)
  }
})

import {draftLyrics} from '../performance.js'
test('overlaps and isolated invalid tokens preserve safe sync without inventing a timeline',async()=>{
  const sequence=['A','B','<private>','D','E'].map((word,i)=>({word,start_ms:i*200,end_ms:i*200+220}))
  for(const [slice,ok] of [[sequence,true],[sequence.concat(valid),false],[sequence.map((v,i)=>({...v,start_ms:i,end_ms:2500+i})),false]]) {
    const body=event(bytes,slice)
    const result=await compose('',3,'fake',async()=>new Response(body,{headers:{'content-type':'text/event-stream'}}),null,true)
    if(ok) {
      assert.deepEqual(result.lyrics.map(x=>x.word),['A','B','D','E'])
      assert.equal(result.lyrics[0].end_ms,200)
    } else assert.equal(result.lyrics,null)
  }
})
test('static lyrics require a dedicated clean generated block',()=>{
  const clean={prompt:'Fixture request',refinedPrompt:'Private direction\n\nLyrics:\n[Verse]\nOne line\nAnother line'}
  assert.deepEqual(draftLyrics(clean),{draft:'One line\nAnother line'})
  for (const patch of [{enhance:false},{prompt:'Lyrics: One line'},{prompt:'One line'},
    {choices:{voice:'instrumental'}},{refineFailed:true},...['\nhttps://example.org','\n[Style] private notes','\n123 BPM','\nFixture request'].map(x=>({refinedPrompt:clean.refinedPrompt+x}))]) {
    assert.equal(draftLyrics({...clean,...patch}),undefined)
  }
})
test('draft screening rejects embedded names and short supplied text',()=>{
  for(const [prompt,text] of [['Do not use Amelia Finch','Oh Amelia Finch come home\nWe are waiting still'],
    ['Sing exactly these lines only: Aha\nOkay','Aha\nOkay'],['Sing these lines: 马丽\n你好','马丽\n你好']]){
    assert.equal(draftLyrics({prompt,refinedPrompt:'Quiet keys\n\nLyrics:\n'+text}),undefined)
  }
})
