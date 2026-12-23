import { validId } from './library.js'
import { indexSong } from './public/catalog.js'
import { conflicts, lyricBlock, readChoices } from './public/choices.js'

const unavailable = reason => Object.assign(new Error('Radio inactive'),{reason})
const fresh = (at, window) => Date.now() - at < window

// Only station vocabulary and temporary candidate handles reach the planner.
// Free-form prompts, titles, lyrics, account data and actual library IDs stay out.
function describe(song) {
  const {tags} = indexSong(song)
  const {voice,bass,energy,pace} = song.choices || {}
  const brief = song.submittedPrompt || song.refinedPrompt || song.prompt || ''
  const prose = brief.slice(0,lyricBlock(brief)?.index)
  const instrumental = /\b(?:instrumental|no vocals?|without vocals?)\b/i.test(prose) &&
    !lyricBlock(brief) && !conflicts({voice:'instrumental'},prose)
  const instruments = [...new Set(prose.toLowerCase().match(/\b(?:piano|guitar|strings|drums|bass|brass|synth|saxophone|violin|cello|choir|flute|percussion|organ|horns)\b/g))]
  return {...tags,instruments,bass,energy,pace,voice:voice || (instrumental?'instrumental':undefined),rating:song.rating}
}

function playlist(store, body, current, choices) {
  const songs = store.list()
  const library = new Map(songs.map(song=>[song.id,song]))
  const recent = [...new Set(body.recent || [])].slice(0,10)
  const candidates = new Map()
  const noVoice = choices?.voice==='instrumental' || (!choices?.voice &&
    /\b(?:instrumental|no vocals?|without vocals?|no singing|no lyrics)\b/i.test(body.mood))
  for (const id of new Set(body.candidates || [])) {
    const song=library.get(id)
    if (!song || song.rating==='dislike' || id===current || recent.includes(id)) continue
    const info=describe(song)
    if (noVoice && info.voice!=='instrumental') continue
    if (['voice','pace','energy','bass'].some(k=>choices?.[k] && info[k] && info[k]!==choices[k])) continue
    candidates.set(String(candidates.size+1),{id,info})
    if (candidates.size===10) break
  }
  const taste = ['like','dislike'].flatMap(rating=>songs.filter(song=>song.rating===rating).slice(0,3).map(describe))
  const input = {
    mood:body.mood,choices,original:body.original===true,taste,
    current:library.has(current) ? describe(library.get(current)) : undefined,
    recent:recent.map(id=>library.get(id)).filter(Boolean).map(describe),
    candidates:Array.from(candidates,([id,{info}])=>({id,...info}))
  }
  return {input,candidates,noVoice}
}

// A station is a short-lived permission to respond to playback, never a worker.
// Every paid step rechecks the same turn, unlock and observed playback.
export function createRadio(store,ai) {
  let station, planning
  const starts = new Map(), turns = new Map()

  function claim(map, id, limit) {
    for (const [key,at] of map) if (!fresh(at,3600000)) map.delete(key)
    if (!validId(id) || map.has(id) || map.size>=limit) throw unavailable()
    map.set(id,Date.now())
  }

  function retire(s) {
    if (!s?.turn) return
    if (planning===s.turn) {
      planning.controller.abort()
      planning=null
    }
    s.turn=null
  }

  function observe(s,playback) {
    const {id,position}=playback || {}
    const song=store.get(id)
    if (!song || !Number.isFinite(position) || position<0 || position>song.seconds+5) throw unavailable()
    const now=Date.now()
    const previous=s.sample
    if (!previous || previous.id!==id) {
      retire(s)
      s.initial=false
      s.sample={id,position,at:now,advanced:0,used:false}
      return
    }
    const elapsed=now-previous.at
    const delta=(position-previous.position)*1000
    if (delta===0) return
    if (delta<0 || elapsed>15000 || delta>elapsed*1.5+500) {
      retire(s)
      previous.advanced=0
    } else {
      previous.advanced+=Math.min(elapsed,delta)
    }
    previous.at=now
    previous.position=position
  }

  function live(s,turn) {
    if (station!==s || s.paused || s.turn!==turn || !turn.authorized()) return false
    if (!turn.track) return !s.sample && fresh(turn.contact,20000)
    return s.sample===turn.track && s.sample.advanced>=2000 && fresh(s.sample.at,15000)
  }

  async function command(body,owner,authorized,busy) {
    const {radioId,action,playback}=body || {}
    if (action==='start') {
      claim(starts,radioId,120)
      const next={radioId,owner,started:Date.now(),initial:true}
      if (playback) observe(next,playback)
      retire(station)
      station=next
      return {}
    }
    const s=station
    if (!s || s.owner!==owner || s.radioId!==radioId) throw unavailable()
    if (action==='stop') { retire(s); station=null; return {} }
    if (action==='pause') {
      s.paused=true
      s.initial=false
      retire(s)
      if (s.sample) s.sample.advanced=0
      return {}
    }
    if (action==='resume') {
      if (s.paused && s.sample) s.sample.at=Date.now()
      s.paused=false
      return {}
    }
    if (s.paused) throw unavailable()
    if (action==='progress') { observe(s,playback); return {} }
    if (planning || busy) throw unavailable('busy')
    if (action!=='plan' || !ai || !authorized()) throw unavailable()
    if (typeof body.mood!=='string' || body.mood.length>500 ||
        [body.candidates,body.recent].some(ids=>ids!==undefined && (!Array.isArray(ids) || !ids.every(validId)))) throw unavailable()
    const choices=readChoices(body.choices,body.mood)
    if (playback) observe(s,playback)
    if (s.sample ? !playback || s.sample.used || s.sample.advanced<2000 || !fresh(s.sample.at,15000)
      : !s.initial || !fresh(s.started,20000)) throw unavailable()
    const {input,candidates,noVoice}=playlist(store,body,s.sample?.id,choices)
    if (store.get(body.turn)) throw unavailable()
    claim(turns,body.turn,60)
    s.initial=false
    if (s.sample) s.sample.used=true
    const turn={id:body.turn,track:s.sample,contact:Date.now(),authorized,choices,controller:new AbortController()}
    s.turn=turn
    planning=turn
    try {
      const result=await ai.plan(input,turn.controller.signal)
      if (!live(s,turn)) throw unavailable()
      if (result.pick) {
        const id=candidates.get(result.pick)?.id
        const song=store.get(id)
        if (!song || song.rating==='dislike') throw unavailable()
        return {pick:id}
      }
      if (conflicts(noVoice ? {...choices,voice:'instrumental'} : choices,result.prompt)) throw unavailable()
      const mood=body.mood.trim()
      const expanded=[mood,result.prompt].filter(Boolean).join('\n')
      turn.prompt=lyricBlock(mood) || expanded.length>500 ? mood : expanded
      readChoices(choices,turn.prompt)
      return {prompt:turn.prompt}
    } catch (error) {
      if (!live(s,turn)) throw unavailable('radio_cancelled')
      throw error
    } finally { if (planning===turn) planning=null }
  }

  return {
    command,
    get planning(){ return Boolean(planning) },
    owns(id){ return turns.has(id) },
    lock(owner){
      if (station?.owner===owner) {
        retire(station)
        station=null
      }
    },
    poll(owner,id){
      const turn=station?.turn
      if (station?.owner===owner && turn?.id===id && turn.claimed && live(station,turn)) turn.contact=Date.now()
    },
    redeem(owner,body,prompt,choices) {
      const s=station, turn=s?.turn
      if (!turn || s.owner!==owner || body.radioId!==s.radioId || turn.id!==body.requestId ||
          !turn.prompt || turn.claimed || turn.prompt!==prompt || body.preview!==undefined ||
          JSON.stringify(turn.choices)!==JSON.stringify(choices) || !live(s,turn)) throw unavailable()
      turn.claimed=true
      turn.contact=Date.now()
      return () => live(s,turn)
    }
  }
}
