import {randomInt} from 'node:crypto'
import {conflicts,reversesBan} from './public/choices.js'

const seed=()=>randomInt(2**31)
const label=/^\[[^\[\]\n]{1,100}\]/
function check(ok) {
  if (!ok) throw new Error('Invalid recipe')
}
function safe(value) {
  return typeof value==='string' && !/data:image|base64,|[\u0000-\u0008]|[A-Za-z0-9+/]{512}/i.test(value)
}

export function validate(recipe) {
  const {payload,seconds}=recipe
  const chunks=payload.composition_plan.chunks
  check([1,2].includes(recipe.version) && recipe.format==='mp3_48000_192' && payload.model_id==='music_v2_5' && payload.with_timestamps===true)
  check(Number.isInteger(payload.seed) && payload.seed>=0 && payload.seed<2**31)
  check(Number.isInteger(seconds) && seconds>=3 && seconds<=600)
  check(Array.isArray(chunks) && chunks.length>=1 && chunks.length<=30)
  let total=0
  for (const chunk of chunks) {
    const {duration_ms:ms,text,positive_styles,negative_styles,context_adherence}=chunk
    check(Number.isInteger(ms) && ms>=3000 && ms<=120000 && context_adherence==='high')
    total+=ms
    check(safe(text) && text.length<=6132 && (!text.startsWith('[') || label.test(text)))
    const lines=text.split('\n')
    check(lines.length<=30 && lines.every(line=>line.length<=200) && lines.slice(1).every(line=>!line.startsWith('[')))
    for (const styles of [positive_styles,negative_styles]) {
      check(Array.isArray(styles) && styles.length<=50 && styles.every(s=>safe(s) && s.trim() && s.length<=4100))
    }
    check(positive_styles.length>0)
    if (recipe.instrumental || recipe.choices?.voice==='instrumental') check(!text)
  }
  check(total===seconds*1000)
  return recipe
}

const excluded=style=>/\b(?:no|without|avoid|exclude) /i.test(style)
export function createRecipe({chunks,seconds,choices,mode,instrumental}) {
  return validate({version:2,format:'mp3_48000_192',seconds,mode,choices,instrumental,parent:null,changes:[],
    payload:{with_timestamps:true,model_id:'music_v2_5',seed:seed(),composition_plan:{chunks}}})
}

export async function repeatRecipe(original,{id,fresh,tweak},ai) {
  const recipe=structuredClone(validate(original))
  const {payload}=recipe
  recipe.parent=id
  recipe.changes=[]
  if (fresh) {
    do {payload.seed=seed()} while (payload.seed===original.payload.seed)
    recipe.changes.push({fresh:true})
  }
  if (tweak) {
    // Only the addressed value may change. Repeated styles share a single index.
    const chunks=payload.composition_plan.chunks
    const values=[...new Set(chunks.flatMap(c=>c.positive_styles))]
    const exclude=[...new Set(chunks.flatMap(c=>c.negative_styles))]
    const {index,value}=await ai.editStyle(values,tweak,exclude)
    check(Number.isInteger(index) && index>=0 && index<values.length && safe(value) && value.trim() && value!==values[index])
    check(!excluded(values[index]) && !excluded(value) && !reversesBan(values.join(' '),value))
    const normalized=' '+value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ')+' '
    check(!exclude.some(s=>normalized.includes(' '+s.toLowerCase()+' ')))
    if (recipe.instrumental) check(!conflicts({voice:'instrumental'},value))
    for (const chunk of chunks) {
      chunk.positive_styles=chunk.positive_styles.map(s=>s===values[index] ? value : s)
    }
    recipe.changes.push({tweak,index,from:values[index],value})
  }
  return validate(recipe)
}

export function sdkPlan(recipe) {
  const {seed,composition_plan}=validate(recipe).payload
  return {seed,compositionPlan:{chunks:composition_plan.chunks.map(c=>({
    text:c.text,durationMs:c.duration_ms,positiveStyles:c.positive_styles,
    negativeStyles:c.negative_styles,contextAdherence:c.context_adherence
  }))}}
}
