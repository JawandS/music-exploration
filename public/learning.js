import {period,listened,voiceType} from './taste.js'
import {icon} from './ui.js'

export function learning(audio,request) {
  const $=id=>document.getElementById(id)
  const distinct=new Set(), heard=new Set()
  let current, state, sequence=Promise.resolve(), generation=0
  const question=$('question')
  const settings=$('tastePanel')
  function sync(next) {
    if (!next || next.revision<(state?.revision || 0)) return
    if (state && next.epoch!==state.epoch) {
      distinct.clear()
      heard.clear()
      current=null
      question.replaceChildren()
    }
    state=next
    $('learn').checked=!state.paused
    $('questions').checked=state.questions
    $('questions').disabled=state.paused
    for (const el of settings.querySelectorAll('input,#forget')) if (el.id!=='questions') el.disabled=false
  }
  function save(fields,explicit=false) {
    if (!state || (!explicit && state.paused)) return
    const ticket=generation
    const payload={...fields,event:crypto.randomUUID(),epoch:state.epoch,slot:period()}
    const write=async()=>{
      if (ticket!==generation) return
      try {
        const next=await request('/taste',payload,AbortSignal.timeout(5000))
        if (!next || ticket!==generation) return
        sync(next)
        return next
      } catch {
        if (ticket===generation && explicit) {
          sync(state)
          if (!settings.hidden) $('tasteStatus').textContent='Could not save. Try again.'
        }
      }
    }
    // Never make the audio path wait for persistence.
    return sequence=sequence.then(write,write)
  }
  async function setting(action,value) {
    $('tasteStatus').textContent=''
    for (const el of settings.querySelectorAll('input,button')) el.disabled=true
    const result=await save({action,value},true)
    for (const el of settings.querySelectorAll('button')) el.disabled=false
    if (result && !settings.hidden) $('tasteStatus').textContent=action==='reset'?'Listening preferences cleared.':'Saved.'
  }
  $('learn').onchange=()=>setting('paused',!$('learn').checked)
  $('questions').onchange=()=>setting('questions',$('questions').checked)
  $('forget').onclick=()=>{ $('confirmForget').hidden=false; $('keep').focus() }
  $('keep').onclick=()=>{ $('confirmForget').hidden=true; $('forget').focus() }
  $('clearTaste').onclick=async()=>{
    await setting('reset')
    $('keep').onclick()
  }

  function ask(item) {
    const {trait,song}=item
    const bass=trait==='bass'
    const weights=['light','balanced','heavy']
    const index=weights.indexOf(song.choices?.bass)
    const options=bass ? [['Less',weights[Math.max(0,index-1)]],['Right',weights[index]],['More',weights[Math.min(2,index+1)]]]
      : [['Like',voiceType(song)],['Dislike','instrumental']]
    function button(label,handler) {
      const node=document.createElement('button')
      node.textContent=label
      node.onclick=handler
      question.append(node)
      return node
    }
    function message(text) {
      const title=document.createElement('span')
      title.textContent=text
      question.replaceChildren(title)
    }
    message(bass?'Bass next time?':'Vocals next time?')
    async function answer(value) {
      if (current!==item || !state || state.paused) return
      message('Saving…')
      const result=await save({action:'answer',trait,value},true)
      if (current!==item) return
      if (!result || (result.answers[trait] ?? null)!==value) {
        message('Not saved.')
        button('Retry',()=>answer(value))
      } else if (!value) message('Undone')
      else {
        message('Saved for future songs')
        button('Undo',()=>answer(null))
      }
    }
    for (const [label,value] of options) button(label,()=>answer(value))
    const dismiss=button('',()=>question.replaceChildren())
    icon(dismiss,'close')
    dismiss.setAttribute('aria-label','Dismiss question')
  }

  function select(song,source) {
    current=null
    question.replaceChildren()
    question.hidden=true
    if (!state || !song || state.paused) return
    const voice=voiceType(song)
    const trait=song.choices?.bass && !state.answers.bass ? 'bass' :
      voice && voice!=='instrumental' && !state.answers.voice ? 'voice' : null
    const eligible=state.questions && trait && distinct.size>=2 && !distinct.has(song.id)
    question.hidden=!eligible
    current={song,source,trait,eligible}
  }
  function tick() {
    const item=current
    if (!item || audio.error || audio.seeking || audio.paused || audio.readyState<2 || item.song.streaming) return
    const {song,source}=item
    const id=song.id
    const seconds=listened(audio.played)
    if (seconds<.25) return
    if (!item.started) {
      item.started=true
      save({action:'start',id})
      if (['previous','library','queue'].includes(source) && (heard.has(id) || state.songs[id]?.heard)) {
        save({action:'replay',id})
      }
    }
    if (seconds<Math.min(25,song.seconds*.65) || document.hidden || $('listen').hidden || document.querySelector('dialog[open]')) return
    // Passive playback alone never raises a score. A later explicit
    // selection can still be a replay of something heard in Auto queue.
    heard.add(id)
    if (!item.sustained && ['previous','library','queue','sleeve'].includes(source)) {
      item.sustained=true
      save({action:'sustained',id})
    }
    if (!item.counted && seconds>=12) {
      item.counted=true
      distinct.add(id)
      if (item.eligible) {
        distinct.clear()
        ask(item)
      }
    }
  }
  audio.addEventListener('timeupdate',tick)
  return {
    select,sync,
    get state(){return state},
    skip() {
      if (!current?.started || audio.error || audio.seeking || audio.paused) return
      const fraction=listened(audio.played)/current.song.seconds
      save({id:current.song.id,action:fraction<.25?'early':fraction<.8?'skip':'late'})
      current.started=false
    },
    remove(id){save({action:'remove',id})},
    like(song){if (song.discovery) save({action:'discoveryLike',id:song.id})},
    reset() {
      generation++
      state=current=null
      distinct.clear()
      heard.clear()
      question.replaceChildren()
      question.hidden=$('confirmForget').hidden=true
      $('tasteStatus').textContent=''
      $('learn').disabled=$('questions').disabled=$('forget').disabled=true
    }
  }
}
