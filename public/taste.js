import {resolved} from './profile.js'
import {vocalIntent} from './choices.js'
// Inputs describe requests, not measured sound or singer identity.
export function period(hour=new Date().getHours()) {
  return hour<5 || hour>=22 ? 'night' : hour<12 ? 'morning' : hour<17 ? 'afternoon' : 'evening'
}
export function evidence(record,slot) {
  if (!record) return 0
  const local=record[slot] || 0
  return Math.max(-2,Math.min(2,record.score))+(Math.abs(local)>=3 ? Math.sign(local)*.5 : 0)
}
export function voiceType(song) {
  if (song.choices?.voice) return song.choices.voice
  const text=song.submittedPrompt || song.refinedPrompt || song.prompt || ''
  if (vocalIntent(text)==='instrumental') return 'instrumental'
  if (/\b(rap|rapping|rapped)\b/i.test(text)) return 'rap'
  if (/\b(sung|singing|singer|vocals?|lyrics:)\b/i.test(text)) return 'sung'
}
export function answerFit(song,answers={}) {
  const bass=song.choices?.bass, voice=voiceType(song)
  let fit=0
  if (bass && answers.bass) fit+=bass===answers.bass ? 4 : -2
  if (voice && answers.voice) fit+=voice===answers.voice ? 4 : -2
  return fit
}

// Sum distinct intervals from the media element. Seeking cannot earn credit.
export function listened(ranges) {
  let total=0
  for (let i=0;i<ranges.length;i++) total+=Math.max(0,ranges.end(i)-ranges.start(i))
  return total
}

export function questionDue(cadence,id,queued=false,slot=period()) {
  return !cadence?.cooldown && (cadence?.last!==id || cadence.slot!==slot)
}

export function questionTrait(song,state,slot=period()) {
  const voice=voiceType(song)
  const traits=['feel','pace','groove','bass','variety']
  if (voice && voice!=='instrumental') traits.splice(2,0,'voice')
  const known=resolved(state,slot)
  const recent=state.cadence?.recent || []
  const score=t=>(recent.includes(t)?8-recent.indexOf(t):0)+(known.some(e=>e.trait===t && !e.tentative)?4:0)
  return traits.sort((a,b)=>score(a)-score(b))[0]
}

// Period-specific evidence wins, with global and pre-upgrade defaults behind it.
export function strongest(weights) {
  return Object.keys(weights).sort((a,b)=>weights[b]-weights[a])[0]
}
export function answersFor(state,slot,genre) {
  const answers={...state?.answers,...(slot && state?.legacy)}
  for (const [trait,buckets] of Object.entries(state?.feedback || {})) {
    const local=buckets[slot]
    if (local) answers[trait]=strongest(local)
    else if (slot && !state.legacy?.[trait] && state.profile) delete answers[trait]
  }
  for(const e of resolved(state,slot,genre)) answers[e.trait]=(e.avoid?'avoid ':'')+e.value
  return answers
}

const colors=['pronounced pitch correction','smooth processed delivery','sliding syncopated bass','clipped synth riff']
export function matchTraits(state,slot,genre) {
  const scores=[0,0,0,0]
  for (const vote of Object.values(state?.matches || {})) {
    scores[vote.winner]+=slot && vote.slot===slot ? 2 : 1
  }
  const explicit=answersFor(state,slot,genre)
  const overridden=k=>explicit[k] || state?.profile?.forgotten?.includes(k)
  return [0,2].filter(i=>i===0 ? !overridden('processing') && !overridden('delivery') : !overridden('motif')).flatMap(i=>scores[i]===scores[i+1] ? [] : [colors[scores[i]>scores[i+1] ? i : i+1]])
}

export function guided(starts,state,slot) {
  if (!starts?.length) return starts
  const [first,...others]=starts
  const {bass,voice,pace,groove,energy}=answersFor(state,slot,first.style)
  const match=matchTraits(state,slot,first.style)
  const preset={...first}
  for(const [key,value] of Object.entries({bass,voice,pace,groove,energy})) if (value && !value.startsWith('avoid ')) preset[key]=value
  const delivery=match.find(t=>colors.indexOf(t)<2)
  if (delivery && preset.voice!=='instrumental') preset.texture=delivery
  const riff=match.find(t=>colors.indexOf(t)>=2)
  if (riff) preset.instruments=riff
  return [preset,...others]
}
