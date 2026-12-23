import test from 'node:test'
import assert from 'node:assert/strict'
import { indexSong } from '../public/catalog.js'
import { createMix, enqueueManual, moveTrack } from '../public/mix.js'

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
