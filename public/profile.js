import {lyricBlock} from './choices.js'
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
  const signal=state.relative?.[slot]
  if (signal && !resolved(state,slot,tags.genre[0]).some(e=>e.trait==='feel' && !e.tentative)) {
    const cue=intensityCue(song)
    const target=intensityTarget(signal)
    if (target && cue===target) score+=2
    else if (signal.direction==='same' && signal.id===song.id) score+=1
    else if (!target && cue && signal.direction!=='same') {
      score+=(traits.feel.indexOf(cue)-1)*(signal.direction==='lighter'?-1:1)
    }
  }
  return score
}

// This is a clue from the requested sound, never a measured audio level.
// Tempo, low end and contradictory descriptions cannot set the baseline.
export function intensityCue(song) {
  const source=song.refinedPrompt || song.prompt || ''
  const text=[song.choices?.mood,source.slice(0,lyricBlock(source)?.index)]
    .filter(Boolean).join(' ')
    .replace(/\b(?:light|heavy|strong|soft|gentle|intense|aggressive|airy|mellow)[ -]+(?:sub[- ]?)?(?:bass|low end|kick|drums?|attack|tempo|pace|speed)\b/gi,'')
    .replace(/\b(?:bass|pace|tempo)\s*(?:is|:)\s*(?:gentle|intense|aggressive|airy|mellow)\b/gi,'')
  if (/\b(?:avoid|without|not|no|exclude)\b[^.,;]*\b(?:gentle|airy|intense|heavy|intensity|aggressive|mellow)\b/i.test(text)) return
  const cues=[/\b(?:light intensity|gentle|airy|mellow|low intensity)\b/i,
    /\b(?:balanced|moderate|medium) intensity\b/i,
    /\b(?:high intensity|intense|aggressive|heavy intensity)\b/i]
  const matches=traits.feel.filter((v,i)=>cues[i].test(text))
  return matches.length===1 ? matches[0] : undefined
}

export function intensityTarget(signal) {
  const i=traits.feel.indexOf(signal?.baseline)
  if (i<0) return
  return traits.feel[i+({lighter:-1,same:0,heavier:1})[signal.direction]]
}

export function intensityHint(signal) {
  if (!signal) return
  const target=intensityTarget(signal)
  if (target) return 'prefer '+target+' intensity'
  if (signal.direction!=='same') return 'lean slightly '+signal.direction+' in intensity'
}
