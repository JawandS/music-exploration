import {randomInt} from 'node:crypto'
import {lyricBlock,conflicts,reversesBan,vocalIntent} from './public/choices.js'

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
  check(recipe.version===1 && recipe.format==='mp3_48000_192' && payload.model_id==='music_v2_5' && payload.with_timestamps===true)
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

// Keep section boundaries and exact lines. Split long sections at line
// boundaries and distribute integer milliseconds without rounding drift.
function sections(lyrics,seconds) {
  check(lyrics.length<=4100)
  const groups=[[]]
  for (const line of lyrics.split('\n')) {
    if (groups.at(-1).length===30 || (groups.at(-1).length && line.startsWith('['))) groups.push([])
    groups.at(-1).push(line)
  }
  // Do not create an empty vocal chunk when splitting a sparse section.
  while (groups.length*120<seconds) {
    const i=groups.findIndex(g=>g.length===Math.max(...groups.map(x=>x.length)))
    const cut=Math.ceil(groups[i].length/2)
    const extra=cut===1 && groups[i][0]?.startsWith('[') ? [] : groups[i].splice(cut)
    if (!extra.length && lyrics) extra.push('[Instrumental]')
    groups.splice(i+1,0,extra)
  }
  return groups.map((lines,i)=>({
    text:lines.join('\n'),
    duration_ms:Math.floor(seconds*1000*(i+1)/groups.length)-Math.floor(seconds*1000*i/groups.length)
  }))
}

const excluded=style=>/\b(?:no|without|avoid|exclude) /i.test(style)
export function createRecipe(description,seconds,choices,mode,refined=false) {
  const marked=description.includes('\n\nLyrics:\n') ? description.match(/\n\nLyrics:\n([\s\S]*)/) : refined ? null : lyricBlock(description)
  const lyrics=marked?.[1] || ''
  const direction=description.slice(0,marked?.index).trim()
  const styles=lyrics ? direction.replace(/^Musical direction \(takes priority\): /,'') : direction
  const positive=styles.split(lyrics ? /(?<=[.;]) +|\n+/ : /(?<=[.;]) +/).flatMap(s=>
    lyrics && !excluded(s) ? s.split(/, +/) : [s]).map(s=>s.trim()).filter(Boolean)
  if (positive.length>50) positive.splice(49,Infinity,positive.slice(49).join(' '))
  const negative=Array.from(direction.matchAll(/\b(?:no|without|avoid|exclude) ([^.;()\n]+)/gi),m=>m[1])
        .flatMap(s=>{
      const clause=s.split(/,\s*(?=(?:use|add|keep|with|bring|include|play|introduce|\d+\s*bpm)\b)/i)[0]
      return /\b(?:and|or)\b/i.test(clause) ? clause.split(/,\s*(?:(?:or|and) )?| (?:or|and) /i) : [clause.split(',')[0]]
    }).map(s=>s.trim()).filter(Boolean)
  const instrumental=vocalIntent(direction,choices?.voice)==='instrumental'
  if (instrumental) negative.push('vocals')
  const chunks=sections(lyrics,seconds).map(section=>({...section,positive_styles:positive.length ? positive : ['vocal performance'],
    negative_styles:negative,context_adherence:'high'}))
  return validate({version:1,format:'mp3_48000_192',seconds,mode,choices,instrumental,parent:null,changes:[],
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
