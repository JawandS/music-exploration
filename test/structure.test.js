import test from 'node:test'
import assert from 'node:assert/strict'
import {inspect,compile} from '../arrangement.js'
import {prompt,sections} from '../scripts/producer-fixture.mjs'
const empty={name:'',bars:null,seconds:null,positive:[],negative:[],lyrics:''}
const lengths=chunks=>chunks.map(c=>c.duration_ms)

test('bar ranges use exact cumulative timing, preserving the final cutoff and decay past bar 56',()=>{
  assert.ok(prompt.indexOf('half-time')>500)
  const source=inspect(prompt)
  assert.deepEqual([source.bpm,source.meter,source.seconds,source.tail],[130,'4/4',108,true])
  assert.deepEqual(source.sections.map(p=>p.bars),[8,8,8,8,8,8,8])
  const chunks=compile(source,sections,108)
  assert.deepEqual(lengths(chunks),[14769,14769,14770,14769,14769,14769,19385])
  for (const [i,c] of chunks.entries()) {
    assert.deepEqual(c.positive_styles.slice(0,3),[sections[i].name,'130 BPM','4/4'])
    assert.equal(c.context_adherence,'high')
    assert.equal(c.text,sections[i].lyrics)
    assert.deepEqual(c.negative_styles,sections[i].negative)
  }
  assert.match(chunks[5].positive_styles.join(' '),/half-time/)
  assert.doesNotMatch(chunks[5].positive_styles.join(' '),/double-time/)
  assert.match(chunks.at(-1).positive_styles.join(' '),/cutoff at bar 56.*tail/)
})

test('structural losses, wrong order and inconsistent timing fail before review',()=>{
  for (const edit of [
    a=>a.pop(),a=>a.reverse(),a=>a[3].bars=7,a=>a[4].name='Drop',
    a=>a[1].positive.push('125 BPM'),a=>a[1].positive.push('3/4'),
    a=>a[1].lyrics='x'.repeat(201)
  ]) {
    const copy=structuredClone(sections)
    edit(copy)
    assert.throws(()=>compile(inspect(prompt),copy,108),/Invalid arrangement/,String(edit))
  }
  assert.throws(()=>compile(inspect(prompt),sections,100))
  assert.throws(()=>inspect(prompt.replace('17–24','16–24')))
})

test('full names distinguish neighboring drops and production headings reset scope',()=>{
  const source=inspect(`4/4, 120 BPM. Total 16 seconds
Bars 1-4 (Drop A with strings): Violin.
Bars 5-8 (Drop B with keys): Piano.
SOUND DESIGN
Hook: A close choir.
Verse: A distant bass.
Drop: No guitar.
MIX
Keep the drum transients clear.`)
  assert.deepEqual(source.sections.map(s=>s.name),['Drop A with strings','Drop B with keys'])
  assert.equal(source.sections[1].cues,'Piano No guitar.')
  assert.match(source.global,/Hook:.*\nVerse:.*\nMIX/)
  const parts=source.sections.map(({name,bars,cues})=>({...empty,name,bars,positive:[name,cues.split(' No')[0]],negative:['guitar']}))
  assert.deepEqual(lengths(compile(source,parts,16)),[8000,8000])
})

test('unequal named bars, explicit seconds and timestamp ranges use the original section order',()=>{
  for (const input of [
    '120 BPM, 4/4.\nIntro: 4 bars, piano.\nBridge: 8 bars, brass.',
    'Intro (8 seconds): Piano.\nBridge (16 seconds): Brass.',
    '0:00–0:08 Intro — Piano.\n0:08–0:24 Bridge — Brass.',
    '0–8s Intro: Piano.\n8–24s Bridge: Brass.'
  ]) {
    const source=inspect(input)
    assert.deepEqual(source.sections.map(s=>s.name),['Intro','Bridge'],input)
    const parts=source.sections.map(({name,bars,seconds,cues})=>({...empty,name,bars,seconds,positive:[cues]}))
    assert.deepEqual(lengths(compile(source,parts,24)),[8000,16000])
    assert.throws(()=>compile(source,parts,25))
  }
})

test('sparse lyrics and invented sections stay separate from producer instructions',()=>{
  const lyrics='[Verse]\nOne line\n[Chorus]\nAnother line'
  for (const input of ['','Soft piano',lyrics,'Verse: We arrive\nChorus: We return','Lyrics:\n'+lyrics,'Lyrics:\nBars 1–8: Intro — words']) {
    assert.deepEqual(inspect(input).sections,[])
  }
  assert.deepEqual(compile(inspect(''),[{...empty,lyrics:'[Verse]\nOne line'}],3),[
    {duration_ms:3000,text:'[Verse]\nOne line',positive_styles:[],negative_styles:[],context_adherence:'high'}])
  assert.deepEqual(lengths(compile(inspect(''),Array(5).fill(empty),600)),Array(5).fill(120000))
  assert.deepEqual(lengths(compile(inspect(''),[{...empty,seconds:4},empty],10)),[4000,6000])
  assert.throws(()=>compile(inspect(''),[empty],121))
  assert.throws(()=>compile(inspect(''),[empty,empty],5))
  assert.throws(()=>compile(inspect(''),Array(31).fill(empty),100))
})

test('an explicitly repeated refrain can keep its local direction',()=>{
  const source=inspect('Chorus: 6 seconds, warm piano.\nChorus: 6 seconds, warm piano.')
  const part={...empty,name:'Chorus',seconds:6,positive:['Warm piano']}
  assert.deepEqual(lengths(compile(source,[part,part],12)),[6000,6000])
})

test('local performers and late hook, verse and drop notes reach only their named sections',()=>{
  const source=inspect(`120 BPM, 4/4
Bars 1–4 (Verse — male rap): Guitar.
Bars 5–8 (Hook — female): Piano.
Bars 9–12 (Drop): Instrumental brass.
SOUND DESIGN
Hook: Spanish singing with delay.
Verse: English lyrics with echo.
Drop: Switch to half-time drums.`)
  const parts=source.sections.map(({name,bars},i)=>({...empty,name,bars,lyrics:i===2?'':'Example',
    positive:[['Male rap, guitar, English, echo'],['Female singing, piano, Spanish, delay'],['Instrumental brass, switch to half-time drums']][i]}))
  assert.equal(compile(source,parts,24).length,3)
  assert.doesNotMatch(source.sections[2].cues,/lyrics|singing/)
  assert.match(source.sections[1].cues,/Spanish singing/)
  assert.match(source.sections[0].cues,/English lyrics/)
  assert.match(source.sections[2].cues,/half-time drums/)
})
