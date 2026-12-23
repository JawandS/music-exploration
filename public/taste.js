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
export function questionDue(cadence,id) {
  return !cadence || (cadence.between.length===2 && !cadence.between.includes(id))
}

export function questionTrait(song,state) {
  const voice=voiceType(song)
  if (voice && voice!=='instrumental' && (!song.choices?.bass || state.cadence?.trait==='bass')) return 'voice'
  return 'bass'
}
