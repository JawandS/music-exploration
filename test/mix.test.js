import test from 'node:test'
import assert from 'node:assert/strict'
import { indexSong } from '../public/catalog.js'
import { createMix, enqueueManual, moveTrack, steer } from '../public/mix.js'

const song = (id,prompt='',rating=null) => ({id,prompt,rating,title:id,seconds:30})
const catalog = (...songs) => new Map(songs.map(song=>[song.id,{song,index:indexSong(song)}]))
const ids = queue => queue.map(track=>track.id)
const radio=()=>createMix(()=>0)
const picks=(library,text)=>radio().rank(library,[],null,steer(null,text)).matches

test('mood beats a favorites-first baseline, with no unrelated filler',()=>{
  const favorite=song('A','bright folk','like')
  const library=catalog(favorite,song('B','calm folk'),song('C','bright jazz'),
    song('D','calm jazz'),song('E','piano bossa nova'))
  const cases=[['bright folk','A'],['calm folk','B'],['happy jazz','C'],
    ['relaxed jazz','D'],['bossa nova','E']]
  const correct=select=>cases.filter(([text,id])=>select(text)===id).length
  assert.equal(correct(()=>favorite.id),1)
  assert.equal(correct(text=>picks(library,text)[0]?.id),5)
  assert.deepEqual(picks(library,'French horn quintet'),[])
  assert.deepEqual(picks(catalog(song('Jazz','Lyrics: calm jazz')),'calm jazz'),[])
})

test('carry relative changes through builder traits, reset abruptly, bound input',()=>{
  const initial=steer(null,'slow jazz, no vocals',{bass:'heavy',energy:'intense'})
  const faster=steer(initial,'A little faster')
  const lighter=steer(faster,'Less bass')
  assert.deepEqual(lighter.choices,{voice:'instrumental',energy:'intense',pace:'fast',bass:'light'})
  assert.match(lighter.mood,/jazz/)
  assert.doesNotMatch(lighter.mood,/slow/)
  const fit={...song('fit','instrumental jazz'),choices:lighter.choices}
  const wrong={...fit,id:'wrong',choices:{...lighter.choices,bass:'heavy'}}
  const rank=radio().rank(catalog(wrong,fit),[],null,lighter)
  assert.deepEqual(ids(rank.matches),['fit'])
  assert.deepEqual(rank.candidates,['fit'])
  assert.deepEqual(steer(lighter,'Bright folk'),{mood:'Bright folk',choices:undefined,original:false})
  assert.throws(()=>steer(null,'a'.repeat(501)))
})

test('explicit novelty suppresses instant replays and preserves hard exclusions',()=>{
  const initial=steer(null,'jazz without vocals, no drums')
  const next=steer(initial,'Something different')
  assert.equal(next.original,true)
  assert.equal(next.choices.voice,'instrumental')
  assert.doesNotMatch(next.mood,/jazz/)
  assert.equal(steer(next,'more bass').original,false)
  const eligible=song('a','Instrumental jazz')
  const tracks=catalog(eligible,song('b','jazz with singing'),song('c','Jazz'),
    song('d','Instrumental jazz with drums'),song('e','Instrumental jazz\n\nLyrics: hello'),
    song('f','jazz rap'),song('g','jazz instrumental with a vocal hook'))
  for (const intent of [initial,next]) {
    const result=radio().rank(tracks,[],null,intent)
    assert.deepEqual(result.candidates,['a'])
    assert.deepEqual(ids(result.matches),intent.original ? [] : ['a'])
  }
})

test('blank starts vary genres. Taste learns from ratings, listening and skips',()=>{
  const library=catalog(song('a','jazz'),song('b','jazz'),song('c','folk'),song('d','folk'))
  const mix=radio()
  assert.deepEqual(ids(mix.rank(library,[],null).matches),['a','c','b','d'])
  mix.finish('c',.95)
  assert.equal(mix.rank(library,[],null).matches[0].id,'d')
  mix.finish('a',.05)
  assert(!mix.rank(library,[],song('x')).candidates.includes('a'))
  mix.reset()
  const favorite=song('fav','folk','like')
  const voted=catalog(song('a','jazz'),song('b','folk'),favorite,song('no','jazz','dislike'))
  assert.deepEqual(mix.rank(voted,[],favorite).candidates,['b','a'])
})

test('avoid immediate repeats, relax recency for tiny pools and bound planner inputs',()=>{
  const a=song('a'),b=song('b'),c=song('c'),d=song('d')
  const mix=radio()
  assert.deepEqual(mix.rank(catalog(),[],null).matches,[])
  assert.deepEqual(mix.rank(catalog(a),[],a).matches,[])
  mix.finish('a',1)
  assert.deepEqual(mix.rank(catalog(a),[],null).matches,[])
  assert.deepEqual(mix.rank(catalog(a,b),[],b).matches,[a])
  mix.finish('b',1)
  assert.deepEqual(mix.rank(catalog(a,b,c,d),[],c).candidates,['d','a','b'])
  for(let n=0;n<20;n++) mix.finish('heard'+n,1)
  const result=mix.rank(catalog(...Array.from({length:20},(_,n)=>song('pick'+n))),[],null)
  assert.equal(result.recent.length,10)
  assert.equal(result.candidates.length,10)
})

test('manual order, identities, pending jobs and promoted songs survive ranking and Stop',()=>{
  const mix=radio()
  const pending={ready:false,pending:true,requestId:'p'}
  const automatic=id=>({...song(id),auto:true,ready:true})
  const second=automatic('b')
  const queue=[pending,automatic('a'),second,automatic('c')]
  enqueueManual(queue,song('a'))
  assert.deepEqual(ids(queue),[undefined,'a','b','c'])
  assert(moveTrack(queue,2,1))
  const library=catalog(...'abcdefp'.split('').map(id=>song(id)))
  mix.remove('d')
  mix.remove('e')
  const result=mix.rank(library,queue,null)
  assert.deepEqual(result.candidates,['f'])
  assert.equal(queue[0],pending)
  assert.equal(queue[1],second)
  mix.stop(queue)
  assert.deepEqual(ids(queue),[undefined,'b','a'])
  assert.equal(queue[0],pending)
  assert.equal(queue[1],second)
  mix.reset()
  assert(mix.rank(library,queue,null).candidates.includes('d'))
})

test('cached builder direction constrains candidates and can opt out of novelty for saved-only playback',()=>{
  const songs=catalog(song('vocal','Sung jazz'),song('unknown','Jazz'),
    {...song('instrumental','Jazz'),choices:{voice:'instrumental'}},
    song('conflict','Instrumental jazz with guest singer'))
  const intent=steer(null,'A new song with jazz',{voice:'instrumental'})
  const mix=radio()
  assert.deepEqual(mix.rank(songs,[],null,intent).matches,[])
  const saved=mix.rank(songs,[],null,{...intent,original:false})
  assert.deepEqual(saved.candidates,['instrumental'])
  assert.deepEqual(ids(saved.matches),['instrumental'])
  assert.equal(intent.original,true)
})
