export const maxDescription=8000
// Fixed order also gives equivalent selections a stable preview identity.
const traits = {
  groove:{bouncy:'springy syncopation with a buoyant bounce',driving:'insistent forward motion',loose:'laid-back swing behind the beat'},
  bass: {light:'subtle low end', balanced:'even low end', heavy:'prominent low end'},
  pace: {slow:'unhurried tempo', medium:'moderate tempo', fast:'quick tempo'},
  energy: {calm:'gentle attack', steady:'consistent drive', intense:'powerful attack'},
  voice: {instrumental:'no vocals or lyrics', sung:'melodic singing', rap:'rhythmic rap delivery',chopped:'rhythmic vocal chops with processed syllables and varied lyrical phrasing'},
  texture:null, style: null, mood: null, instruments: null
}

// Timed production headings are not lyrics. Keep offsets stable for the
// same conflict decisions in the form and at API admission.
function timed(prompt) {
  return (prompt.match(/\bbars?\s*\d+\s*(?:[-–—]|to|through)\s*\d+|\b\d+\s*[- ]?bars?\b|\d+:\d\d\s*[-–—]\s*\d+:\d\d/gi)?.length || 0)>=2
}
export function lyricBlock(prompt) {
  if (timed(prompt)) return prompt.match(/(?:^|\n)\s*(?:lyrics|letra|paroles)\s*:\s*([\s\S]+)/iu)
  return prompt.match(/(?:\b(?:lyrics|verse|chorus|letra|paroles)\s*:\s*|(?=\[(?:verse|chorus|hook|bridge|lyrics)\b[^\]]*\]))([\s\S]+)/iu)
}

// Match only production directions. Preserve offsets so an explicit "keep"
// removes the same words that triggered the question, never an entire sentence.
const blank=match=>' '.repeat(match.length)
const quoted=/\b(?:(?:sing|rap|singing|rapping|perform)(?:\s+(?:these|the|my|this|following))*(?:\s+(?:words?|lines?|lyrics?))?|lyrics\s+are)\s*:?\s*(?:"[^"]+"|“[^”]+”|‘[^’]+’|'[^']+'|:\s*[^\n]+)/giu
const local=/\b(?:no|without|avoid) (?:any )?(?:vocals?|voices?|singing|words|lyrics) (?:in|during|until|for|on) (?:the )?(?:intro|outro|break|bridge|first verse)\b|\binstrumental[ -]+(?:mix|backing|accompaniment|bed|layers?|arrangement|parts?|stems?|texture|intro|break|passage|bridge|section|solo|outro|interlude|chorus|hook|verse)\b/gi
const vocalList=/\b(?:no|without|exclude|avoid|zero) (?:any )?(?:singing|rap(?:ping)?|choirs?|vocals|voices?|lyrics|words)(?:(?:,\s*(?:(?:and|or) )?| (?:and|or) )(?:singing|rap(?:ping)?|choirs?|vocals|voices?|lyrics|words))+(?=\b)/gi
const vocalStyles={
  instrumental:/\b(?:(?:no|without|exclude|avoid|zero) (?:any )?(?:vocals|vocal(?! [a-z])|voices?)(?: or (?:lyrics|singing|voices?))?|(?:purely |strictly |fully )?instrumental(?: only)?)\b/i,
  chopped:/\b(?:chopped[ -](?:vocals?|voices?)|vocal[ -]chops?)\b/i,
  rap:/\b(?:(?:melodic|processed|rhythmic)[ -])?(?:rap(?:ping|ped|pers?)?|hip-hop flow)(?![ -](?:beats?|instrumental|production|inspired|style drums)\b)(?:[ -](?:delivery|flow|verses?|vocals?|lyrics|lines?|hook))?\b/i,
  sung:/\b(?:sing(?:ing|ers?|s)?|sung|crooning|melodic vocals?)(?:[ -](?:verses?|vocals?|lines?|chorus|hook))?\b/i,
  vocal:/\b(?:wordless (?:vocals?|humming|choirs?)|vocals?|vocalists?|vocal (?:textures?|harmonies|layers?|samples?)|voices?|choirs?|choral|chants?|humming|lead vocals?|spoken word|(?:write|with|full|lyrical) (?:a |the )?(?:verses?|lyrics|chorus|words))\b/i
}
const negative=/\b(?:not|avoid|exclude|without|no|never use|do not use|don't use) (?:an? |any )?$/i

function vocalCues(prompt) {
  const cues=[]
  const block=lyricBlock(prompt) || !timed(prompt) && prompt.match(/(?:\b(?:hook|bridge)\s*:\s*|\[coro\b[^\]]*\]\s*)\S[\s\S]*/iu)
  if (block) cues.push({start:block.index,end:prompt.length,value:'vocal',words:true})
  let text=prompt.slice(0,block?.index).replace(quoted,(match,start)=>{
    const delivery=match.match(/^(rap(?:ping)?|sing(?:ing)?)\b/i)?.[0]
    const value=!delivery ? 'vocal' : /^r/i.test(delivery) ? 'rap' : 'sung'
    cues.push({start,end:start+match.length,value,words:true,delivery})
    return blank(match)
  }).replace(local,blank)
  // A list excluding all voices is one global cue, even when vocals
  // comes last. Removing it as a unit also avoids orphaning a conjunction.
  text=text.replace(vocalList,(match,start)=>{
    if (!/\b(?:vocals|voices?)\b/i.test(match)) return match
    if (!/^ (?:in|during|until|for|on) (?:the )?(?:intro|outro|break|bridge|first verse)\b/i.test(text.slice(start+match.length))) {
      cues.push({start,end:start+match.length,value:'instrumental'})
    }
    return blank(match)
  })
  // Excluding a treatment, layer or timbre is not excluding the voice.
  text=text.replace(/\brap(?= instrumental\b)/gi,blank)
    .replace(/\b(?:no|without|avoid|exclude) (?:any )?vocal (?:stutters?|effects?|processing|tuning|ad-libs?)\b/gi,blank)
    .replace(/\b(?:no|without|avoid|exclude) (?:any )?(?:(?:exposed|clean|unprocessed|dry|backing|background|female|male|lead|raw|natural|clear|untuned|plain) )+(?:voices?|vocals?|singing)\b/gi,blank)
    .replace(/\b(?:no|without|avoid) (?:words|lyrics)\b/gi,blank)
  for (const [value,pattern] of Object.entries(vocalStyles)) {
    text=text.replace(new RegExp(pattern,'gi'),(match,index)=>{
      const neg=text.slice(0,index).match(negative)
      const start=neg?.index ?? index
      cues.push({value,start,end:index+match.length,negated:!!neg})
      return blank(match)
    })
  }
  // Silence in an individual section can coexist with another lead.
  if (timed(prompt) && cues.some(c=>!c.negated && c.value!=='instrumental')) {
    const first=prompt.search(/\bbars?\s*\d+|\b\d+\s*[- ]?bars?\b|\d+:\d\d\s*[-–—]/i)
    for (let i=cues.length-1;i>=0;i--) {
      if (cues[i].value==='instrumental' && cues[i].start>first) cues.splice(i,1)
    }
  }
  // Carry exclusions only across a joined list of vocal terms.
  cues.sort((a,b)=>a.start-b.start)
  for (let i=1;i<cues.length;i++) {
    const before=cues[i-1],cue=cues[i]
    if (before.negated && /^\s+(?:and|or)\s+$/i.test(prompt.slice(before.end,cue.start))) cue.negated=true
  }
  return cues
}

export function vocalIntent(prompt,voice) {
  const all=vocalCues(prompt)
  const cues=all.filter(c=>!c.negated)
  if (voice==='instrumental' || cues.some(c=>c.value==='instrumental')) return 'instrumental'
  if (cues.some(c=>c.words)) return 'lyrics'
  const text=withoutCues(prompt,all.filter(c=>c.negated)).replace(local,blank)
  if (/\b(?:without|no) (?:lyrics|words|verses or lyrics)\b|\b(?:fragments?|texture)[ -]only\b/i.test(text)) return 'texture'
  const lead=cues.some(c=>c.value==='rap') || /\b(?:sung|rapped|sing|rap|write|full|lyrical|with) (?:a |two |the )?(?:lead vocals?|lines?|verses?|lyrics|chorus|hook|words)\b|\b(?:lead vocals?|lyrical verses?|(?:one|two|three|distinct|full|sung) verses?|singer (?:sings|delivers)|singing (?:the|a) (?:chorus|verse))\b/i.test(text)
  if (!lead && /\b(?:wordless(?! (?:intro|outro|bridge|break)\b)|nonverbal|humming|vocal textures?|backing vocals? only|(?:only |just )(?:processed )?vocal chops?|vocal chops? (?:as percussion|only))\b/i.test(text)) return 'texture'
  return voice || lead || cues.length ? 'lyrics' : 'open'
}

export function readChoices(value = {}, prompt = '', overrides = []) {
  if (!Array.isArray(overrides) || !value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(field=>!Object.hasOwn(traits,field))) throw new Error('Check your song choices.')
  const choices = {}
  for (const [field,options] of Object.entries(traits)) {
    if (!Object.hasOwn(value,field) || value[field] === '') continue
    const item = value[field]
    if (typeof item !== 'string' || (options ? !Object.hasOwn(options,item)
      : item.length > 50 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(item))) throw new Error('Check your '+field+' choice.')
    if (item.trim()) choices[field] = item.trim()
  }
  for (const {field} of disagreements(choices,prompt)) {
    if (overrides.includes(field)) continue
    if (field==='voice' && choices.voice==='instrumental' && vocalCues(prompt).some(c=>c.words)) {
      throw new Error('Remove the lyrics or choose a voice that uses words.')
    }
    throw new Error('Resolve the '+field+' choice before continuing.')
  }
  return Object.keys(choices).length ? choices : undefined
}

export function direction(choices,prompt='') {
  if (!choices) return ''
  return Object.entries(choices).map(([field,value]) => {
    const detail = field==='voice' && value==='chopped' && vocalIntent(prompt,value)==='texture'
      ? 'processed rhythmic vocal chops without words' : traits[field]?.[value]
    return field + ': ' + value + (detail ? ' (' + detail + ')' : '')
  }).join('; ')
}

// Keep this ahead of the prose, never inside a Lyrics block. The same prefix is
// used for both a reviewed brief and a failed refinement.
export function withDirection(choices, prompt, original=prompt) {
  if (!choices) return prompt
  return 'Musical direction (takes priority): ' + direction(choices,original) + (prompt ? '\n\n' + prompt : '')
}

// Detect explicit dimensions in directions and generated prose. A fast snare
// pattern can still coexist with a slow tempo, or calm words with intense drums.
const descriptions = {
  groove:{
    bouncy:/\bbouncy (?:groove|rhythm|beat)\b/i,
    driving:/\bdriving (?:groove|rhythm|beat)\b/i,
    loose:/\bloose (?:groove|rhythm|beat)\b/i
  },
  bass: {
    balanced:/\b(?:balanced|even)[ -](?:bass|low end)\b/i,
    heavy:/\b(?:heavy|booming|prominent|powerful|massive|thunderous)[ -](?:sub[ -]?)?(?:bass|low[ -]end)\b|\bbass[ -]heavy\b/i,
    light:/\b(?:light|subtle|thin|minimal|no|absent|muted)[ -](?:sub[ -]?)?(?:bass|low[ -]end)\b|\bbass[ -]light\b/i
  },
  pace: {
    fast:/\b(?:fast|rapid|quick|brisk|high)[ -](?:tempo|pace[ds]?|pulse|beat|groove)\b|\bup[ -]?tempo\b/i,
    slow:/\b(?:slow|unhurried|sluggish|low)[ -](?:tempo|pace[ds]?|pulse|beat|groove)\b|\bdown[ -]?tempo\b/i,
    medium:/\b(?:mid|medium|moderate)[ -]?tempo\b/i
  },
  energy: {
    steady:/\bsteady[ -]energy\b/i,
    calm:/\b(?:calm|low|gentle|subdued|relaxed)[ -]energy\b/i,
    intense:/\b(?:high|intense|explosive)[ -]energy\b/i
  }
}

function fieldCues(field,prompt) {
  if (field==='voice') return vocalCues(prompt)
  const prose=prompt.slice(0,lyricBlock(prompt)?.index).replace(quoted,blank)
  const cues=[]
  for (const [value,pattern] of Object.entries(descriptions[field])) {
    for (const match of prose.matchAll(new RegExp(pattern,'gi'))) {
      const neg=prose.slice(0,match.index).match(negative)
      cues.push({value,start:neg?.index ?? match.index,end:match.index+match[0].length,negated:!!neg})
    }
  }
  return cues
}

function differences(choices,prompt) {
  if (!choices || !prompt) return []
  const result=[]
  for (const field of groups) {
    const current=choices[field]
    if (!current) continue
    const cues=fieldCues(field,prompt)
    const named=new Set(cues.filter(c=>!c.negated && c.value!=='vocal').map(c=>c.value))
    const incompatible=cues.filter(c=>{
      if (c.negated) return current===c.value
      if (c.value===current) return false
      if (field==='voice') {
        if (current==='instrumental' || c.value==='instrumental') return true
        if (c.value==='vocal' || current==='chopped' || c.value==='chopped') return false
      }
      // A changing pace or sung hook over rap can include the current setting.
      return !named.has(current)
    })
    if (!incompatible.length) continue
    const value=named.size===1 && !named.has(current) ? [...named][0] : null
    result.push({field,value,incompatible})
  }
  return result
}

export function disagreements(choices,prompt) {
  return differences(choices,prompt).map(({field,value})=>({field,value}))
}

export function resolveText(prompt,choices,overrides=[]) {
  const cuts=differences(choices,prompt).filter(d=>overrides.includes(d.field))
    .flatMap(d=>d.incompatible)
  return withoutCues(prompt,cuts,choices?.voice!=='instrumental')
}

// A generated idea may mention a setting that was subsequently cleared.
// Drop its stale direction, without inserting a different choice.
export function clearText(prompt,fields) {
  return withoutCues(prompt,groups.filter(key=>fields.includes(key)).flatMap(key=>fieldCues(key,prompt)))
}

function withoutCues(prompt,cuts,keepWords=false) {
  if (!cuts.length) return prompt
  cuts.sort((a,b)=>a.start-b.start)
  let text='',end=0
  for (const cue of cuts) {
    text+=prompt.slice(end,cue.start)
    // Keep quoted words verbatim when switching between sung and rap.
    if (cue.delivery && keepWords) {
      text+='Perform'
      end=cue.start+cue.delivery.length
      continue
    }
    end=Math.max(end,cue.end)
    if (/[ \t]$/.test(text) && /[ \t]/.test(prompt.charAt(end))) end++
    if (/[,;]\s*$/.test(text) && /[,;]/.test(prompt.charAt(end))) end++
  }
  if (end===prompt.length) text=text.replace(/[,;:\-]\s*$/,'')
  return (text+prompt.slice(end)).replace(/^[\s,;.!:\-]+/,'').trim()
}

export function conflicts(choices, brief) {
  if (!choices) return false
  if (choices.voice==='instrumental') {
    const trait='(?:vocal (?:chops?|samples?|layers?)|sung (?:lines?|verses?|lyrics)|rapping|rap delivery|singing|vocals?|lyrics|voices?|choirs?|chants?)'
    brief=brief.replace(new RegExp('\\b(?:without|no|avoid|never use) (?:any )?'+trait+'(?: (?:or|and) '+trait+')*\\b','gi'),'')
  }
  return differences(choices,brief).length>0
}

export const groups=Object.keys(traits).filter(key=>traits[key])
export const soundSchema=Object.fromEntries(groups.map(key=>[key,{type:'string',enum:Object.keys(traits[key])}]))

// Validate the whole suggestion before applying either the prose or its sound.
export function checkedIdea(idea,original='',fixed={}) {
  const text=idea?.prompt
  if (typeof text!=='string' || !text.trim() || text.length>320 || /[\p{Cc}]/u.test(text) ||
      lyricBlock(text) || !idea.choices || Object.keys(idea.choices).length!==groups.length) throw Error('Invalid idea')
  for (const key of groups) {
    if (!Object.hasOwn(traits[key],idea.choices[key]) || (fixed[key] && fixed[key]!==idea.choices[key])) throw Error('Invalid choice')
  }
  const choices=readChoices({...idea.choices,...fixed},original)
  const intent=vocalIntent(original)
  if (choices.voice!==idea.choices.voice || (intent==='instrumental' && choices.voice!=='instrumental') ||
      (intent==='lyrics' && choices.voice==='instrumental') || conflicts(choices,text) ||
      conflicts(choices,original.slice(0,lyricBlock(original)?.index)) ||
      reversesBan(original+' '+(fixed.instruments || ''),text)) throw Error('Inconsistent idea')
  return {prompt:text.trim(),choices}
}

export function reversesBan(original,brief) {
  // A cleared selection cannot carry a prohibition. Compare the directions
  // themselves, ignoring words inside lyrics and compatible mixed leads.
  const requested=vocalCues(original)
  const generated=vocalCues(brief)
  if (requested.some(c=>['rap','sung','chopped'].includes(c.value) &&
      generated.some(g=>g.value===c.value && !!g.negated!==!!c.negated))) return true
  const bans=/\b(?:no|without|avoid|exclude) (?:any )?(?:electric |acoustic )?(guitar|cello|piano|drum|violin|saxophone|flute)s?\b/gi
  const positive=brief.replace(bans,'')
  for (const [,instrument] of original.matchAll(bans)) {
    if (new RegExp('\\b'+instrument+'s?\\b','i').test(positive)) return true
  }
  return false
}
