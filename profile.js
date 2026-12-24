import {indexSong} from './public/catalog.js'
import {strongest,evidence,matchTraits} from './public/taste.js'
import {validEntry,keyOf} from './public/profile.js'
import {validId} from './library.js'

export function revise(current,body) {
  const {entries,event,revision,action}=body
  if (!validId(event) || !Array.isArray(entries) || entries.length<1 || entries.length>32 ||
      !entries.every(validEntry) || new Set(entries.map(keyOf)).size!==entries.length) return null
  const profile=current.profile || {version:1,entries:[],events:[]}
  if (profile.events.includes(event)) return current
  if (current.paused || revision!==current.revision) return false
  const next=structuredClone(current)
  const now=Date.now()
  const kept=profile.entries.filter(e=>!(e.expires<=now) && !entries.some(x=>keyOf(x)===keyOf(e)))
  const forgotten=new Set(profile.forgotten)
  const corrected={...profile.corrected}
  for(const e of entries) {
    if (!e.temporary && !e.genre) corrected[keyOf(e)]=revision+1
    if (e.trait==='feel' && !e.temporary && !e.genre && next.relative) {
      if (e.slot) delete next.relative[e.slot]
      else delete next.relative
    }
    if (e.forget) {
      if(e.genre || e.temporary) continue
      if(!e.slot) {
        forgotten.add(e.trait)
        delete next.answers[e.trait]
        if (next.legacy) delete next.legacy[e.trait]
      }
      if (next.feedback?.[e.trait]) delete next.feedback[e.trait][e.slot || 'global']
      if (next.undo) delete next.undo[e.trait]
      continue
    }
    if (!e.slot && !e.genre && !e.temporary) forgotten.delete(e.trait)
    kept.push({...e,at:now,source:action==='correct'?'settings':'chat',...(e.temporary && {expires:now+3600000})})
  }
  if(kept.length>96) return null
  next.profile={version:1,corrected,migrated:Boolean(profile.migrated || action!=='correct' || entries.some(e=>!e.temporary && e.forget)),entries:kept,forgotten:[...forgotten],events:[...profile.events,event].slice(-128)}
  next.revision=current.revision+1
  return next
}

// Build a private, bounded explanation from existing signals, never write those
// inferences back as statements or use them as additional votes.
export function explain(state,songs,slot) {
  const clues=[]
  const add=(trait,value,source,avoid=false)=>{
    if (!value || state.profile?.entries.some(e=>e.trait===trait && !e.slot && !e.genre && !e.temporary) ||
        state.profile?.forgotten?.includes(trait) || clues.some(e=>e.trait===trait)) return
    clues.push({trait,value,source,tentative:true,...(avoid && {avoid})})
  }
  for(const [trait,value] of Object.entries(state.legacy || {})) add(trait,value,'answer')
  for(const [trait,buckets] of Object.entries(state.feedback || {})){
    if(!state.profile?.entries.some(e=>e.trait===trait && e.slot===slot) && buckets[slot]){
      add(trait,strongest(buckets[slot]),'answer')
    }
  }
  const scores=new Map()
  for (const song of songs) {
    const style=indexSong(song).tags.genre[0]
    if (!style) continue
    const weight=song.rating==='like'?6:song.rating==='dislike'?-6:evidence(state.songs[song.id],slot)
    scores.set(style,weight+(scores.get(style)||0))
  }
  const top=[...scores].sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]))[0]
  if (top && Math.abs(top[1])>=1.75) add('style',top[0],Math.abs(top[1])>=6?'rating':'history',top[1]<0)
  for(const match of matchTraits(state,slot)) {
    if (match.includes('correction')) add('processing','processed','match')
    if (match.includes('delivery')) add('delivery','smooth','match')
    if (match.includes('bass')) add('motif','slides','match')
    if (match.includes('riff')) add('motif','riff','match')
  }
  return {...state,clues}
}
