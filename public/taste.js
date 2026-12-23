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

// Remember only the most recent exposure and up to two intervening songs.
// No dates, positions or full sequence. Legacy accounts start eligible.
export function questionDue(cadence,id,queued=false) {
  if (cadence?.cooldown) return false
  return queued || !cadence || (cadence.between.length===2 && !cadence.between.includes(id))
}

export function questionTrait(song,state) {
  const voice=voiceType(song)
  if (voice && voice!=='instrumental' && (!song.choices?.bass || state.cadence?.trait==='bass')) return 'voice'
  return 'bass'
}

// Period-specific evidence wins, with global and pre-upgrade defaults behind it.
export function strongest(weights) {
  return Object.keys(weights).sort((a,b)=>weights[b]-weights[a])[0]
}
export function answersFor(state,slot) {
  const answers={...state?.answers,...(slot && state?.legacy)}
  for (const [trait,buckets] of Object.entries(state?.feedback || {})) {
    const local=buckets[slot]
    if (Object.hasOwn(buckets,slot)) answers[trait]=strongest(local)
  }
  return answers
}

const colors=['pronounced pitch correction','smooth processed delivery','sliding syncopated bass','clipped synth riff']
export function matchTraits(state,slot) {
  const scores=[0,0,0,0]
  for (const vote of Object.values(state?.matches || {})) {
    scores[vote.winner]+=slot && vote.slot===slot ? 2 : 1
  }
  return [0,2].flatMap(i=>scores[i]===scores[i+1] ? [] : [colors[scores[i]>scores[i+1] ? i : i+1]])
}

export function guided(starts,state,slot) {
  if (!starts?.length) return starts
  const [first,...others]=starts
  const {bass,voice}=answersFor(state,slot)
  const match=matchTraits(state,slot)
  const preset={...first,bass:bass||first.bass,voice:voice||first.voice}
  const delivery=match.find(t=>colors.indexOf(t)<2)
  if (delivery && preset.voice!=='instrumental') preset.texture=delivery
  const riff=match.find(t=>colors.indexOf(t)>=2)
  if (riff) preset.instruments=riff
  return [preset,...others]
}
