import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectPlan} from '../scripts/inspect-plan.mjs'
import {prompt,sections} from '../scripts/producer-fixture.mjs'
import {repeatRecipe,sdkPlan} from '../recipe.js'

const response={
  brief:'A clear stereo image opens into a growing landscape.',positive:['Clear stereo image'],negative:[],
  title:'Last Tram from Astoria',alternateTitle:'Midnight Toll',lyricMode:'original',seconds:108,
  hasNamedReferences:false,references:[],sections
}
test('intercepted SDK request honors the final bars and keeps production instructions out of words',async()=>{
  const {body,query}=await inspectPlan(prompt,response)
  assert.deepEqual(query,{output_format:'mp3_48000_192'})
  assert.equal(body.model_id,'music_v2_5')
  assert.equal(body.with_timestamps,true)
  assert(Number.isSafeInteger(body.seed))
  assert(!body.prompt && !body.music_length_ms)
  const chunks=body.composition_plan.chunks
  assert.deepEqual(chunks.map(c=>c.duration_ms),[14769,14769,14770,14769,14769,14769,19385])
  const style=i=>chunks[i].positive_styles.join(' ')
  for (const c of chunks) {
    assert(c.positive_styles.includes('130 BPM') && c.positive_styles.includes('4/4'))
    assert(!c.positive_styles.includes(response.brief))
    assert.doesNotMatch(c.text,/bars|bpm|switch|cutoff|stereo|positive_styles/i)
  }
  assert.deepEqual(chunks.map(c=>c.text),['','Sample line','Línea de prueba','','Another sample','',''])
  assert.match(style(1),/English female rap/)
  assert.match(style(2),/Spanish male singing/)
  assert.match(style(3),/double-time drums/)
  assert.doesNotMatch(style(3),/half-time/)
  assert.match(style(5),/half-time drums.*guitar/)
  assert(chunks[5].negative_styles.includes('brass'))
  assert.match(style(6),/cutoff at bar 56.*tail/)
})

test('sparse, intentionally repeated, supplied words and unequal sections reach the same SDK',async()=>{
  const part=(name,seconds,positive,lyrics='')=>({name,positive,negative:[],seconds,bars:null,lyrics})
  for (const [source,parts,times] of [
    ['Hazy sunset',[part('Intro',null,['Bowed strings'])],[20000]],
    ['Repeat exactly.\nIntro: 10 seconds, piano.\nOutro: 10 seconds, piano.',
      [part('Intro',10,['Dry piano']),part('Outro',10,['Dry piano'])],[10000,10000]],
    ['Intro: 5 seconds, piano.\nBridge: 15 seconds, brass.',
      [part('Intro',5,['Dry piano']),part('Bridge',15,['Muted brass'])],[5000,15000]],
    ['Lyrics:\nSolo texto de prueba',[part('',null,['Spanish singing'],'Solo texto de prueba')],[20000]]
  ]) {
    const music=await inspectPlan(source,{...response,sections:parts,lyricMode:parts[0].lyrics?'supplied':'none'},20)
    const chunks=music.body.composition_plan.chunks
    assert.deepEqual(chunks.map(c=>c.duration_ms),times)
    for (let i=0;i<chunks.length;i++) {
      assert(chunks[i].positive_styles.includes(parts[i].positive[0]))
      assert.equal(chunks[i].text,parts[i].lyrics)
    }
  }
})

test('version one arrangements play again without recompiling prose',async()=>{
  const old={version:1,seconds:5,format:'mp3_48000_192',payload:{model_id:'music_v2_5',seed:5,with_timestamps:true,
    composition_plan:{chunks:[{duration_ms:5000,text:'',context_adherence:'high',positive_styles:['Dry drums.'],negative_styles:['strings']}]}}}
  const copy=await repeatRecipe(old,{id:'fixture'})
  assert.deepEqual(copy.payload,old.payload)
  assert.deepEqual(sdkPlan(copy),sdkPlan(old))
})

test('shared numeric tempo and meter must agree with the source',async()=>{
  for (const edit of [
    a=>a.positive.push('90 BPM'),a=>a.positive.push('3/4'),
  ]) {
    const copy=structuredClone(response)
    edit(copy)
    await assert.rejects(inspectPlan(prompt,copy),String(edit))
  }
})

test('short sources keep their meter without a roadmap',async()=>{
  const part={name:'Body',seconds:null,bars:null,positive:['Piano'],negative:[],lyrics:''}
  const data={...response,sections:[part],lyricMode:'none'}
  const music=await inspectPlan('Piano 90 BPM, 3/4',data,20)
  const styles=music.body.composition_plan.chunks[0].positive_styles
  assert(styles.includes('90 BPM') && styles.includes('3/4'))
})

test('manual lead preference stays out of contrasting roles and instrumental sections',async()=>{
  const {creative}=await import('../creative.js')
  const {readChoices}=await import('../public/choices.js')
  const ai=creative('fixture',async()=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(response)}]}]}))
  const choices=readChoices({voice:'rap'},prompt)
  const plan=await ai.refine(prompt,108,[],choices)
  const chunks=plan.recipe.payload.composition_plan.chunks
  assert.match(chunks[1].positive_styles.join(' '),/voice: rap/)
  for (const i of [0,2,3,5,6]) assert.doesNotMatch(chunks[i].positive_styles.join(' '),/voice: rap/)
})

test('source timing and qualified production bans survive varied roadmap summaries',async()=>{
  const data=structuredClone(response)
  for (const p of data.sections) p.bars=null
  data.sections[0].name='Intro (Bars 1–8)'
  data.sections[1].negative=['large echo on the rap lead']
  data.sections[2].positive.push('Instrumental backing')
  data.sections[3].negative.push('soft kick')
  data.sections[6].positive[2]='Reverb lasting 4.6 seconds to 1:48'
  data.sections[6].negative.push('fade out')
  data.sections[6].seconds=19.385
  const source=prompt.replace('double-time drums','double-time drums and kick')
  const chunks=(await inspectPlan(source,data)).body.composition_plan.chunks
  assert(chunks[0].positive_styles.includes('Intro'))
  assert(chunks[3].negative_styles.includes('soft kick'))
  assert.match(chunks[6].positive_styles.join(' '),/4.6 seconds/)
  assert.equal(chunks[6].duration_ms,19385)
  for (const edit of [
    s=>s[0].name='Intro (Bars 2–9)',
    s=>s[6].seconds=25
  ]) {
    const copy=structuredClone(data)
    edit(copy.sections)
    await assert.rejects(inspectPlan(source,copy),String(edit))
  }
})

test('numeric clock labels are checked against section boundaries',async()=>{
  const data=structuredClone(response)
  data.sections[0].name='Intro (0:00–0:14.77)'
  const result=await inspectPlan(prompt,data)
  assert(result.body.composition_plan.chunks[0].positive_styles.includes('Intro'))
  for (const edit of [
    s=>s[0].name='Intro (0:01–0:14.77)',
    s=>s[0].positive.push('From 0:01 to 0:03 only')
  ]) {
    const copy=structuredClone(data)
    edit(copy.sections)
    await assert.rejects(inspectPlan(prompt,copy))
  }
})
