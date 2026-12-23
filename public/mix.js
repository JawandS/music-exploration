import { fields, words } from './catalog.js'
import { lyricBlock, readChoices } from './choices.js'

// Automatic picks are copies. Neither queue ownership nor play history is
// attached to the library, sent to the server, or saved between sessions.
export function enqueueManual(queue,track) {
  const duplicate = queue.findIndex(item=>item.auto && track.id && item.id===track.id)
  if (duplicate>=0) queue.splice(duplicate,1)
  queue.splice(queue.findLastIndex(item=>!item.auto)+1,0,track)
}

export function moveTrack(queue,from,to) {
  if (from<0 || from>=queue.length || to<0 || to>=queue.length || from===to) return false
  const [track]=queue.splice(from,1)
  delete track.auto
  queue.splice(to,0,track)
  return true
}

const changes = [
  ['pace','fast',/\b(?:faster|speed it up|quicker|higher tempo)\b/i],
  ['pace','slow',/\b(?:slower|slow it down|lower tempo)\b/i],
  ['bass','light',/\b(?:less|lighter|reduce|lower) (?:the )?bass\b/i],
  ['bass','heavy',/\b(?:more|heavier|boost|stronger) (?:the )?bass\b/i],
  ['energy','calm',/\b(?:calmer|gentler|less intense|less energy)\b/i],
  ['energy','intense',/\b(?:more intense|more energy|more energetic)\b/i]
]
const instrumental = /\b(?:instrumental|vocal free|(?:no|without|avoid|exclude|remove) (?:any )?(?:lead |backing )?(?:vocals?|lyrics|singing|voices?))\b/
const novelty = /\b(?:something (?:different|new)|(?:new|original|fresh) (?:song|track|recording)|create|generate|compose)\b/i
const relative = /^(?:more|less|keep|same|like this|make it|without|no|avoid|add|remove|try a little|a bit|a little)\b/i
const exclusion = /\b(?:no|not|without|avoid|exclude|remove) (?:any )?(?:lead |backing )?([\p{L}\p{N}]+(?: or [\p{L}\p{N}]+)*)/gu

// A steering turn replaces individual traits. A new brief replaces the whole
// direction. Explicit novelty preserves bans, not a growing chat transcript.
export function steer(previous,input='',choices) {
  const text=input.trim()
  const original=novelty.test(text)
  const adjusted={}
  for (const [field,value,pattern] of changes) if (pattern.test(text)) adjusted[field]=value
  if (instrumental.test(words(text))) adjusted.voice='instrumental'
  const carry=previous && !original && (!text || relative.test(text) ||
    changes.some(([,,pattern])=>pattern.test(text)))
  let mood=text
  if (carry && previous.mood) {
    let base=previous.mood.replace(novelty,'')
    for (const [field,,pattern] of changes) if (adjusted[field]) base=base.replace(pattern,'')
    if (adjusted.pace) base=base.replace(/\b(?:slow|fast|medium)(?: tempo)?\b/ig,'')
    if (adjusted.bass) base=base.replace(/\b(?:heavy|light|balanced) bass\b/ig,'')
    mood=[base.replace(/^[, ]+|[, ]+$/g,''),text].filter(Boolean).join(', ')
  } else if (original && previous) {
    const bans=[...words(previous.mood || '').matchAll(exclusion)].map(match=>match[0])
    if (previous.choices?.voice==='instrumental') adjusted.voice='instrumental'
    mood=[...new Set([...bans,text])].join(', ')
  }
  if (mood.length>500) throw new Error('Shorten the direction or start a new mood.')
  const combined=readChoices({...(carry && previous.choices),...adjusted,...choices},mood)
  return {mood,choices:combined,original}
}

const filler=new Set('a an the and or of at for to with some please play me my i want feel like something music song songs track tracks in mood for make it more less little bit keep same this that only very'.split(' '))
const synonyms = {
  peaceful:'calm',gentle:'calm',relaxed:'calm',mellow:'calm',chill:'calm',
  energetic:'intense',upbeat:'bright',happy:'bright',joyful:'bright',
  melancholy:'sad',melancholic:'sad',sombre:'sad',somber:'sad',
  guitars:'guitar',drums:'drum',vocals:'vocal',singing:'vocal',sung:'vocal',voices:'vocal',
  voice:'vocal',singer:'vocal',singers:'vocal',vocalist:'vocal',vocalists:'vocal',choir:'vocal',sing:'vocal',
  rapper:'rap',rapping:'rap',uptempo:'fast',downtempo:'slow'
}
function tokens(text) {
  const normalized=words(text).replace(/\b(?:lo fi|hip hop|r b)\b/g,s=>s.replace(' ',''))
  return new Set(normalized.split(' ').filter(t=>t && !filler.has(t)).map(t=>Object.hasOwn(synonyms,t) ? synonyms[t] : t))
}
function describe(text,choices) {
  const banned=new Set()
  const normalized=words(text).replace(/\bvocal free\b/g,'no vocals')
  const positive=normalized.replace(exclusion,(_,negative)=>{
    for (const term of tokens(negative)) banned.add(term)
    return ''
  })
  const terms=tokens(positive+' '+(choices?.style || '')+' '+(choices?.mood || ''))
  const traits={...choices}
  if (terms.has('vocal') || terms.has('rap')) traits.voice=terms.has('rap') ? 'rap' : 'sung'
  else if (instrumental.test(words(text))) traits.voice='instrumental'
  if (!traits.pace) traits.pace=['slow','fast','medium'].find(value=>terms.has(value))
  if (!traits.energy) traits.energy=['calm','intense'].find(value=>terms.has(value))
  if (!traits.bass) {
    if (/\b(?:heavy bass|prominent low end|bass heavy)\b/.test(positive)) traits.bass='heavy'
    if (/\b(?:light bass|subtle low end|bass light)\b/.test(positive)) traits.bass='light'
  }
  return {terms,banned,traits}
}

function fit(song,intent) {
  const parts=[song.prompt,song.submittedPrompt || song.refinedPrompt].filter(Boolean)
  const description=parts.map(text=>text.slice(0,lyricBlock(text)?.index)).join(' ')
  const {terms,traits}=describe(description,song.choices)
  const hasLyrics=parts.some(text=>lyricBlock(text))
  if (hasLyrics && traits.voice!=='rap') traits.voice='sung'
  for (const term of intent.banned) {
    if (terms.has(term) || (term==='rap' && traits.voice==='rap') || (term==='bass' && traits.bass==='heavy')) return null
  }
  const voice=intent.traits.voice
  if (voice && (voice==='vocal' ? !['sung','rap'].includes(traits.voice) : voice!==traits.voice)) return null
  let score=0, confident=true
  for (const key of ['bass','pace','energy']) {
    if (!intent.traits[key]) continue
    if (traits[key] && traits[key]!==intent.traits[key]) return null
    if (!traits[key]) confident=false
    else score++
  }
  for (const term of intent.terms) {
    if (term==='instrumental' || term==='vocal') continue
    if (terms.has(term)) score++
    else confident=false
  }
  return {score,confident}
}

export function createMix(random=Math.random) {
  const removed=new Set()
  const recent=[]
  function finish(id,fraction) {
    if (!id) return
    recent.unshift({id,weight:fraction>=.7 ? 2 : fraction<.25 ? -1 : 0})
    recent.length=Math.min(10,recent.length)
  }

  function rank(catalog,queue,active,intent={}) {
    const excluded=new Set([active?.id,...removed,...queue.map(track=>track.id || track.requestId)])
    const history=recent.map(item=>item.id)
    if (!active) excluded.add(history[0])
    for (const item of recent) if (item.weight<0) excluded.add(item.id)

    const tags=new Map(), affinity=new Map()
    function learn(id,weight) {
      for (const tag of tags.get(id) || []) affinity.set(tag,(affinity.get(tag)||0)+weight)
    }
    let mood=(intent.mood || '').replace(novelty,'')
    for (const [field,,pattern] of changes) if (intent.choices?.[field]) mood=mood.replace(pattern,'')
    const wanted=describe(mood,intent.choices)
    if (instrumental.test(words(mood))) {
      wanted.traits.voice='instrumental'
    } else if (intent.choices?.voice) {
      wanted.traits.voice=intent.choices.voice
    } else if (wanted.traits.voice==='sung') wanted.traits.voice='vocal'
    const pool=[]
    for (const {song,index} of catalog.values()) {
      tags.set(song.id,fields.flatMap(field=>index.tags[field].map(tag=>field+':'+words(tag))))
      if (song.rating) learn(song.id,song.rating==='like' ? 3 : -3)
      if (song.rating==='dislike' || excluded.has(song.id)) continue
      const result=fit(song,wanted)
      if (result) pool.push({song,...result})
    }
    for (const {id,weight} of recent) learn(id,weight)
    const seen=new Map()
    function include(id) {
      for (const tag of tags.get(id) || []) seen.set(tag,(seen.get(tag)||0)+1)
    }
    for (const track of queue) include(track.id)

    // First compare fit. Ratings and listening only break ties among matches.
    // Relax recency for a small collection, never replay the active song.
    for (const entry of pool) {
      const {song}=entry
      const last=history.indexOf(song.id)
      let taste=random()+(song.rating==='like' ? 1 : 0)
      for (const tag of tags.get(song.id)) taste+=Math.max(-3,Math.min(3,affinity.get(tag)||0))
      entry.priority=(entry.confident ? 10000 : 0)+entry.score*100+
        (last<0 ? 0 : -500+last*20)+Math.max(-8,Math.min(8,taste))
    }
    const matches=[], candidates=[]
    while (pool.length && candidates.length<10) {
      let best,bestScore
      for (const entry of pool) {
        let score=entry.priority
        for (const tag of tags.get(entry.song.id)) score-=2*(seen.get(tag)||0)
        if (!best || score>bestScore) { best=entry; bestScore=score }
      }
      pool.splice(pool.indexOf(best),1)
      candidates.push(best.song.id)
      if (best.confident && !intent.original) matches.push(best.song)
      include(best.song.id)
    }
    return {matches,candidates,recent:history}
  }

  return {
    rank,finish,
    remove(id){ if (id) removed.add(id) },
    reset(){ recent.length=0; removed.clear() },
    stop(queue){ for (let i=queue.length-1;i>=0;i--) if (queue[i].auto) queue.splice(i,1) }
  }
}
