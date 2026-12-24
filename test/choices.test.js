import test from 'node:test'
import assert from 'node:assert/strict'
import {clearText,disagreements,readChoices,resolveText,vocalIntent} from '../public/choices.js'

test('explicit delivery wins over silence only after a decision, in both directions',()=>{
  for (const [voice,text,value] of [
    ['instrumental','Melodic rap','rap'],['instrumental','Processed rap without exposed clean vocals','rap'],
    ['instrumental','Wordless vocals',null],['instrumental','Wordless vocal chops','chopped'],
    ['instrumental','Rapped verses with a sung chorus',null],['instrumental','Sing about the sea','sung'],
    ['rap','No rap',null],['sung','Without any vocals','instrumental'],['chopped','Strictly instrumental','instrumental'],
    ['rap','Sung hook','sung'],['sung','Rapping','rap']
  ]) {
    const choices={voice,energy:'intense'}
    assert.deepEqual(disagreements(choices,text),[{field:'voice',value}],text)
    assert.throws(()=>readChoices(choices,text))
    assert.deepEqual(readChoices(choices,text,['voice']),choices)
    const cleaned=resolveText(text,choices,['voice'])
    assert.deepEqual(readChoices(choices,cleaned),choices,text)
    assert.equal(resolveText(text,choices,['energy']),text)
  }
})

test('keep section-specific requests, mixed delivery, texture restrictions and ambiguous genre cues',()=>{
  for (const [voice,text] of [
    ['rap','Rap with a sung hook'],['sung','Rapped verses, then a sung hook'],
    ['rap','No singing, just melodic rap'],['rap','Processed rap, no vocal stutters or exposed clean vocals'],
    ['rap','No vocals in the intro, then rap'],['sung','Instrumental break and instrumental backing'],
    ['instrumental','A rap beat'],['instrumental','Rap instrumental'],['instrumental','No singing or choir'],
    ['instrumental','No lyrics'],['instrumental','Hip hop with hard drums'],['sung','Wordless humming']
  ]) {
    assert.deepEqual(disagreements({voice},text),[],text)
  }
  assert.equal(vocalIntent('Wordless vocals'),'texture')
  assert.equal(vocalIntent('Melodic rap'),'lyrics')
  assert.equal(vocalIntent('Rap beat'),'open')
})

test('keep overrides edit only the affected dimensions in production directions',()=>{
  const text='Slow tempo, driving groove, heavy bass, high energy, melodic rap over cello. Lyrics:\nNo vocals\nFast tempo'
  const choices={pace:'fast',groove:'loose',bass:'light',energy:'calm',voice:'sung'}
  assert.deepEqual(disagreements(choices,text),[
    {field:'groove',value:'driving'},{field:'bass',value:'heavy'},{field:'pace',value:'slow'},
    {field:'energy',value:'intense'},{field:'voice',value:'rap'}
  ])
  assert.throws(()=>readChoices(choices,text,['voice']))
  const clean=resolveText(text,choices,['pace','voice'])
  assert.equal(clean,'driving groove, heavy bass, high energy, over cello. Lyrics:\nNo vocals\nFast tempo')
  assert.deepEqual(disagreements({pace:'slow',voice:'rap'},text),[])
  assert.deepEqual(disagreements({pace:'slow',energy:'intense'},'Avoid a fast tempo and use calm strings.'),[])
  assert.deepEqual(disagreements({pace:'slow'},'Fast snare and slow verses'),[])
})

test('keeping instrumental suppresses lyric requests without touching the draft or unrelated directions',()=>{
  for (const block of ['Lyrics:\nSing it','[Verse]\nFirst line','Rap "First line"','Sing these lines: “First line”','Lyrics are “First line”']) {
    const prompt='Distant bells. '+block
    const choices={voice:'instrumental'}
    assert.throws(()=>readChoices(choices,prompt),/lyrics/)
    assert.equal(resolveText(prompt,choices,['voice']),'Distant bells.')
    assert.equal(resolveText(prompt,choices,[]),prompt)
  }
})

test('switching a quoted delivery preserves words, punctuation and unrelated directions',()=>{
  const text='Soft piano. Rap "No vocals, fast tempo" with a quiet ending.'
  const choices={voice:'sung',pace:'slow'}
  assert.deepEqual(disagreements(choices,text),[{field:'voice',value:'rap'}])
  const clean=resolveText(text,choices,['voice'])
  assert.equal(clean,'Soft piano. Perform "No vocals, fast tempo" with a quiet ending.')
  assert.deepEqual(readChoices(choices,clean),choices)
})

test('clearing stale idea fields leaves other cues and untouched ideas intact',()=>{
  assert.equal(clearText('Instrumental. Heavy bass, slow tempo.',['voice']),'Heavy bass, slow tempo.')
  assert.equal(clearText('No vocals. Slow tempo. Soft piano.',['voice','pace']),'Soft piano.')
  assert.equal(clearText('“Open doors,” bright piano!',['voice']),'“Open doors,” bright piano!')
})

test('joined global vocal exclusions work in either order and negated lead cues stay open',()=>{
  for (const prompt of ['No singing or vocals','No vocals or singing','Avoid rapping and voices','No singing, rapping or vocals']) {
    assert.throws(()=>readChoices({voice:'rap'},prompt),/voice/)
    assert.deepEqual(disagreements({voice:'rap'},prompt),[{field:'voice',value:'instrumental'}])
    assert.equal(vocalIntent(prompt),'instrumental')
    assert.equal(resolveText(prompt,{voice:'rap'},['voice']),'')
  }
  for (const prompt of ['No rap lyrics','No singing or rap lyrics','No rap, only piano','Avoid sung verses']) {
    assert.equal(vocalIntent(prompt),'open',prompt)
  }
})
