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

test('merged instructions cannot overwrite local timing, silence or words',async()=>{
  for (const edit of [
    a=>a.positive.push('90 BPM'),a=>a.positive.push('3/4'),
    a=>a.positive.push('Big drums throughout'),a=>a.negative.push('piano'),
    a=>a.positive.push('Female rap vocals throughout'),
    a=>a.sections[6].positive[2]='Reverb tail to 96 seconds',
    a=>a.sections[1].lyrics='Switch to distorted guitar and bring the drums in',
    a=>a.sections[2].lyrics='Lift'
  ]) {
    const copy=structuredClone(response)
    edit(copy)
    await assert.rejects(inspectPlan(prompt,copy),String(edit))
  }
})

test('short sources keep their meter, language, lead and exclusions without a roadmap',async()=>{
  const part={name:'Body',seconds:null,bars:null,positive:['Piano'],negative:[],lyrics:''}
  const data={...response,sections:[part],lyricMode:'none'}
  const music=await inspectPlan('Piano 90 BPM, 3/4',data,20)
  const styles=music.body.composition_plan.chunks[0].positive_styles
  assert(styles.includes('90 BPM') && styles.includes('3/4'))
  await assert.rejects(inspectPlan('No drums, just piano',data,20))
  for (const [input,voice] of [['Spanish rap','English rap'],['Melodic rap over piano','Female singing']]) {
    await assert.rejects(inspectPlan(input,{...response,sections:[{...part,lyrics:'Sample line',positive:['Piano',voice]}]},20))
  }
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

test('restore scoped production cues and accept compatible decay timing and subdivisions',async()=>{
  const input=prompt.replace('A close piano','Filter cutoff and wide reverb. A close piano')
    .replace('double-time drums','double-time drums with percussion')
  const data=structuredClone(response)
  data.sections[3].positive[0]='Instrumental drums in double-time with 1/8 and 1/16 edits'
  data.sections[6].positive[2]='Reverb tail lasting 4.62 seconds to 108 seconds'
  data.sections[6].negative.push('rhythmic tail')
  const {body}=await inspectPlan(input,data)
  const chunks=body.composition_plan.chunks
  assert.match(chunks[0].positive_styles.join(' '),/filter cutoff.*wide reverb/i)
  assert.match(chunks[3].positive_styles.join(' '),/switch to double-time.*percussion/i)
  assert.doesNotMatch(chunks[1].positive_styles.join(' '),/cutoff|reverb|switch|percussion/i)
  for (const edit of [
    a=>a[6].negative.push('tail'),a=>a[6].positive.push('end at 90 seconds'),
    a=>a[3].negative.push('percussion'),a=>a[3].positive.push('6/8')
  ]) {
    const copy=structuredClone(data)
    edit(copy.sections)
    await assert.rejects(inspectPlan(input,copy))
  }
})
