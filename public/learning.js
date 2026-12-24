import {traits} from './profile.js'
import {period,listened,questionDue,questionTrait} from './taste.js'
import {icon} from './ui.js'

const prompts={
  feel:['intensity','Lighter','Just right','Heavier'],
  pace:['pace','Slow','Moderate','Fast'],
  bass:['bass','Light','Balanced','Strong'],
  groove:['groove','Bouncy','Driving','Loose'],
  voice:['vocals','Singing','Rap','Vocal chops'],
  variety:['change','Steady','Some shifts','Surprises']
}

export function preferenceQuestion(trait,slot) {
  const [subject,...labels]=prompts[trait]
  const when=slot==='night'?'at night':'in the '+slot
  return {text:trait==='feel'?'How’s the intensity?':trait==='variety'?'How much change do you like?':'What '+subject+' do you prefer '+when+'?',
    options:labels.map((label,i)=>[label,trait==='feel'?['lighter','same','heavier'][i]:traits[trait][i]]),saved:'Saved for '+slot+'s'}
}

export function learning(audio,request,refresh) {
  const $=id=>document.getElementById(id)
  const heard=new Set(),asked=new Set()
  let current, state, sequence=Promise.resolve(), generation=0
  const question=$('question')
  const settings=$('tastePanel')
  function profile() {
    const root=$('profile')
    if (root.querySelector('details[open]') && !state.paused && !settings.hidden) return
    root.replaceChildren()
    const add=(parent,type,text)=>{
      const node=document.createElement(type)
      node.textContent=text
      parent.append(node)
      return node
    }
    const label=s=>s[0].toUpperCase()+s.slice(1)
    const slot=period()
    const entries=state.profile?.entries?.filter(e=>!(e.expires<=Date.now())) || []
    const now=entries.filter(e=>e.temporary || e.slot===slot)
    const general=entries.filter(e=>!now.includes(e)).concat(state.clues || [])
    const edit=(parent,entry)=>{
      const {trait,value,genre,temporary}=entry
      const title=label(trait)+' · '+(entry.avoid?'Avoid ':'')+label(value)
      const line=add(parent,'details','')
      const summary=add(line,'summary',title)
      const scope=[genre,temporary?'One hour':entry.slot].filter(Boolean)
      if (scope.length) add(summary,'small',scope.join(' · '))
      line.ontoggle=()=>{if(line.open) for(const other of root.querySelectorAll('details[open]')) if(other!==line) other.open=false}
      add(line,'p',({answer:'Your answer while listening',chat:'Your stated preference',settings:'Your choice here',rating:'Based on ratings and requested styles',history:'Based on replays and skips',match:'From Sound match'})[entry.source]+(entry.tentative?' · Still exploring':''))
      if (state.paused) return
      const select=add(line,'select','')
      select.setAttribute('aria-label','Change '+trait)
      for (const option of traits[trait]) add(select,'option',label(option)).value=option
      select.value=value
      const actions=add(line,'div','')
      actions.className='row'
      const base={trait,value,...(genre && {genre}),...(entry.slot && {slot:entry.slot}),...(temporary && {temporary})}
      add(actions,'button','Use').onclick=()=>correct({...base,value:select.value})
      add(actions,'button','Avoid').onclick=()=>correct({...base,value:select.value,avoid:true})
      add(actions,'button','Forget').onclick=()=>correct({...base,forget:true})
    }
    async function correct(entry) {
      for(const el of root.querySelectorAll('button')) el.disabled=true
      root.querySelector('details[open]')?.removeAttribute('open')
      const updated=await save({action:'correct',entries:[entry],revision:state.revision},true)
      if(!state) return
      profile()
      $('tasteStatus').textContent=updated?'Saved.':'Could not save. Refresh and try again.'
    }
    add(root,'h3','Right now')
    if (!now.length) add(root,'p',state.paused?'Learning is paused.':'Choose a feel for the next hour.')
    for(const entry of now) edit(root,entry)
    if(!state.paused){
      const bar=add(root,'div','')
      bar.className='row'
      bar.setAttribute('aria-label','Feel for one hour')
      if(now.length) add(root,'small','For one hour').after(bar)
      for(const value of traits.feel) add(bar,'button',label(value)).onclick=()=>correct({trait:'feel',temporary:true,value})
    }
    add(root,'h3','Usually')
    if (!general.length) add(root,'p','No lasting preferences yet.')
    for(const entry of general) edit(root,entry)
  }

  new MutationObserver(()=>{
    if (!settings.hidden && state) profile()
  }).observe(settings,{attributes:true,attributeFilter:['hidden']})

  function sync(next) {
    if (!next || next.revision<(state?.revision || 0)) return
    if (state && next.epoch!==state.epoch) {
      heard.clear()
      asked.clear()
      if (current) current={song:current.song,source:'resumed',started:true}
      question.replaceChildren()
    }
    if (!state && next.cadence?.slot) asked.add(next.cadence.last+next.cadence.slot)
    state=next.clues || !state || next.epoch!==state.epoch ? next : {...next,clues:state.clues}
    if (!settings.hidden) profile()
    if (current && !current.counted) reserve()
    tick()
    $('learn').checked=!state.paused
    $('questions').checked=state.questions
    $('questions').disabled=state.paused
    for (const el of settings.querySelectorAll('input,#forget')) if (el.id!=='questions') el.disabled=false
  }
  function save(fields,explicit=false) {
    if (!state || (!explicit && state.paused)) return
    const ticket=generation
    const payload={event:crypto.randomUUID(),epoch:state.epoch,slot:period(),...fields}
    const write=async()=>{
      if (ticket!==generation) return
      try {
        const next=await request('/taste',payload,AbortSignal.timeout(5000))
        if (!next || ticket!==generation) return
        sync(next)
        if (['correct','answer','reset'].includes(fields.action)) refresh()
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

    let pending,undoEvent
    const {slot}=item.exposure
    const {text,options,saved}=preferenceQuestion(trait,slot)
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
    message(text)
    async function answer(value,undo=false) {
      if (current!==item || !state || state.paused) return
      // Reuse the original slot and ID even after midnight or a lost reply.
      pending ??= {event:crypto.randomUUID(),slot,revision:state.revision}
      if (undo) undoEvent ??= crypto.randomUUID()
      message('Saving…')
      const {event}=item.exposure
      if (trait==='feel') {
        if (!await item.receipt && current===item) item.receipt=save(item.exposure)
        const received=await item.receipt
        if (current!==item) return
        if (!received) {
          message('Not saved.')
          button('Retry',()=>answer(value,undo))
          return
        }
        if (state.cadence?.event!==event) return message('Question expired.')
      }
      const result=await save({action:'answer',trait,...(trait==='feel' && {id:song.id,relative:event}),
        ...(undo ? {undo:pending.event,slot:pending.slot,event:undoEvent} : {...pending,value})},true)
      if (current!==item) return
      if (!result || !undo && result.undo?.[trait]?.event!==pending.event) {
        message('Not saved.')
        button('Retry',()=>answer(value,undo))
      } else if (undo) message('Undone')
      else {
        message(saved)
        button('Undo',()=>answer(null,true))
      }
    }
    for (const [label,value] of options) button(label,()=>answer(value))
    const dismiss=button('',()=>{
      question.replaceChildren()
      save({action:'dismiss',id:song.id})
    })
    icon(dismiss,'close')
    dismiss.setAttribute('aria-label','Dismiss question')
  }

  function reserve() {
    question.hidden=!current || Boolean(state && (state.paused || !state.questions || !questionDue(state.cadence,current.song.id,current.queued)))
  }
  function select(song,source) {
    const queued=source==='queue' || source==='auto'
    current=song ? {song,source,queued} : null
    question.replaceChildren()
    reserve()
  }
  function tick() {
    const item=current
    if (!state || state.paused || !item || audio.error || audio.seeking || audio.paused || audio.readyState<2) return
    const {song,source,queued}=item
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
    const visible=!document.hidden && !$('listen').hidden && !document.querySelector('dialog[open]')
    if (state.questions && !item.counted && seconds>=12) {
      if (asked.has(id+period()) || !questionDue(state.cadence,id,queued)) {
        item.counted=true
        if (state.cadence.cooldown || state.cadence.last!==id && !state.cadence.between.includes(id)) save({action:'between',id})
      } else if (visible) {
        item.counted=true
        asked.add(id+period())
        item.trait=questionTrait(song,state)
        item.exposure={action:'question',trait:item.trait,id,slot:period(),queued,event:crypto.randomUUID()}
        item.receipt=save(item.exposure)
        ask(item)
      }
    }
    if (seconds<Math.min(25,song.seconds*.65) || !visible) return
    // Passive playback alone never raises a score. A later explicit
    // selection can still be a replay of something heard in Auto queue.
    heard.add(id)
    if (!item.sustained && ['previous','library','queue','sleeve'].includes(source)) {
      item.sustained=true
      save({action:'sustained',id})
    }
  }
  document.addEventListener('visibilitychange',tick)
  const observer=new MutationObserver(tick)
  observer.observe($('listen'),{attributes:true,attributeFilter:['hidden']})
  for (const dialog of document.querySelectorAll('dialog')) dialog.addEventListener('close',tick)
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
      $('profile').replaceChildren()
      heard.clear()
      asked.clear()
      question.replaceChildren()
      question.hidden=$('confirmForget').hidden=true
      $('tasteStatus').textContent=''
      $('learn').disabled=$('questions').disabled=$('forget').disabled=true
    }
  }
}
