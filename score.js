import {compile,inspect,meter} from './arrangement.js'
import {conflicts,lyricBlock,reversesBan,vocalIntent,withDirection} from './public/choices.js'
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

function check(ok) { if (!ok) throw Error('Invalid score') }
function validStyles(values) {
  return Array.isArray(values) && values.length<=50 && values.every(v=>typeof v==='string' && v.trim() && v.length<=4100 && !/[\r\n]/.test(v))
}
export function sourceMap(prompt) {
  const map=inspect(prompt)
  const marked=map.sections.length ? prompt.match(/(?:^|\n)\s*(?:lyrics|letra|paroles)\s*:\s*([\s\S]+)/i) : lyricBlock(prompt)
  if (marked && !map.sections.length) map.global=prompt.slice(0,marked.index)
  return {map,marked}
}

const technical=/\b(?:\d+\s*(?:bpm|bars?|hz|khz|db|ms|seconds?)|bars?\s+\d+|bpm|tempo:|genre:|positive_styles|context_adherence|instrumental break|switch to (?:half|double)[ -]time)\b|^\s*(?:production|directions?|vocals?|instrumentation|style|lyrics)\s*:/im
export function readScore(data) {
  const {positive,negative,sections}=data
  check(validStyles(positive) && validStyles(negative) && Array.isArray(sections) && sections.length && sections.length<=30)
  for (const part of sections) {
    check(typeof part.name==='string' && part.name.length<=100 && !/[\r\n]/.test(part.name) &&
      validStyles(part.positive) && validStyles(part.negative) && typeof part.lyrics==='string' &&
      (part.bars===null || Number.isSafeInteger(part.bars) && part.bars>0) &&
      (part.seconds===null || Number.isFinite(part.seconds) && part.seconds>0) && !technical.test(part.lyrics))
  }
  if (data.lyricMode==='original') for (const {name,lyrics} of sections) {
    check(!name || name.toLowerCase()!==lyrics.trim().toLowerCase())
    check(!/^\s*(?:switch to|bring (?:in|the)|drop (?:out|the)|cut (?:to|the)|introduce|add|layer|fade (?:in|out))\b.*\b(?:guitar|drums?|bass|synths?|strings|piano|vocals?|beat|instrumental)\b/im.test(lyrics))
  }
  const lyrics=sections.map(p=>p.lyrics).filter(Boolean).join('\n')
  const directions=[...positive,...sections.flatMap(p=>[p.name,...p.positive])].join('. ')
  const exclusions=[...negative,...sections.flatMap(p=>p.negative)]
  return {lyrics,directions,exclusions}
}

const instrument=/\b(piano|guitar|drum|bass|brass|string|violin|cello|flute|saxophone|trumpet|kick|snare|choir|synth|bell|horn|percussion|keyboard|harmonica|banjo|harp|organ|trombone|clarinet|marimba|accordion|mandolin)s?\b/gi
const language=/\b(english|spanish|french|italian|german|hindi|arabic|russian|portuguese|korean|japanese|mandarin|greek|turkish|ukrainian|hebrew|polish|romanian|dutch|danish|norwegian|swedish|bengali|tamil|swahili|persian|punjabi|serbian|croatian|tagalog|indonesian|thai|vietnamese|cantonese|urdu|hungarian|bulgarian|albanian|czech)\b/gi
const tokens=(text,re)=>new Set([...text.toLowerCase().matchAll(re)].map(m=>m[1]))
const removeBans=text=>text.replace(/\b(?:without|no|avoid|exclude)\s+[^,;.\n]+/gi,'')
const roles=[/\b(?:rap|rapping|rapped|rapper)\b(?! beat| instrumental)/i,/\b(?:sing|singing|singer|sung)\b/i]
const silent=/\binstrumental\b(?! (?:mix|bed|backing|break|intro|section|interlude|outro|passage|bridge|solo|arrangement))|\bno vocals\b(?! (?:in|during|until|for|on) )/i

// Validate the merged wire instructions. A safe local direction can become
// contradictory when combined with a global instruction.
function checkChunk(chunk,map) {
  const all=chunk.positive_styles.join('. ')
  const positive=removeBans(all)
  const bans=chunk.negative_styles.map(v=>v.trim().toLowerCase())
  for (const m of all.matchAll(/\b(\d+(?:\.\d+)?)\s*bpm\b/gi)) if (map.bpm) check(Number(m[1])===map.bpm)
  for (const m of all.matchAll(new RegExp(meter,'g'))) if (map.meter) check(m[1].replace(/\s/g,'')===map.meter)
  const instruments=tokens(positive,instrument)
  for (const ban of bans) {
    check(!chunk.positive_styles.some(w=>w.toLowerCase()===ban))
    if (/^(?:any )?[a-z]+$/.test(ban)) for (const word of tokens(ban,instrument)) check(!instruments.has(word))
    if (/^(?:vocals?|voices?|singing and rap)$/.test(ban)) check(!chunk.text && !roles.some(re=>re.test(positive)))
    if (/^(?:lyrics|words)$/.test(ban)) check(!chunk.text)
    for (const role of roles) if (role.test(ban) && !/clean|backing|exposed/.test(ban)) check(!role.test(positive))
  }
  if (silent.test(all)) check(!chunk.text && !roles.some(re=>re.test(positive)))
  if (chunk.text) check(vocalIntent(all)!=='instrumental')
}

function checkSource(map,chunks) {
  const prose=map.global.replace(/\b(?:lyrics|letra|paroles)\s*:[\s\S]*/i,'').split(/\b(?:inspired by|in the style of|sounds? like)\b/i)[0]
  const desired=removeBans(prose)
  const styles=chunks.flatMap(c=>c.positive_styles).join('. ')
  const heard=removeBans(styles)
  const languages=tokens(heard,language)
  for (const lang of tokens(desired,language)) check(languages.has(lang))
  if (!map.sections.length) {
    for (const role of roles) if (role.test(desired)) check(role.test(heard))
    for (const word of tokens(desired,instrument)) check(tokens(heard,instrument).has(word))
  }
  for (const match of prose.matchAll(/\b(?:no|without|avoid|exclude) (?:any )?([a-z]+)\b/gi)) {
    for (const word of tokens(match[1],instrument)) {
      check(chunks.every(c=>tokens(c.negative_styles.join(' '),instrument).has(word)))
    }
  }
}

export function arrange(data,map,seconds,choices,mode,prompt,returnCue) {
  let {sections,positive,negative}=data
  const shared=positive.join('. ')
  const local=sections.map(p=>p.positive.join('. '))
  const global=map.global ?? ''
  check(!conflicts(choices,shared) && !reversesBan(global,shared))
  const unvoiced=choices?.voice==='instrumental' || vocalIntent(global)==='instrumental'
  if (unvoiced) check(!sections.some((p,i)=>p.lyrics || conflicts({voice:'instrumental'},local[i])))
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
    checkChunk(c,map)
    check(!reversesBan(global,sections[i].positive.join('. ')))
  }
  if (scoped) check(chunks.some(c=>c.positive_styles.some(s=>s.includes('voice: '+choices.voice))))
  checkSource(map,chunks)
  return createRecipe({chunks,seconds,mode,choices,instrumental:unvoiced})
}
