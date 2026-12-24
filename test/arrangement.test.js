import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {creative} from '../creative.js'
import {hints,preferences} from '../taste.js'
import {createRecipe,repeatRecipe} from '../recipe.js'
import {compose} from '../music.js'
import {mp3} from '../scripts/recording.mjs'

function profile(t) {
  const root=mkdtempSync(join(tmpdir(),'arrangement-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const db=preferences(root)
  return (action,...entries)=>db.update({action,revision:db.read().revision,event:randomUUID(),entries})
}
const evolving={trait:'variety',value:'evolving'}
const choices={groove:'loose',pace:'slow',energy:'steady',bass:'light',voice:'instrumental'}
function fixture(brief,lyrics='') {
  const calls=[]
  const ai=creative('fixture',async(_,options)=>{
    const body=JSON.parse(options.body)
    calls.push(body)
    const result=body.text.format.name==='song_idea' ? {prompt:brief,choices} :
      {brief,hasNamedReferences:false,references:[],lyrics,lyricMode:lyrics?'supplied':'none'}
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]})
  })
  return {ai,calls}
}

// Inspect the bytes submitted by the SDK. No live service or audible result.
async function submitted(prompt,recipe) {
  const calls=[]
  await compose(prompt,15,'fixture',async(_,options)=>{
    calls.push(JSON.parse(options.body))
    return new Response(mp3(15),{headers:{'content-type':'audio/mpeg'}})
  },undefined,true,recipe)
  assert.equal(calls.length,1)
  return calls[0]
}

test('one scoped preference reaches ideas and instrumental production styles across genres',async t=>{
  const state=profile(t)('apply',evolving)
  for (const style of ['Jazz','Techno','Folk']) {
    const guidance=hints([],state,'morning',style)
    const {ai,calls}=fixture(style+' with muted strings and warm keys.')
    const draft={prompt:'Keep the tempo steady.',choices:{...choices,style}}
    const idea=await ai.suggest([],guidance,draft)
    assert.match(idea.prompt,/hook or pulse/)
    const plan=await ai.refine(draft.prompt,15,[],draft.choices,null,guidance)
    assert.equal(calls.length,2)
    for (const {instructions} of calls) {
      assert.doesNotMatch(instructions,/variety evolving|morning/)
      assert.match(instructions,/recognizable hook or pulse/)
      assert.match(instructions,/shift rhythmic accents/)
      assert.match(instructions,/unchanged loop/)
    }
    const recipe=createRecipe(plan.brief,15,draft.choices,15,true)
    const {composition_plan}=await submitted(plan.brief,recipe)
    for (const chunk of composition_plan.chunks) {
      assert.equal(chunk.text,'')
      assert.ok(chunk.positive_styles.some(s=>s.includes(style)))
      assert.ok(chunk.positive_styles.some(s=>s.includes('shift on returns')))
      assert.ok(chunk.negative_styles.includes('vocals'))
    }
  }
})

test('request, genre, period, corrections, exclusions and reset override the global default',async t=>{
  const update=profile(t)
  const state=update('apply',evolving,{trait:'variety',genre:'Jazz',value:'steady'},
    {trait:'variety',slot:'night',value:'surprise'})
  const plain='Warm reed lines and brushed percussion.'
  const {ai,calls}=fixture(plain)
  const check=async(guidance,prompt,expected)=>{
    assert.equal((await ai.suggest([],guidance,{prompt})).prompt,plain)
    assert.equal((await ai.refine(prompt,15,[],undefined,null,guidance)).brief,plain)
    for(const {instructions} of calls.slice(-2)) {
      assert.doesNotMatch(instructions,/recognizable hook or pulse/)
      if (expected) assert.match(instructions,expected)
    }
  }
  await check(hints([],state,'morning','Jazz'),'Jazz',/consistent arrangement/)
  await check(hints([],state,'night','House'),'House',/surprising break/)
  for (const prompt of ['A minimal loop.','No variation.','Keep the arrangement unchanged.','Repeat exactly.']) {
    await check(hints([],state,'morning','House'),prompt)
  }
  await check(hints([],update('correct',{...evolving,avoid:true}),'morning','House'),'House',/Deprioritize evolving/)
  await check(hints([],update('reset'),'morning','House'),'House')
})

test('supplied words stay exact, intentional returns are retained, direct and reused payloads are untouched',async t=>{
  const guidance=hints([],profile(t)('apply',evolving),'evening','Soul')
  const lyrics='[Verse]\nNo changes on the train\n[Chorus]\nBack around again'
  const source='Soft soul. Lyrics:\n'+lyrics
  for (const brief of ['Soul with soft keys under a low melody.','Soul hook returns over a thinner backing.']) {
    const {ai,calls}=fixture(brief,lyrics)
    const plan=await ai.refine(source,15,[],{voice:'sung'},null,guidance)
    const recipe=createRecipe(plan.brief,15,{voice:'sung'},15,true)
    const body=await submitted(plan.brief,recipe)
    assert.equal(body.composition_plan.chunks.map(c=>c.text).join('\n'),lyrics)
    assert.ok(body.composition_plan.chunks.every(c=>c.positive_styles.some(s=>s.includes('return'))))
    assert.equal(plan.brief.match(/returns/g).length,1)
    const exact=await repeatRecipe(recipe,{id:randomUUID(),fresh:false,tweak:''},ai)
    assert.deepEqual(await submitted('',exact),body)
    assert.equal(calls.length,1)
  }
  const direct=await submitted(source)
  assert.equal(direct.prompt,source)
  assert.equal(direct.composition_plan,undefined)
})

test('a long existing draft leaves space for the original idea before optional detail',async()=>{
  const brief='Sparse strings with muted accents.'
  const {ai}=fixture(brief)
  const draft='Rain '.repeat(86).trim()
  const idea=await ai.suggest([],{variety:'evolving'},{prompt:draft})
  assert.equal(idea.prompt,brief)
  assert.ok(idea.prompt.length+1+draft.length<=500)
})
