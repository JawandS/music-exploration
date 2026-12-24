import {takeTitle,validTitle} from '../library.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {repeatRecipe,validate} from '../recipe.js'
import {arrange,sourceMap} from '../score.js'
function score(positive,negative=[],seconds=20,lyrics='',choices) {
  const prompt=choices?.voice==='instrumental'?'Instrumental':''
  return arrange({positive,negative,sections:[{name:'',positive:[],negative:[],lyrics,seconds:null,bars:null}]},sourceMap(prompt).map,seconds,choices,seconds,prompt).recipe
}

test('protect exclusions and instrumental intent during one-style edits',async()=>{
  const source=score(['Dry drums.','Instrumental.'],['guitar'],20,'',{voice:'instrumental'})
  for (const [index,value] of [[1,'Add guitar.'],[0,'Electric guitars.'],[0,'Sung verses.'],[3,'Anything.'],[0,'No bass.']]) {
    await assert.rejects(repeatRecipe(source,{id:'fixture',tweak:'change'},{
      editStyle(styles,tweak,exclude){
        assert.deepEqual(exclude,['guitar','vocals'])
        return {index,value}
      }
    }))
  }
  assert.equal(source.instrumental,true)
})

test('fresh seeds, long sections, labels, duration and style bounds',()=>{
  const build=()=>score(['Dry drums.'],[],600)
  const a=build(),b=build()
  assert.notEqual(a.payload.seed,b.payload.seed)
  assert.equal(a.payload.composition_plan.chunks.length,5)
  for (const patch of [{text:'[]'},{text:'a'.repeat(201)},{duration_ms:120001},
    {positive_styles:Array(51).fill('x')},{context_adherence:'invalid'}]) {
    const broken=build()
    Object.assign(broken.payload.composition_plan.chunks[0],patch)
    assert.throws(()=>validate(broken))
  }
})

test('variation names stay short, unique and independent of private titles',()=>{
  const source={title:'Last Ferry · Take 2 · Take 3',public:true}
  assert.equal(takeTitle(source,[{title:'Last Ferry - TAKE 2'},{title:'Last Ferry · Take 3'}]),'Last Ferry · Take 4')
  assert(validTitle(takeTitle({title:'A'.repeat(62)+'🎧'+'B'.repeat(8),public:true},[])))
  for (const parent of [{title:'Recording 5',public:true},{title:'Hidden Ferry',public:false}]) {
    assert.equal(takeTitle(parent,[]),'Another Turn · Take 2')
  }
})

test('tempo and genre remain style fields, even across long sparse vocal plans',()=>{
  const recipe=score(['Phonk','156 BPM','dry percussion'],['brass'],238,'[Verse]\nFixture line')
  const chunks=recipe.payload.composition_plan.chunks
  assert.deepEqual(chunks.map(c=>c.text),['[Verse]\nFixture line',''])
  for (const c of chunks) {
    assert.deepEqual(c.positive_styles.slice(0,2),['Phonk','156 BPM'])
    assert.deepEqual(c.negative_styles,['brass'])
    assert.doesNotMatch(c.text,/phonk|BPM|brass/i)
  }
  assert(score(['Instrumental'],[],238).payload.composition_plan.chunks.every(c=>!c.text))
})

test('negated lists stay together and never promote a banned instrument',()=>{
  const [chunk]=score(['Slow soul'],['piano','guitar','drums'],180,'[Verse]\nFixture').payload.composition_plan.chunks
  assert.deepEqual(chunk.negative_styles,['piano','guitar','drums'])
  assert.deepEqual(chunk.positive_styles,['Slow soul'])
})
test('tempo and positive imperatives do not become negative styles',()=>{
  for (const suffix of ['bright synths, 140 BPM','use guitar and 128 BPM']) {
    const [chunk]=score([suffix],['drums'],30).payload.composition_plan.chunks
    assert.deepEqual(chunk.negative_styles,['drums'])
  }
})
