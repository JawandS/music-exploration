// Keep source timing independent of generated prose. A section name, bar
// range or time is evidence only outside the listener's supplied words.
const range=/\bbars?\s*(\d+)\s*(?:[-–—]|to|through)\s*(\d+)\b/i
const bars=/\b(\d+)\s*[- ]?bars?\b/i
const duration=/\b(\d+(?:\.\d+)?)\s*[- ]?s(?:ec(?:ond)?s?)?\b/i
const clock=/\b(?:(\d+):)?(\d+(?:\.\d+)?)\s*(?:s\b)?\s*[-–—]\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*s(?:ec(?:ond)?s?)?\b|\b(\d+):(\d\d)\s*[-–—]\s*(\d+):(\d\d)\b/i
const role=/^(?:intro|verse|pre[- ]?chorus|chorus|hook|build(?:[- ]?up)?|lift|drop|bridge|refrain|break(?:down)?|interlude|outro|ending|finale|section)(?:\s+(?:\d+|[A-Z]))?\b/i
const trim=s=>s.replace(/^[\s:.,|()\[\]–—-]+|[\s:.,|()\[\]–—-]+$/g,'').trim()
const key=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
// Only fixed rule IDs and numeric positions can cross the error boundary.
export class PlanError extends Error {
  constructor(rule,section) {
    super('Invalid arrangement')
    this.rule=rule
    this.section=section
  }
}
function check(ok,rule='structure',section) {
  if (!ok) throw new PlanError(rule,section)
}
export function atSection(index,fn) {
  try {return fn()} catch (error) {
    if (error instanceof PlanError) error.section=index+1
    throw error
  }
}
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
      (sections.length<2 || sections.every(s=>/^(?:verse|chorus|hook|bridge|refrain)\b/i.test(s.name)))) {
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
  const fixed=sections.map((part,i)=>atSection(i,()=>{
    const original=source.sections[i]
    if (part.bars!=null) check(Number.isInteger(part.bars) && part.bars>0)
    if (part.seconds!=null) check(Number.isFinite(part.seconds) && part.seconds>0)
    const count=original?.bars ?? part.bars
    if (original?.bars && part.bars!=null) check(original.bars===part.bars,'bar-count')
    if (original?.seconds && part.seconds!=null) check(Math.abs(original.seconds-part.seconds)<0.01,'section-time')
    const value=original?.seconds ?? (bar && count ? bar*count : part.seconds)
    if (bar && count && part.seconds!=null) {
      const end=source.tail && i===sections.length-1 && source.sections.every(s=>s.bars)
      const withTail=end && seconds-source.sections.slice(0,-1).reduce((n,s)=>n+s.bars*bar,0)
      check(Math.abs(bar*count-part.seconds)<0.5 || (end && Math.abs(withTail-part.seconds)<0.01),'section-time')
    }
    weights.push(value==null ? count || 1 : 0)
    return value || 0
  }))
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
  return durations
}

// Source labels and calculated boundaries are authoritative. Musical
// interpretation belongs to the separate reviewer of the compiled request.
const clockRange=/\b(?:(\d+):)?(\d+(?:\.\d+)?)\s*s?\s*(?:[-–—]|to)\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*(?:s(?:ec(?:ond)?s?)?\b|(?<=\d)(?![\d.]))/i
function checkWindow(label,start,end) {
  const span=label.match(clockRange)
  if (!span || (!span[1] && !span[3] && !/s/i.test(span[0]))) return label
  const from=Number(span[1]||0)*60+Number(span[2])
  const to=Number(span[3]||0)*60+Number(span[4])
  check(Math.abs(start-from)<0.05 && Math.abs(end-to)<0.05,'time-range')
  return label.replace(span[0],'')
}
function sectionName(original,part,source,start,end) {
  const name=original.name
  if (!name) return part.name
  const span=part.name.match(range)
  if (span) {
    const index=source.sections.indexOf(original)
    const first=1+source.sections.slice(0,index).reduce((sum,s)=>sum+s.bars,0)
    check(original.bars && Number(span[1])===first && Number(span[2])===first+original.bars-1,'bar-range')
  }
  if (part.name.match(bars)) check(Number(part.name.match(bars)[1])===original.bars,'bar-count')
  const label=checkWindow(part.name.replace(range,'').replace(bars,''),start,end)
  const length=label.match(duration)
  if (length) check(Math.abs(Number(length[1])-(end-start))<0.05,'section-time')
  const short=key(label.replace(duration,''))
  check(key(name)===short || (short.length>=3 && key(name).startsWith(short) &&
    source.sections.filter(s=>key(s.name).startsWith(short)).length===1),'section-name')
  return name
}
export function compile(source,sections,seconds) {
  check(Array.isArray(sections) && sections.length>=1 && sections.length<=30)
  const explicit=source.sections.length>0
  if (explicit) check(sections.length===source.sections.length,'section-count')
  const durations=timing(source,sections,seconds)
  return sections.map((part,i)=>atSection(i,()=>{
    const {name,positive,negative,lyrics}=part
    check(typeof name==='string' && name.length<=100 && !/[\r\n]/.test(name))
    check(typeof lyrics==='string' && lyrics.length<=6132)
    const lines=lyrics.split('\n')
    check(lines.length<=30 && lines.every(line=>line.length<=200))
    for (const list of [positive,negative]) check(Array.isArray(list) && list.length<=50 &&
      list.every(s=>typeof s==='string' && s.trim() && s.length<=4100))
    const start=durations.slice(0,i).reduce((a,b)=>a+b,0)/1000
    const end=start+durations[i]/1000
    const label=explicit ? sectionName(source.sections[i],part,source,start,end) : name
    if (explicit) for (const style of positive) {
      if (/^(?:from |section |plays? )?\d+:\d+.*\bonly\b/i.test(style)) checkWindow(style,start,end)
    }
    const styles=label ? [label] : []
    if (explicit) {
      if (source.bpm) styles.push(source.bpm+' BPM')
      if (source.meter) styles.push(source.meter)
    }
    for (const style of positive) {
      if (source.bpm) for (const m of style.matchAll(new RegExp(tempo,'gi'))) check(Number(m[1])===source.bpm)
      if (source.meter) for (const m of style.matchAll(new RegExp(meter,'g'))) check(m[1].replace(/\s/g,'')===source.meter)
    }
    check(styles.length+positive.length<=50)
    return {duration_ms:durations[i],text:lyrics,positive_styles:[...styles,...positive],negative_styles:[...negative],context_adherence:'high'}
  }))
}
