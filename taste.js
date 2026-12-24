import {traits as values,keyOf,intensityCue,intensityHint,resolved} from './public/profile.js'
import {revise} from './profile.js'
import {existsSync,readFileSync,renameSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {validId} from './library.js'
import {indexSong} from './public/catalog.js'
import {evidence,questionDue,answersFor,strongest,matchTraits,guided} from './public/taste.js'

const blank=()=>({revision:0,epoch:0,paused:false,questions:true,answers:{},songs:{},metrics:{}})
const periods=['morning','afternoon','evening','night']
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
    if (!state) {
      state=existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : blank()
      if (!state.feedback && Object.keys(state.answers).length) state.legacy={...state.answers}
    }
    for (const item of Object.values(state.songs)) decay(item)
    return state
  }
  function persist(next) {
    next.revision=state.revision+1
    if (root!=='/data') mkdirSync(root,{recursive:true,mode:0o700})
    writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600})
    renameSync(file+'.tmp',file)
    return state=next
  }
  // Only a bounded set of pair results, never clips, prompts, or timestamps.
  function match({id,index,winner,loser,slot,undo}) {
    const current=read()
    if ((current.paused && !undo) || !validId(id) || ![0,1,2].includes(index)) return current
    const key=id+':'+index
    const next=structuredClone(current)
    const matches=next.matches ??= {}
    if (undo && !matches[key]) return current
    if (undo) delete matches[key]
    else {
      if (![winner,loser].every(n=>[0,1,2,3].includes(n)) || winner===loser) return current
      matches[key]={winner,...(periods.includes(slot) && {slot})}
      if (Object.keys(matches).length>12) delete matches[Object.keys(matches)[0]]
    }
    return persist(next)
  }
  function update(body,song) {
    const current=read()
    const {event,action,slot,id,trait,value}=body
    if (!validId(event)) return null
    if (seen.has(event) || current.recentEvents?.includes(event)) return current
    let next=structuredClone(current)
    if (['preview','apply','correct'].includes(action)) {
      const proposed=revise(current,body)
      if (!proposed || proposed===current || action==='preview') return proposed
      return persist(proposed)
    }
    if (action==='reset') {
      next={...blank(),profile:{version:1,migrated:true,entries:[],events:[]},paused:current.paused,questions:current.questions,epoch:current.epoch+1}
    } else if (['paused','questions'].includes(action) && typeof value==='boolean') {
      next[action]=value
      next.epoch++
    } else {
      if (body.epoch!==current.epoch || current.paused) return current
      if (['question','between','dismiss'].includes(action)) {
        if (!song || song.id!==id || !current.questions) return null
        const due=questionDue(current.cadence,id,body.queued===true,slot)
        const cadence=next.cadence
        if (action==='question' && due && Object.hasOwn(values,trait)) {
          next.cadence={last:id,slot,trait,event,revision:current.revision,...(trait==='feel' && {baseline:intensityCue(song)}),recent:[trait,...(cadence?.recent||[])].slice(0,3),between:[],dismissals:cadence?.dismissals || 0}
        } else if (action==='dismiss' && cadence?.last===id && !cadence.dismissed) {
          cadence.dismissed=true
          cadence.dismissals=Math.min(3,(cadence.dismissals||0)+1)
          if (cadence.dismissals>=2) cadence.cooldown=2
        } else if (action==='between' && !due) {
          if (cadence.cooldown) cadence.cooldown--
          if (cadence.last!==id && !cadence.between.includes(id) && cadence.between.length<2) cadence.between.push(id)
        } else return current
      } else if (action==='answer') {
        if (!current.questions || !Object.hasOwn(values,trait) || (slot!==undefined && !periods.includes(slot))) return null
        const feedback=next.feedback ??= {}
        const undo=next.undo ??= {}
        const prior=undo[trait]
        if (body.relative!==undefined) {
          const q=current.cadence
          if (!song || song.id!==id || !periods.includes(slot) || trait!=='feel' || q?.trait!==trait ||
              q.last!==id || q.slot!==slot || q.dismissed || q.event!==body.relative) return null
          const corrections=current.profile?.corrected
          if ([{trait},{trait,slot}].some(key=>corrections?.[keyOf(key)]>q.revision)) return false
          const relative=next.relative ??= {}
          if (body.undo) {
            if (prior?.event!==body.undo || relative[slot]?.event!==body.undo) return null
            if (prior.signal) relative[slot]=prior.signal
            else delete relative[slot]
            delete undo[trait]
          } else {
            if (q.answered || !['lighter','same','heavier'].includes(value)) return null
            undo[trait]={event,slot,signal:relative[slot],relative:true}
            relative[slot]={id,event,direction:value,...(q.baseline && {baseline:q.baseline})}
            next.cadence.answered=true
            next.cadence.dismissals=0
          }
        } else if (body.undo || value===null) {
          if (prior?.relative) return null
          if (!prior || (body.undo && (prior.event!==body.undo || prior.slot!==slot))) return null
          if (prior.weights) feedback[trait]=prior.weights
          else delete feedback[trait]
          if (prior.answer) next.answers[trait]=prior.answer
          else delete next.answers[trait]
          if (next.profile) {
            const entries=next.profile.entries
            const i=entries.findIndex(e=>keyOf(e)===keyOf({trait,slot}))
            if (i<0 || entries[i].event!==prior.event) return null
            entries.splice(i,1,...(prior.entry?[prior.entry]:[]))
          }
          delete undo[trait]
        } else {
          if (!values[trait].includes(value)) return null
          const watermark=current.profile?.corrected?.[keyOf({trait,slot})]
          if (watermark && (!Number.isInteger(body.revision) || body.revision<watermark)) return false
          if (prior?.event===event) return current
          undo[trait]={event,slot,entry:current.profile?.entries.find(e=>keyOf(e)===keyOf({trait,slot})),weights:current.feedback?.[trait],answer:current.answers[trait]}
          const entry={trait,value,slot,event,source:'answer',at:Date.now()}
          const profile=next.profile ??= {version:1,events:[],entries:[]}
          profile.entries=profile.entries.filter(e=>keyOf(e)!==keyOf(entry)).concat(entry).slice(-96)
          const buckets=feedback[trait] ??= {}
          // Decay on new answers only. Wall-clock jumps cannot erase a slot.
          for (const bucket of slot ? ['global',slot] : ['global']) {
            const weights=buckets[bucket] ??= {}
            for (const key of Object.keys(weights)) weights[key]*=.55
            weights[value]=(weights[value] || 0)+1
          }
          next.answers[trait]=strongest(buckets.global)
          if (next.cadence) next.cadence.dismissals=0
        }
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
    if(action==='answer') next.recentEvents=[...(current.recentEvents||[]),event].slice(-16)
    persist(next)
    seen.add(event)
    if (seen.size>512) seen.delete(seen.values().next().value)
    return state
  }
  return {read,update,match}
}

// Only a few catalog terms and fixed musical choices leave the station.
// One isolated skip cannot penalize an entire style.
export function hints(songs,state,slot,genre) {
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
  const answers=answersFor(state,slot,genre)
  const signal=state.relative?.[slot]
  if (signal && !resolved(state,slot,genre).some(e=>e.trait==='feel' && !e.tentative)) {
    const hint=intensityHint(signal)
    if (hint) answers.intensity=hint
  }
  if (answers.style || state.profile?.forgotten?.includes('style')) {
    terms.length=avoid.length=0
    if (answers.style?.startsWith('avoid ')) avoid.push(answers.style.slice(6))
  }
  if (answers.style && !answers.style.startsWith('avoid ')) terms.unshift(answers.style)
  return {terms,avoid,...answers,structured:Boolean(state.profile?.migrated),match:matchTraits(state,slot,genre)}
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

export function palette(songs,state,profile='',turn=0,slot) {
  const {terms,avoid,bass,voice}=hints(songs,state,slot)
  const defaults=indexSong({prompt:state.profile?.migrated?'':profile}).tags.genre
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
  return guided([first,second,third],state,slot)
}
