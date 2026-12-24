import test from 'node:test'
import assert from 'node:assert/strict'
import { indexSong } from '../public/catalog.js'
import { createMix, enqueueManual, moveTrack, soundKey } from '../public/mix.js'

test('favorites start first, exclude dislikes, unavailable, removed, previous and current songs',()=>{
  const mix=createMix(()=>0)
  const catalog=new Map(['like',null,'dislike',null,null].map((rating,id)=>{
    const song={id:String(id),rating,prompt:id===4?'jazz':'folk',available:id!==3}
    return [song.id,{song,index:indexSong(song)}]
  }))
  const picks=(queue=[],active)=>mix.picks(catalog,queue,active).map(s=>s.id)
  assert.deepEqual(picks(),['0','1','4'])
  assert.deepEqual(picks([{id:'1'}],{id:'0'}),['4'])
  mix.remove('4')
  mix.finish('0',.9)
  assert.deepEqual(picks([], {id:'1'}),[])
  mix.restart()
  assert.deepEqual(picks(),['0','1'])
  mix.reset()
  assert.equal(picks().length,3)
})

test('explicit adds replace suggestions and reordering accepts a suggestion',()=>{
  const queue=[{id:'pending'}, {id:'a',auto:true},{id:'b',auto:true}]
  enqueueManual(queue,{id:'b'})
  assert.deepEqual(queue.map(s=>s.id),['pending','b','a'])
  assert.equal(moveTrack(queue,2,1),true)
  assert.equal(queue.some(item=>item.auto),false)
  assert.equal(moveTrack(queue,0,3),false)
})

function catalogOf(...rows) {
  return new Map(rows.map(([id,prompt,rating,choices])=>{
    const song={id,prompt,rating,choices}
    return [id,{song,index:indexSong(song)}]
  }))
}

test('continuity outranks an unrelated favorite even on discovery turns and changes with the listener',()=>{
  const catalog=catalogOf(['current','Dark intense phonk'],['favorite','Soft acoustic folk','like'],
    ['close','Dark intense phonk'],['next','Dark phonk'],['outsider','Sunny jazz'])
  const mix=createMix(()=>0)
  const pair=active=>mix.picks(catalog,[],active,{},2).slice(0,2).map(s=>s.id)
  // Previously [favorite, close], then [favorite, outsider].
  assert.deepEqual(pair({id:'current'}),['close','next'])
  assert.deepEqual(pair({id:'current'}),['close','next'])
  assert.equal(pair({id:'stream',prompt:'Soft folk'})[0],'favorite')
  assert.equal(pair(null)[0],'favorite')
})

test('nearby unrated discoveries work across genres; never choose a distant or heard discovery',()=>{
  const catalog=catalogOf(['favorite','Dark trap','like'],['other','Bright country'],
    ['heard','Dark hip-hop'],['new','Dark trap'])
  const mix=createMix(()=>0)
  const pick=()=>mix.picks(catalog,[],{id:'live',prompt:'Dark phonk'},{songs:{heard:{heard:true}}},1)[0]
  for (let turn=0;turn<3;turn++) assert.equal(pick().id,'favorite')
  const discovery=pick()
  assert.equal(discovery.id,'new')
  assert.equal(discovery.discovery,true)
  mix.remove('new')
  for (let turn=0;turn<4;turn++) assert.equal(pick().id,'favorite')
})

test('each independent trait favors known matches and leaves missing evidence neutral',()=>{
  for (const [key,yes,no] of [['groove','loose','driving'],['bass','heavy','light'],['pace','slow','fast'],
    ['voice','instrumental','sung'],['energy','intense','calm']]) {
    const catalog=catalogOf(['wrong','','like',{[key]:no}],['absent',''],['match','',null,{[key]:yes}])
    const active={id:'playing',choices:{[key]:yes}}
    assert.deepEqual(createMix(()=>0).picks(catalog,[],active).map(s=>s.id),['match','absent','wrong'],key)
  }
  const catalog=catalogOf(['different','',null,{bass:'light'}],['known','',null,{bass:'heavy'}])
  assert.equal(createMix(()=>0).picks(catalog,[],{prompt:'Heavy bass at a slow tempo'})[0].id,'known')
})

test('ignore singable words and excluded styles, including joined lists and explicit instrumental intent',()=>{
  const active={id:'live',prompt:'No vocals, dark phonk. Avoid jazz, folk or rap. Lyrics: warm acoustic folk'}
  const catalog=catalogOf(['banned','Dark folk','like'],['lyric','Rain. [Hook] Dark phonk. Instrumental.','like'],
    ['negative','Dark. No phonk.','like'],['match','',null,{voice:'instrumental',style:'Phonk',mood:'dark'}],
    ['sung','Dark phonk','like',{voice:'sung'}])
  const picks=createMix(()=>0).picks(catalog,[],active).map(s=>s.id)
  assert.deepEqual(picks.slice(0,3),['match','sung','lyric'])
  assert.equal(soundKey({prompt:'Rain'}),soundKey({prompt:'Rain. Lyrics: dark phonk. Heavy bass. Rap'}))
  assert.equal(soundKey({prompt:'Rain'}),soundKey({prompt:'Rain. [Verse] wild jazz'}))
})

test('stream key changes for new musical details only and does not modify the queue',()=>{
  const stream={id:'live',prompt:'Clouds',streaming:true}
  const key=soundKey(stream)
  Object.assign(stream,{public:true,rating:'like',title:'Dark phonk',cover:true,seconds:21,streaming:false})
  assert.equal(soundKey(stream),key)
  stream.refinedPrompt='Dark phonk. Lyrics: Jazz'
  assert.notEqual(soundKey(stream),key)
  const updated=soundKey(stream)
  stream.refinedPrompt='Dark phonk. Lyrics: Soft folk'
  assert.equal(soundKey(stream),updated)
  stream.choices={groove:'driving'}
  assert.notEqual(soundKey(stream),updated)
  const queue=[{id:'manual'},{requestId:'pending'},{id:'reordered'}]
  const prior=structuredClone(queue)
  const catalog=catalogOf(['manual','Dark phonk'],['reordered','Dark phonk'],['other','Jazz'],['close','Dark phonk'])
  assert.deepEqual(createMix(()=>0).picks(catalog,queue,stream).map(s=>s.id),['close','other'])
  assert.deepEqual(queue,prior)
})

test('dismiss a similar sound for three picks without losing prior-play and removal exclusions',()=>{
  const catalog=catalogOf(['dismiss','Dreamy jazz'],['similar','Dreamy jazz','like'],['near','Soft jazz'],['heard','Jazz'])
  const mix=createMix(()=>0)
  const pick=()=>mix.picks(catalog,[],{id:'live',prompt:'Jazz'},{},1)[0].id
  mix.finish('heard')
  assert.equal(pick(),'similar')
  mix.dismiss('dismiss',catalog.get('dismiss').index)
  for (let i=0;i<3;i++) assert.equal(pick(),'near')
  assert.equal(pick(),'similar')
  assert.deepEqual(mix.picks(catalog,[],{id:'live',prompt:'Jazz'}).map(s=>s.id),['similar','near'])
})

test('among compatible songs, local feedback and history can change the winner',()=>{
  const catalog=catalogOf(['like','Jazz','like',{bass:'heavy'}],['light','Jazz',null,{bass:'light'}],
    ['remote','Folk','like',{bass:'light'}])
  const state={profile:{entries:[
    {slot:'morning',trait:'bass',value:'light'},{slot:'night',trait:'bass',value:'heavy'}
  ]},songs:{light:{score:1},remote:{score:2}}}
  const pick=(active,slot)=>createMix(()=>0).picks(catalog,[],active,state,1,slot)[0].id
  assert.equal(pick({prompt:'Jazz'},'morning'),'light')
  assert.equal(pick({prompt:'Jazz'},'night'),'like')
  assert.equal(pick({prompt:'Jazz',choices:{bass:'heavy'}},'morning'),'like')
  assert.equal(pick(null,'morning'),'remote')
})
