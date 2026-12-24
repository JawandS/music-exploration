import {genres} from './catalog.js'

export const traits={
  motif:['slides','riff'],language:['english'],feel:['light','balanced','heavy'],pace:['slow','medium','fast'],energy:['calm','steady','intense'],
  bass:['light','balanced','heavy'],groove:['bouncy','driving','loose'],voice:['sung','rap','chopped','instrumental'],
  variety:['steady','evolving','surprise'],lyrics:['sparse','full','none'],delivery:['low','smooth','growled'],
  processing:['natural','processed'],style:genres
}
export const periods=['morning','afternoon','evening','night']
export const keyOf=e=>[e.trait,e.slot,e.genre,e.temporary].join('/')
export function validEntry(entry) {
  if (!entry || !Object.keys(entry).every(key=>['trait','value','slot','genre','avoid','tentative','temporary','forget'].includes(key))) return false
  const {trait,value,slot,genre}=entry
  return Object.hasOwn(traits,trait) && traits[trait].includes(value) &&
    (slot===undefined || periods.includes(slot)) && (genre===undefined || genres.includes(genre)) &&
    ['avoid','tentative','temporary','forget'].every(k=>entry[k]===undefined || entry[k]===true)
}

export function resolved(state,slot,genre,now=Date.now()) {
  const byTrait=new Map()
  for(const e of state?.profile?.entries || []) {
    if ((e.slot && e.slot!==slot) || (e.genre && e.genre!==genre) || e.expires<=now) continue
    const rank=(e.temporary?16:0)+(e.genre?4:0)+(e.slot?4:0)+(e.tentative?0:1)
    const prior=byTrait.get(e.trait)
    if (!prior || rank>prior.rank || (rank===prior.rank && prior.at<=e.at)) byTrait.set(e.trait,{...e,rank})
  }
  return [...byTrait.values()]
}

export function fitProfile(song,tags,state,slot) {
  const requested=(song.refinedPrompt || song.prompt || '').split(/\n\nLyrics:|\[Verse/i)[0]
  const describe={
    steady:/\b(?:steady|loop|consistent|repeating|minimal)\b/i,
    evolving:/\b(?:changing|builds?|evolving|shifts?|progression)\b/i,
    surprise:/\b(?:unexpected|surprise|switch|contrast|breakdown)\b/i
  }
  let score=0
  for (const e of resolved(state,slot,tags.genre[0])) {
    const match=e.trait==='style' ? tags.genre.includes(e.value)
      : e.trait==='variety' ? describe[e.value].test(requested)
      : e.trait==='feel' ? (e.value==='light' ? ['Bright','Gentle','Playful','Light','Warm','Happy'] : e.value==='heavy' ? ['Dark','Heavy','Aggressive','Gritty'] : ['Balanced']).some(t=>tags.mood.includes(t) || song.choices?.mood?.toLowerCase()===t.toLowerCase())
      : song.choices?.[e.trait]===e.value
    if(match) score+=(e.avoid?-1:1)*(e.temporary?8:e.tentative?2:4)
  }
  return score
}
