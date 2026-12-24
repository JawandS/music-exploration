// Keep source timing independent of generated prose. A section name, bar
// range or time is evidence only outside the listener's supplied words.
const range=/\bbars?\s*(\d+)\s*(?:[-–—]|to|through)\s*(\d+)\b/i
const bars=/\b(\d+)\s*[- ]?bars?\b/i
const duration=/\b(\d+(?:\.\d+)?)\s*[- ]?s(?:ec(?:ond)?s?)?\b/i
const clock=/\b(?:(\d+):)?(\d+(?:\.\d+)?)\s*(?:s\b)?\s*[-–—]\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?\b|\b(\d+):(\d\d)\s*[-–—]\s*(\d+):(\d\d)\b/i
const role=/^(?:intro|verse|pre[- ]?chorus|chorus|hook|build(?:[- ]?up)?|lift|drop|bridge|refrain|break(?:down)?|interlude|outro|ending|finale|section)(?:\s+(?:\d+|[A-Z]))?\b/i
const trim=s=>s.replace(/^[\s:.,|()\[\]–—-]+|[\s:.,|()\[\]–—-]+$/g,'').trim()
const key=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const check=ok=>{if (!ok) throw Error('Invalid arrangement')}
const tempo=/\b(\d+(?:\.\d+)?)\s*bpm\b/i
export const meter=/\b(?!1\s*\/\s*(?:8|16)\b)(\d{1,2}\s*\/\s*(?:2|4|8|16))\b/
const tail=/\b(?:tail|ring out|decay|fade[- ]?out)\b/i

function row(line) {
  const span=line.match(range)
  const times=!span && line.match(clock)
  const count=!span && line.match(bars)
  const time=!span && !times && line.match(duration)
  const marker=span || times || count || time
  const named=role.test(line)
  if (!named && (!marker || marker.index>50 || /\b(?:total|duration|length|sections?|bpm)\b/i.test(line.slice(0,marker.index)))) return
  if (!marker && !/^(?:[^:–—]{1,36})[:–—]/.test(line)) return
  if (!named && !span && !times && !role.test(trim(line.replace(marker[0],''))) && !/[:–—]/.test(line)) return
  let start=null,end=null
  if (times) {
    const [,m,s,n,t]=times[2] ? times : times.slice(4)
    start=Number(m || 0)*60+Number(s)
    end=Number(n || 0)*60+Number(t)
    check(end>start)
  }
  const nameFirst=marker && trim(line.slice(0,marker.index))
  const after=marker ? line.slice(marker.index+marker[0].length) : line
  const parens=after.match(/^\s*\(([^()]{1,100})\)\s*[:–—-]/)
  const rest=trim(after)
  const name=trim(nameFirst || parens?.[1] || rest.split(/[:–—]| - |\./)[0])
  const cues=nameFirst ? rest : trim(parens ? after.slice(parens[0].length) : rest.slice(name.length))
  const first=span ? Number(span[1]) : null
  const length=span ? Number(span[2])-first+1 : count ? Number(count[1]) : null
  check(name.length>0 && name.length<=100 && (length===null || length>0))
  return {name,bars:length,seconds:times ? end-start : time ? Number(time[1]) : null,cues,first,start}
}

// Late mix notes can be scoped to a family of sections, including
// numbered drops and combined hook/drop headings. Never attach them to the
// last section just because they follow it on the page.
function distributeNotes(lines,sections) {
  return lines.filter(line=>{
    const label=line.match(/^([^:]{1,48}):\s*(.+)$/)
    if (!label) return true
    const targets=label[1].match(/\b(?:intro|outro|drops?|verses?|hooks?|chorus|bridge|lift|breakdown)(?:\s+(?:\d+|[A-Z]\b))?\b/gi)
    if (!targets) return true
    const matched=sections.filter(s=>targets.some(target=>{
      const stem=target.replace(/^(drops|verses|hooks)\b/i,w=>w.slice(0,-1))
      return new RegExp('\\b'+stem+'\\b','i').test(s.name)
    }))
    for (const section of matched) section.cues+=' '+label[2]
    return !matched.length
  }).join('\n')
}

export function inspect(prompt) {
  const prose=prompt.split(/(?:^|\n)\s*(?:lyrics\s*:|\[(?:verse|chorus|bridge|hook|lyrics)\b[^\]]*\]\s*(?:\n|$))/i)[0].trim()
  const sections=[],global=[]
  const layout=prose.match(/\b(\d+|seven)\s*(?:[x×]|sections? (?:of )?|(?=\d+[ -]bar sections?))\s*(\d+)[ -]bars?\b/i)
  const count=layout ? Number(layout[1].toLowerCase()==='seven'?7:layout[1]) : null
  let nextBar=1,nextSecond=0,shared=true
  const ranged=range.test(prose)
  for (const raw of prose.split(/\n|;\s*|(?<=\.)\s+(?=bars?\s*\d+\s*[-–—])/i)) {
    const line=raw.trim().replace(/^(?:[-*•]|\d+[.)])\s+/,'')
    if (!line) continue
    if (/^(?:[A-Z][A-Z /&-]{3,}|(?:global |shared )?(?:mix|production|sound design|vocal roles|notes|instrumentation|arrangement|structure)(?: notes| directions)?)\s*:?$/.test(line) ||
        /^(?:mix|sound design|production|global|vocal roles|instruments|notes|lyrics)\s*:/i.test(line)) {
      shared=true
      global.push(line)
      continue
    }
    const parsed=layout && line.includes(layout[0]) ? null : row(line)
    if (!parsed) {
      if (!shared) sections.at(-1).cues+=' '+line
      else global.push(line)
      continue
    }
    const {first,start,...section}=parsed
    if (ranged && first===null && !section.bars && !section.seconds) {
      if (shared) {
        global.push(line)
        continue
      }
      const target=sections.find(s=>key(s.name)===key(section.name))
      if (target) target.cues+=' '+section.cues
      else global.push(line)
      continue
    }
    if (layout) {
      check(section.bars===null || section.bars===Number(layout[2]))
      section.bars=Number(layout[2])
    }
    if (first!==null) check(first===nextBar)
    if (start!==null) check(start===nextSecond)
    nextBar+=section.bars || 0
    nextSecond+=section.seconds || 0
    shared=false
    sections.push(section)
  }
  if (!layout && sections.every(s=>!s.bars && !s.seconds) &&
      (sections.length<2 || sections.every(s=>/^(?:verse|chorus|hook|bridge|refrain)\b/i.test(s.name) &&
        !cues.some(c=>c.test(s.cues)) && !silence.test(s.cues)))) {
    global.splice(0,global.length,prose)
    sections.length=0
  }
  if (layout && !sections.length) {
    check(count>0 && count<=30)
    for (let i=0;i<count;i++) sections.push({name:'',bars:Number(layout[2]),seconds:null,cues:''})
  }
  check(sections.length<=30 && (!layout || sections.length===count))
  const header=distributeNotes(global,sections)
  const length=header.match(duration)
  const mins=header.match(/\b(\d+):(\d\d)\b/)
  const seconds=mins ? Number(mins[1])*60+Number(mins[2]) : length ? Number(length[1]) : null
  return {global:header,bpm:Number(prose.match(tempo)?.[1]) || null,meter:prose.match(meter)?.[1].replace(/\s/g,'') || null,
    seconds,tail:tail.test(prose),sections}
}

// Use cumulative boundaries. Rounding the same bar duration separately in
// every section would move later cuts and the end of the track.
function timing(source,sections,seconds) {
  const explicit=source.sections.length>0
  check(Number.isInteger(seconds) && seconds>=3 && seconds<=600)
  if (explicit && source.seconds!==null) check(source.seconds===seconds)
  const [beats,unit]=(source.meter || '4/4').split('/').map(Number)
  const bar=source.bpm ? 60/source.bpm*beats*4/unit : null
  const weights=[]
  const fixed=sections.map((part,i)=>{
    const original=source.sections[i]
    if (part.bars!=null) check(Number.isInteger(part.bars) && part.bars>0)
    if (part.seconds!=null) check(Number.isFinite(part.seconds) && part.seconds>0)
    if (original?.bars) check(original.bars===part.bars)
    if (original?.seconds) check(original.seconds===part.seconds)
    const value=bar && part.bars ? bar*part.bars : part.seconds
    if (bar && part.bars && part.seconds!=null) check(Math.abs(value-part.seconds)<0.5)
    weights.push(value==null ? part.bars || 1 : 0)
    return value || 0
  })
  const open=weights.reduce((sum,x)=>sum+x,0)
  const remaining=seconds-fixed.reduce((sum,x)=>sum+x,0)
  if (open) check(remaining>0)
  else check(Math.abs(remaining)<=0.5 || (source.tail && remaining>0))
  let cursor=0
  const durations=fixed.map((value,i)=>{
    const start=Math.round(cursor*1000)
    cursor+=value || remaining*weights[i]/open
    const ms=(i===sections.length-1 ? seconds*1000 : Math.round(cursor*1000))-start
    check(ms>=3000 && ms<=120000)
    return ms
  })
  const ending=!open && source.tail && remaining>0.5 ? [seconds-remaining,seconds,remaining] : null
  return {durations,ending}
}

// Check concrete local cues, not literal sentence identity. A named
// exclusion must survive on the negative side of the same section.
const cues=[
  /\b(?:rap|rapping|rapped|rapper)\b/i,/\b(?:sing|singing|sung|singer)\b/i,
  /\bwhisper(?:ed|ing)?\b/i,/\b(?:spoken|speaking|spoken-word)\b/i,
  /\b(?:male|man|men)\b/i,/\b(?:female|woman|women)\b/i,
  /\b(?:switch|change|flip|transition|swap|alternate)(?:es|ed|s|ing)?\b/i,/\bhalf[- ]?time\b/i,/\bdouble[- ]?time\b/i,
  /\b(?:cut[- ]?off|hard cut|abrupt stop|hard stop)\b/i,tail,
  ...'english spanish french italian german hindi arabic russian portuguese korean japanese mandarin greek turkish ukrainian hebrew polish romanian dutch danish norwegian swedish bengali tamil swahili persian punjabi serbian croatian tagalog indonesian thai vietnamese cantonese urdu hungarian bulgarian albanian czech piano guitar drum bass brass string violin cello flute saxophone trumpet kick snare choir synth bell horn percussion keyboard harmonica banjo harp organ trombone clarinet marimba accordion mandolin acoustic distorted reverb echo delay sidechain'.split(' ').map(word=>new RegExp('\\b'+word+'s?\\b','i'))
]
const exclusion=/\b(?:no|avoid|without|exclude)\s+([^.,;:\n]+)/gi
const silence=/\binstrumental\b(?! (?:backing|bed|mix))|\b(?:no|without) (?:any )?(?:vocals|voices)\b/i
const performance=/\b(?:rap|rapped|rapping|rapper|sing|singing|sung|singer|whisper|spoken|male|female|vocalist|lyrics|chant)(?! beat)\b/i
const production=/\b(?:\d+\s*bpm|bars?\s*\d+|\d+[ -]bars?|time signature|positive_styles|negative_styles|context_adherence|duration_ms|instrumentation:|production notes?:|mix direction:)\b/i

// Normalize equivalent clock and duration spellings, keeping positions
// (bar 8) distinct from lengths (8 bars). Reject extra conflicting numbers
// as well as missing cues, even when a correct value is also present.
function anchors(text) {
  const values=new Set()
  for (const m of text.matchAll(/\b(bar|measure|beat)s?\s+(\d+)\b/gi)) {
    values.add((/^beat/i.test(m[1])?'beat':'bar')+Number(m[2]))
  }
  for (const m of text.matchAll(/\b(\d+(?:\.\d+)?)\s*[- ]?(bars?|beats?|measures?|s(?:ec(?:ond)?s?)?)\b/gi)) {
    const unit=/^s/i.test(m[2])?'seconds':/^beat/i.test(m[2])?'beats':'bars'
    values.add(unit+Number(m[1]))
  }
  for (const m of text.matchAll(/\b(\d+):([0-5]\d(?:\.\d+)?)\b/g)) values.add('seconds'+(Number(m[1])*60+Number(m[2])))
  return values
}

// Restore only known production vocabulary. Never copy arbitrary prose,
// supplied lyrics, artist references or the full section into style fields.
const recoverable=/^(?:switch|change|transition|flip|swap|alternate|cut[- ]?off|hard cut|abrupt stop|hard stop|bass|percussion|reverb)$/i
function local(original,part,styles,ending) {
  if (original.name) check(key(original.name)===key(part.name))
  check(part.positive.length)
  const text=original.name+'. '+original.cues
  const wanted=text.replace(exclusion,'')
  const banned=[...text.matchAll(exclusion)].map(m=>m[1]).join(' ')
  const yes=part.positive.join(' ').replace(exclusion,'')
  const no=part.negative.join(' ')
  for (const cue of cues) {
    const match=wanted.match(cue)
    if (match) {
      // A ban on drum tails does not prohibit a reverb tail.
      check(!cue.test(no) || (cue===tail && part.negative.every(s=>!tail.test(s) ||
        /\b(?:drum|beat|vocal|bass|percussion|rhythm(?:ic)?|downbeat|drumbeat|backbeat|subbass|note)s?\b/i.test(s) && !/\breverb\b/i.test(s))))
      if (!cue.test(yes)) {
        check(recoverable.test(match[0]))
        const context=wanted.slice(0,match.index).match(/\b(?:(?:filter|low[- ]?pass|high[- ]?pass|hard|sharp|sub|deep|sliding|syncopated|dry|wide|gated|short|long|beat|rhythm|groove|drum|pattern)\s+){1,3}$/i)
        const suffix=wanted.slice(match.index+match[0].length).match(/^ to (?:double[- ]?time|half[- ]?time|syncopated|straight)\b/i)
        styles.push((context?.[0] || '')+match[0]+(suffix?.[0] || ''))
      }
    }
    if (cue.test(banned)) check(cue.test(no) && !cue.test(yes))
  }
  if (silence.test(text)) {
    check(!part.lyrics && !performance.test(yes) && (silence.test(yes) || /\bvocals?\b/i.test(no)))
  } else if (performance.test(wanted) && !/\b(?:wordless|nonverbal)\b/i.test(text)) {
    check(part.lyrics.trim() && !silence.test(yes) && !part.negative.some(s=>/^vocals?$/i.test(s)))
  }
  const required=anchors(wanted)
  if (required.size || ending) {
    const actual=anchors(yes)
    check([...required].every(anchor=>actual.has(anchor)))
    for (const anchor of actual) if (!required.has(anchor)) {
      if (!required.size && !anchor.startsWith('seconds')) continue
      check(ending && anchor.startsWith('seconds') &&
        ending.some(value=>Math.abs(Number(anchor.slice(7))-value)<0.01))
    }
  }
  return cues.filter(c=>c.test(wanted)).map(c=>c.source).join('|')+'!'+banned
}

export function compile(source,sections,seconds) {
  check(Array.isArray(sections) && sections.length>=1 && sections.length<=30)
  const explicit=source.sections.length>0
  if (explicit) check(sections.length===source.sections.length)
  const {durations,ending}=timing(source,sections,seconds)
  const seen=new Map()
  return sections.map((part,i)=>{
    const {name,positive,negative,lyrics}=part
    check(typeof name==='string' && name.length<=100 && !/[\r\n]/.test(name))
    check(typeof lyrics==='string' && !production.test(lyrics) && lyrics.length<=6132)
    const lines=lyrics.split('\n')
    check(lines.length<=30 && lines.every(line=>line.length<=200))
    for (const list of [positive,negative]) check(Array.isArray(list) && list.length<=50 &&
      list.every(s=>typeof s==='string' && s.trim() && s.length<=4100))
    const styles=name ? [name] : []
    if (explicit) {
      const signature=local(source.sections[i],part,styles,i===sections.length-1 ? ending : null)
      const id=JSON.stringify([positive,negative])
      check(!seen.has(id) || seen.get(id)===signature)
      seen.set(id,signature)
      if (source.bpm) styles.push(source.bpm+' BPM')
      if (source.meter) styles.push(source.meter)
    }
    for (const style of positive) {
      if (source.bpm) for (const m of style.matchAll(new RegExp(tempo,'gi'))) check(Number(m[1])===source.bpm)
      if (source.meter) for (const m of style.matchAll(new RegExp(meter,'g'))) check(m[1].replace(/\s/g,'')===source.meter)
    }
    check(styles.length+positive.length<=50)
    return {duration_ms:durations[i],text:lyrics,positive_styles:[...styles,...positive],negative_styles:[...negative],context_adherence:'high'}
  })
}
