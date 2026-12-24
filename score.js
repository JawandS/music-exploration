import {compile,inspect,meter,atSection,PlanError} from './arrangement.js'
import {conflicts,lyricBlock,withDirection} from './public/choices.js'
import {createRecipe} from './recipe.js'

const styles={type:'array',items:{type:'string'},maxItems:50}
const properties={name:{type:'string'},bars:{type:['integer','null']},seconds:{type:['number','null']},
  positive:styles,negative:styles,lyrics:{type:'string'}}
export const scoreSchema={positive:styles,negative:styles,sections:{type:'array',minItems:1,maxItems:30,
  items:{type:'object',additionalProperties:false,required:Object.keys(properties),properties}}}
export const scoreTask='The brief is an owner-facing summary only. The music engine receives ONLY the separate style arrays and timed sections. '+
  'Put common musical instructions (including language, tempo, meter and global instruments when specified) in positive. List excluded sounds in negative without negation. '+
  'Use the same fields within each section for local production, performers, processing, backing, dynamics and transitions only. Never impose one section’s roles or exclusions on the whole song. '+
  'Use one entry per requested section in order. Match source names exactly, bars for explicit bar counts, seconds for explicit seconds, null otherwise. '+
  'Honor the full requested time including cutoffs and tails. Do not invent extra sections when given an exact roadmap. For unspecified form choose sections that suit the music. '+
  'Vary returning material through specific local changes unless repetition is requested. Each section lasts 3–120 s. '+
  'Put only words to perform in each section lyrics, empty for instrumental or wordless passages. Never sing technical instructions or section names. '+
  'For supplied lyrics preserve labels and line breaks verbatim, starting a new section per label. Keep each line under 201 characters and each section at most 30 lines. '

function check(ok,rule='score') { if (!ok) throw new PlanError(rule) }
function validStyles(values) {
  return Array.isArray(values) && values.length<=50 && values.every(v=>typeof v==='string' && v.trim() && v.length<=4100 && !/[\r\n]/.test(v))
}
export function sourceMap(prompt) {
  const map=inspect(prompt)
  const marked=map.sections.length ? prompt.match(/(?:^|\n)\s*(?:lyrics|letra|paroles)\s*:\s*([\s\S]+)/i) : lyricBlock(prompt)
  if (marked && !map.sections.length) map.global=prompt.slice(0,marked.index)
  return {map,marked}
}

export function readScore(data) {
  const {positive,negative,sections}=data
  check(validStyles(positive) && validStyles(negative) && Array.isArray(sections) && sections.length && sections.length<=30)
  for (const part of sections) {
    check(typeof part.name==='string' && part.name.length<=100 && !/[\r\n]/.test(part.name) &&
      validStyles(part.positive) && validStyles(part.negative) && typeof part.lyrics==='string' &&
      (part.bars===null || Number.isSafeInteger(part.bars) && part.bars>0) &&
      (part.seconds===null || Number.isFinite(part.seconds) && part.seconds>0))
  }
  const lyrics=sections.map(p=>p.lyrics).filter(Boolean).join('\n')
  const directions=[...positive,...sections.flatMap(p=>[p.name,...p.positive])].join('. ')
  const exclusions=[...negative,...sections.flatMap(p=>p.negative)]
  return {lyrics,directions,exclusions}
}

export function arrange(data,map,seconds,choices,mode,prompt,returnCue) {
  let {sections,positive,negative}=data
  const local=sections.map(p=>p.positive.join('. '))
  const unvoiced=choices?.voice==='instrumental'
  if (unvoiced) check(!sections.some(p=>p.lyrics),'instrumental-control')
  // A vocal preference applies only where that performer belongs. It must
  // not turn an instrumental break into a lead or put rap over a sung hook.
  const scoped=map.sections.length && choices?.voice && !unvoiced
  const sharedControls=scoped ? Object.fromEntries(Object.entries(choices).filter(([k])=>k!=='voice')) : choices
  const direction=sharedControls && Object.keys(sharedControls).length ? withDirection(sharedControls,'',prompt) : ''
  const styles=[...(direction?[direction]:[]),...positive,...(returnCue?[returnCue]:[])]
  const exclusions=[...negative]
  if (unvoiced && !exclusions.includes('vocals')) exclusions.push('vocals')
  // Only an untimed span can be subdivided. Never stretch a timed section
  // or copy its words to pad the track.
  if (!map.sections.length && sections.every(s=>s.seconds===null && s.bars===null)) {
    sections=sections.flatMap(part=>{
      const lines=part.lyrics.split('\n')
      const parts=[]
      for (let i=0;i<lines.length;i+=30) parts.push({...part,lyrics:lines.slice(i,i+30).join('\n')})
      return parts
    })
    while (sections.length*120<seconds) {
      const part=sections.at(-1)
      sections.push({...part,lyrics:'',name:'',positive:[...part.positive,'Continue the accompaniment']})
    }
  }
  const chunks=compile(map,sections,seconds)
  check(chunks.length===sections.length)
  for (const [i,c] of chunks.entries()) {
    if (scoped && c.text && !conflicts({voice:choices.voice},local[i])) {
      c.positive_styles.push(withDirection({voice:choices.voice},'',prompt))
    }
    c.positive_styles=[...styles,...c.positive_styles]
    c.negative_styles=[...new Set([...exclusions,...c.negative_styles])]
    if (!map.sections.length) {
      if (map.bpm) c.positive_styles.push(map.bpm+' BPM')
      if (map.meter) c.positive_styles.push(map.meter)
    }
    atSection(i,()=>{
      for (const style of styles) {
        if (map.bpm) for (const m of style.matchAll(/\b(\d+(?:\.\d+)?)\s*bpm\b/gi)) check(Number(m[1])===map.bpm,'tempo')
        if (map.meter) for (const m of style.matchAll(new RegExp(meter,'g'))) check(m[1].replace(/\s/g,'')===map.meter,'meter')
      }
    })
  }
  return {sections,recipe:createRecipe({chunks,seconds,mode,choices,instrumental:unvoiced})}
}
