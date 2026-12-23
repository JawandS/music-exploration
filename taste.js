import {existsSync,readFileSync,renameSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {validId} from './library.js'
import {indexSong} from './public/catalog.js'
import {evidence,questionDue} from './public/taste.js'

const blank=()=>({revision:0,epoch:0,paused:false,questions:true,answers:{},songs:{},metrics:{}})
const periods=['morning','afternoon','evening','night']
const values={bass:['light','balanced','heavy'],voice:['sung','rap','chopped','instrumental']}
const week=()=>Math.floor(Date.now()/604800000)

export function decay(song,now=week()) {
  const factor=.85**Math.max(0,now-song.week)
  for (const key of ['score',...periods]) if (song[key]) song[key]*=factor
  song.week=now
}

export function preferences(root) {
  const file=join(root,'taste.json')
  let state
  const seen=new Set()
  function read() {
    state ??= existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : blank()
    for (const item of Object.values(state.songs)) decay(item)
    return state
  }
  function update(body,song) {
    const current=read()
    const {event,action,slot,id,trait,value}=body
    if (!validId(event)) return null
    if (seen.has(event)) return current
    let next=structuredClone(current)
    if (action==='reset') {
      next={...blank(),paused:current.paused,questions:current.questions,epoch:current.epoch+1}
    } else if (['paused','questions'].includes(action) && typeof value==='boolean') {
      next[action]=value
      next.epoch++
    } else {
      if (body.epoch!==current.epoch || current.paused) return current
      if (action==='question' || action==='between') {
        if (!song || song.id!==id || !current.questions) return null
        const due=questionDue(current.cadence,id)
        if (action==='question' && due && Object.hasOwn(values,trait)) {
          next.cadence={last:id,trait,between:[]}
        } else if (action==='between' && !due && current.cadence.last!==id &&
            !current.cadence.between.includes(id) && current.cadence.between.length<2) {
          next.cadence.between.push(id)
        } else return current
      } else if (action==='answer') {
        if (!current.questions || !Object.hasOwn(values,trait) || !(value===null || values[trait].includes(value))) return null
        if (value===null) delete next.answers[trait]
        else next.answers[trait]=value
      } else {
        if (!song || song.id!==id || !periods.includes(slot) ||
            !['replay','early','skip','late','remove','sustained','discoveryLike','start'].includes(action)) return null
        next.metrics[action]=Math.min(100000,(next.metrics[action]||0)+1)
        const entry=next.songs[id] || {week:week(),score:0}
        if (action==='sustained') entry.heard=true
        const weight={replay:1,early:-1,skip:-.55,late:-.15,remove:-.25}[action]
        if (weight) {
          entry.score=Math.max(-4,Math.min(4,entry.score+weight))
          entry[slot]=Math.max(-5,Math.min(5,(entry[slot]||0)+weight))
        }
        if (weight || entry.heard) next.songs[id]=entry
        const ids=Object.keys(next.songs)
        if (ids.length>256) delete next.songs[ids.sort((a,b)=>next.songs[a].week-next.songs[b].week)[0]]
      }
    }
    next.revision=current.revision+1
    if (root!=='/data') mkdirSync(root,{recursive:true,mode:0o700})
    writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600})
    renameSync(file+'.tmp',file)
    seen.add(event)
    if (seen.size>512) seen.delete(seen.values().next().value)
    return state=next
  }
  return {read,update}
}

// Only a few catalog terms and fixed musical choices leave the station.
// One isolated skip cannot penalize an entire style.
export function hints(songs,state,slot) {
  const scores=new Map()
  for (const song of songs) {
    const score=song.rating==='like' ? 6 : song.rating==='dislike' ? -6 : evidence(state.songs[song.id],slot)
    if (!score) continue
    const tags=indexSong(song).tags
    for (const tag of [...tags.genre,...tags.mood]) scores.set(tag,(scores.get(tag)||0)+score)
  }
  const ranked=[...scores].sort((a,b)=>b[1]-a[1])
  const terms=ranked.filter(([,s])=>s>=1).slice(0,2).map(([t])=>t)
  const avoid=ranked.filter(([,s])=>s<=-1.75).slice(-2).map(([t])=>t)
  return {terms,avoid,...state.answers}
}

const starters=[
  ['Dark phonk','Phonk','slow','heavy','chopped','driving','gritty cowbell and sliding subs'],
  ['Rubber bass','Funk','medium','heavy','instrumental','bouncy','elastic bass and clipped guitar'],
  ['Glass keys','Ambient','slow','light','instrumental','loose','felt piano and bowed glass'],
  ['Velvet swing','Jazz','medium','balanced','sung','loose','upright bass and brushed snare'],
  ['Neon house','House','fast','heavy','chopped','driving','organ stabs and sidechain swells'],
  ['Dusty rap','Hip-hop','medium','heavy','rap','bouncy','muted horns and vinyl crackle'],
  ['Acoustic glow','Folk','slow','light','sung','loose','fingerpicked guitar and mandolin'],
  ['Fuzz riff','Rock','fast','balanced','instrumental','driving','distorted baritone guitar'],
  ['Tape haze','Lo-fi','slow','balanced','instrumental','bouncy','warped cassette and muted brass']
]

export function palette(songs,state,profile='',turn=0) {
  const {terms,avoid,bass,voice}=hints(songs,state)
  const defaults=indexSong({prompt:profile}).tags.genre
  const available=starters.filter(([,style])=>!avoid.includes(style))
  const options=available.map(([name,style,pace,weight,vocals,groove,instruments])=>({
    name,style,pace,bass:weight,voice:vocals,groove,instruments
  }))
  const fit=o=>Number(terms.includes(o.style))*6+Number(defaults.includes(o.style))*3+
    Number(o.bass===bass)+Number(o.voice===voice)
  const first=options.sort((a,b)=>fit(b)-fit(a))[0]
  const varied=options.filter(o=>o.groove!==first.groove && o.voice!==first.voice)
  const second=varied[turn%varied.length]
  const distant=options.filter(o=>![first.groove,second.groove].includes(o.groove))
  const third=distant.sort((a,b)=>Number(a.bass===first.bass)-Number(b.bass===first.bass))[0]
  return [{...first,bass:bass||first.bass,voice:voice||first.voice},second,third]
}
