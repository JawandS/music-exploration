import {answerFit,evidence,period,answersFor,voiceType} from './taste.js'
import {fitProfile,resolved} from './profile.js'
import { lyricBlock, vocalIntent } from './choices.js'
import { fields, words, indexSong } from './catalog.js'

export function enqueueManual(queue,track) {
  const duplicate=queue.findIndex(item=>item.auto && item.id===track.id)
  if (duplicate>=0) queue.splice(duplicate,1)
  queue.splice(queue.findLastIndex(item=>!item.auto)+1,0,track)
}

export function moveTrack(queue,from,to) {
  if (from<0 || from>=queue.length || to<0 || to>=queue.length || from===to) return false
  const [track]=queue.splice(from,1)
  queue.splice(to,0,track)
  // Moving past a suggestion accepts its place in the manual sequence.
  for (let i=0;i<=to;i++) delete queue[i].auto
  return true
}

// These are clues from the request, never measurements. A missing trait
// neither matches nor conflicts. Strip words to sing before reading any cue.
const dimensions=['pace','groove','energy','bass','voice']
const cache=new WeakMap()
function prose(text='') {
  return text.slice(0,lyricBlock(text)?.index).split(/\[|\b(?:hook|bridge|lyrics are|sing (?:these |the )?(?:lines|words))\s*[:“"]/i)[0]
}
function sound(song) {
  const brief=song.submittedPrompt || song.refinedPrompt
  const choices=song.choices || {}
  const selected=JSON.stringify(choices)
  const prior=cache.get(song)
  if (prior && prior.prompt===song.prompt && prior.brief===brief && prior.selected===selected) return prior.value
  const negative=[]
  const raw=[song.prompt,brief,choices.style,choices.mood].filter(Boolean).map(prose).join('. ')
  // A comma can resume positive directions ("no vocals, dark folk").
  // Keep a joined exclusion list together ("no jazz, folk or rap").
  const prompt=raw.replace(/\b(?:no|not|without|avoid|exclude|less|never use)\b\s*([^.;!\n]*?)(?=[.;!\n]|\b(?:but|instead|use|keep|with|bring|add|play)\b|$)/gi,(_,phrase)=>{
    const [first,...rest]=phrase.split(',')
    if (rest.length && !/\b(?:and|or|nor)\b/i.test(rest.join(' '))) {
      negative.push(first)
      return ' '+rest.join(',')
    }
    negative.push(phrase)
    return ' '
  })
  const blocked=negative.length ? indexSong({prompt:negative.join('. ')}).tags : null
  const tags=indexSong({prompt}).tags
  if (blocked) for (const field of fields) tags[field]=tags[field].filter(tag=>!blocked[field].includes(tag))
  const traits={
    pace:prompt.match(/\b(fast|medium|slow)[ -](?:tempo|pace|pulse|beat)\b/i)?.[1]?.toLowerCase(),
    groove:prompt.match(/\b(bouncy|driving|loose)[ -](?:groove|rhythm)\b/i)?.[1]?.toLowerCase(),
    energy:prompt.match(/\b(calm|steady|intense)[ -]energy\b/i)?.[1]?.toLowerCase(),
    bass:prompt.match(/\b(light|balanced|heavy)[ -](?:sub[ -]?)?bass\b/i)?.[1]?.toLowerCase(),
    voice:vocalIntent(raw)==='instrumental' ? 'instrumental' :
      /\b(?:vocal chops|chopped vocals)\b/i.test(prompt) ? 'chopped' : voiceType({prompt})
  }
  for (const key of dimensions) if (choices[key]) traits[key]=choices[key]
  const value={tags,traits,blocked:blocked && fields.some(field=>blocked[field].length) ? blocked : null,prompt}
  cache.set(song,{prompt:song.prompt,brief,selected,value})
  return value
}

// Refill on a substantive change to the stream's metadata, not a cover,
// rating, timestamp, title or lyric update.
export function soundKey(song) {
  if (!song) return ''
  const {tags,traits,blocked}=sound(song)
  return JSON.stringify([tags,traits,blocked])
}

const overlaps=(a,b)=>a.some(tag=>b.includes(tag))
const families=[
  ['Phonk','Trap','Hip-hop','Rap'],['House','Techno','Trance','EDM'],
  ['Ambient','Electronic','Synthwave'],['Folk','Bluegrass','Country'],
  ['Rock','Metal','Punk','Post-punk'],['Soul','R&B','Funk']
]
function continuity(current,next) {
  if (!current) return 0
  const {tags,traits,blocked}=current
  if (fields.some(field=>(blocked && overlaps(blocked[field],next.tags[field])) ||
      (next.blocked && overlaps(next.blocked[field],tags[field])))) return -10
  const same=overlaps(tags.genre,next.tags.genre)
  const near=!same && families.some(group=>overlaps(group,tags.genre) && overlaps(group,next.tags.genre))
  let score=same ? 6 : near ? 2 : 0
  score+=2*Math.min(2,tags.mood.filter(tag=>next.tags.mood.includes(tag)).length)
  for (const key of dimensions) {
    if (traits[key] && next.traits[key]) score+=traits[key]===next.traits[key] ? 2 : -1
  }
  return score
}

export function createMix(random=Math.random) {
  const removed=new Set(), heard=new Set()
  let avoid=[], remaining=0, turn=0
  const indexedTags=new WeakMap()
  function finish(id) {
    if (id) heard.add(id)
  }
  function tagsOf(index) {
    return fields.flatMap(field=>index.tags[field].map(tag=>field+':'+words(tag)))
  }
  function picks(catalog,queue,active,state={},count=0,slot=period()) {
    state ??= {}
    const excluded=new Set([active?.id,...removed,...heard,...queue.map(item=>item.id)])
    const saved=active && catalog.get(active.id)?.song
    const current=active && sound(saved && saved!==active ? {...saved,...active} : active)
    const affinity=new Map(),pool=[]
    for (const {song,index} of catalog.values()) {
      const info=sound(song)
      const tags=tagsOf(info)
      if (index) indexedTags.set(index,tags)
      const weight=song.rating==='like'?2:song.rating==='dislike'?-2:0
      for (const tag of tags) affinity.set(tag,(affinity.get(tag)||0)+weight)
      if (song.rating!=='dislike' && song.available!==false && !excluded.has(song.id)) pool.push({song,tags,info})
    }
    for (const entry of pool) {
      const fit=entry.tags.reduce((sum,tag)=>sum+Math.max(-2,Math.min(3,affinity.get(tag))),0)
      const {song,info}=entry
      const genre=info.tags.genre[0]
      const musical={prompt:info.prompt,id:song.id,choices:{...song.choices,...info.traits}}
      const legacy=answersFor(state,slot,genre)
      for(const {trait} of resolved(state,slot,genre)) delete legacy[trait]
      // Keep the idle favorite shortcut. During playback a like is one
      // explicit preference alongside the listener's other feedback.
      const favorite=song.rating==='like' ? (current ? 4 : 22) : 0
      entry.score=favorite+Math.max(-3,Math.min(3,fit))+
        fitProfile(musical,info.tags,state,slot)+answerFit(musical,legacy)+evidence(state.songs?.[song.id],slot)+random()
      // An exact repeat of a dismissed sound gets more of a penalty than
      // another candidate sharing just its genre, e.g. two kinds of jazz.
      const shared=remaining>0 ? entry.tags.filter(tag=>avoid.includes(tag)).length : 0
      entry.similar=shared>0
      entry.proximity=continuity(current,info)-(shared ? 2+shared : 0)
    }
    pool.sort((a,b)=>b.proximity-a.proximity || Number(a.similar)-Number(b.similar) || b.score-a.score)
    const choices=[]
    for(let i=0;i<count && pool.length;i++) {
      const explore=++turn%4===0
      // Discovery can trade a little similarity for a new neighbor, but
      // must not pull an unrelated song ahead of a fitting one.
      const threshold=Math.max(1,pool[0].proximity-1)
      const at=explore ? pool.findIndex(({song,tags,similar,proximity})=>!similar && !song.rating &&
        !state.songs?.[song.id]?.heard && (current ? proximity>=threshold : tags.every(tag=>!(affinity.get(tag)>0)))) : -1
      const {song}=pool.splice(at<0?0:at,1)[0]
      choices.push(at>=0 ? {...song,discovery:true} : song)
      if (remaining>0) remaining--
    }
    return choices.concat(pool.map(({song})=>song))
  }
  return {
    picks,finish,
    remove(id){if(id) removed.add(id)},
    dismiss(id,index){
      if (!index || removed.has(id)) return false
      removed.add(id)
      avoid=indexedTags.get(index) || tagsOf(index)
      remaining=3
      return true
    },
    accept(id){removed.delete(id)},
    restart(){heard.clear()},
    reset(){removed.clear(); heard.clear(); avoid=[]; remaining=turn=0}
  }
}
