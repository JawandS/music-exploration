import test from 'node:test'
import assert from 'node:assert/strict'
import {cleanTags,indexSong,matches} from '../public/catalog.js'

test('combined words and filters find mixed and untagged songs',()=>{
  const song=indexSong({title:'Café road',prompt:'Slow jazz with a warm guitar. No rap.',refinedPrompt:'Dreamy folk with brass'})
  assert.deepEqual(song.tags,{genre:['Folk','Jazz'],mood:['Dreamy','Warm']})
  assert(matches(song,'BRASS cafe guitar',{genre:'jazz',mood:'dreamy'}))
  assert(!matches(song,'brass',{genre:'rap'}))
  assert(matches(indexSong({title:'One',prompt:'Plucked strings'}),'str one',{}))
})

test('private overrides can be empty, removed, or used for search',()=>{
  const song={prompt:'Hip-hop in a mellow mood'}
  const tags=cleanTags({genre:['Percussive','percussive'],mood:['Dawn']})
  assert.deepEqual(tags.genre,['percussive'])
  assert(matches(indexSong({...song,tags}),'dawn',{genre:'percussive'}))
  assert(!matches(indexSong({...song,tags}),'',{mood:'mellow'}))
  assert.deepEqual(indexSong({...song,tags:{genre:[],mood:[]}}).tags.genre,[])
  assert.deepEqual(indexSong({...song,tags:null}).tags.genre,['Hip-hop'])
  for(const value of [undefined,42,{},[null],['a,b'],['a'.repeat(33)],Array(9).fill('a')]){
    assert.throws(()=>cleanTags({genre:value,mood:[]}))
  }
})

import {shortTitle} from '../public/ui.js'
test('presentation hides only the generated suffix and retains the original title',()=>{
  const song={title:'Ruby Echo · 4FA0'}
  assert.equal(shortTitle(song),'Ruby Echo')
  assert.equal(song.title,'Ruby Echo · 4FA0')
  assert.equal(shortTitle({title:'Side A · Blue Moon'}),'Side A · Blue Moon')
})

test('favorite results intersect query and genres without new metadata',()=>{
  for(const rating of ['like','dislike',null]){
    const song=indexSong({title:'Neon Shop',prompt:'Moody jazz with a brushed snare',rating})
    assert.equal(matches(song,'snare',{genre:'jazz',mood:'moody',favorites:true}),rating==='like')
    assert(!matches(song,'horn',{favorites:true}))
    assert(!matches(song,'',{genre:'disco',favorites:true}))
  }
})
