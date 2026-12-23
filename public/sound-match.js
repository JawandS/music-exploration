import {icon} from './ui.js'
import {period} from './taste.js'

export function soundMatch(player,request,refresh,create) {
  const panel=document.getElementById('matchPanel')
  const stage=document.getElementById('contest')
  const status=document.getElementById('matchStatus')
  const error=document.getElementById('matchError')
  let round,timer,version=0,key,busy=false,selected
  const clips=[]

  function add(parent,tag,text,style='') {
    const node=document.createElement(tag)
    node.className=style
    node.textContent=text
    parent.append(node)
    return node
  }
  function button(parent,text,fn,style='') {
    const node=add(parent,'button',text,style)
    node.onclick=fn
    return node
  }
  function stop() {
    for (const clip of clips) clip.pause()
  }
  function clear() {
    stop()
    for (const clip of clips.splice(0)) {
      clip.removeAttribute('src')
      clip.load()
    }
    selected=null
  }
  function reset() {
    clearTimeout(timer)
    version++
    panel.removeAttribute('aria-busy')
    busy=false
    key=round=null
    clear()
    stage.replaceChildren()
    status.replaceChildren()
    error.textContent=''
  }
  player.addEventListener('play',stop)
  window.addEventListener('pagehide',stop)
  document.addEventListener('visibilitychange',()=>{if (document.hidden) stop()})

  function compare(indices) {
    const played=new Set()
    const pair=add(stage,'div','','pair')
    const choices=[]
    function allow() {
      for (const vote of choices) vote.disabled=played.size<2 || busy
    }
    for (const [side,index] of indices.entries()) {
      const letter=side?'B':'A'
      const clip=new Audio('/match/'+round.id+'/'+index)
      clips.push(clip)
      clip.preload='auto'
      const control=button(pair,'',async()=>{
        if (!clip.paused) return clip.pause()
        player.pause()
        stop()
        selected=clip
        error.textContent=''
        if (clip.error) clip.load()
        if (clip.ended) clip.currentTime=0
        try {await clip.play()}
        catch (e) {
          if (selected===clip && e.name!=='AbortError') error.textContent='Could not play '+letter+'. Tap to retry.'
        }
      },'listenClip')
      const disc=add(control,'span','','disc')
      const label=add(control,'span','')
      const progress=add(control,'progress','')
      progress.max=15
      progress.value=0
      progress.setAttribute('aria-hidden','true')
      function sync() {
        const playing=!clip.paused && !clip.ended
        icon(disc,playing?'pause':'play')
        label.textContent=(playing?'Pause ':clip.ended?'Replay ':'Play ')+letter
        control.setAttribute('aria-pressed',String(playing))
      }
      clip.onplaying=()=>{
        if (selected!==clip || panel.hidden || !player.paused) return clip.pause()
        played.add(side)
        sync()
        allow()
      }
      clip.onpause=clip.onended=sync
      clip.ontimeupdate=()=>{progress.value=clip.currentTime}
      sync()
    }
    for (const [side,letter] of ['A','B'].entries()) {
      choices.push(button(pair,'More like '+letter,()=>send('pick',side),'primary'))
    }
    const row=add(stage,'div','','row')
    choices.push(button(row,'Neither',()=>send('pick',null)))
    if (round.picks.length) undo(row)
    allow()
  }

  function undo(parent) {
    button(parent,'Undo',()=>send('undo'),'lightAction')
  }
  function offer(parent) {
    if (round) {
      const more=add(parent,'details','')
      add(more,'summary','New set')
      parent=more
    }
    add(parent,'p','4 private clips · 15 seconds each','terms')
    add(parent,'p','About 825 ElevenLabs credits'+(round?' · Replaces this set':''),'terms')
    button(parent,round?'Replace with 4 clips':'Create 4 clips',()=>send('start'),round?'endRound':'primary')
  }
  function render() {
    const picks=round?.picks || []
    const count=round?.clips.filter(Boolean).length || 0
    const working=round?.status==='working'
    const pair=picks.length===0?[0,1]:picks.length===1?[2,3]:[picks[0],2+picks[1]]
    const available=pair.every(index=>round?.clips[index])
    const next=round ? [round.id,JSON.stringify(picks),available,available || working].join(':') : 'intro'
    // Progress updates for later clips must never interrupt the first pair.
    if (key!==next) {
      const moveFocus=stage.contains(document.activeElement)
      clear()
      key=next
      stage.replaceChildren()
      if (moveFocus) panel.focus({preventScroll:true})
      if (!round) {
        const duet=add(stage,'div','','duet')
        for (const shape of ['listen','pulse']) icon(add(duet,'span','','disc'),shape)
        add(stage,'h2','Find your sound')
        add(stage,'p','Compare two pairs. Pick the sound you’d like to hear more of, then compare your favorites.')
        offer(stage)
      } else if (round.summary) {
        add(stage,'h2','Your picks')
        add(stage,'p',round.summary)
        if (round.favorite) button(stage,'Use in Create song',()=>create(round.favorite),'primary')
        undo(stage)
        offer(stage)
      } else {
        add(stage,'p',['Pair 1 of 2','Pair 2 of 2','Final'][picks.length],'eyebrow')
        if (available) {
          add(stage,'h2','Which sound fits you?')
          add(stage,'p','Play both clips to choose.')
          compare(pair)
        } else {
          add(stage,'h2',working?'Making your next pair…':'Pair incomplete')
          if (picks.length) undo(stage)
        }
      }
    }
    const info=[next,count,round?.status,round?.finishing,round?.error].join('|')
    if (status.dataset.info===info && status.childElementCount) {
      if (working || round?.finishing) timer=setTimeout(()=>send(),1300)
      return
    }
    status.dataset.info=info
    status.replaceChildren()
    if (working || round?.finishing) {
      add(status,'p',count+' of 4 ready · '+(working?'Creating clips…':'Finishing current clip…'))
      if (working) button(status,'Stop after this clip',()=>send('stop'),'lightAction')
      timer=setTimeout(()=>send(),1300)
    } else if (round && count<4) {
      add(status,'p',round.error || 'Stopped · '+count+' of 4 ready')
      if (round.blocked) offer(status)
      else button(status,'Finish set · about '+Math.round(825*(4-count)/4)+' credits',()=>send('resume'),'endRound')
    } else if (round?.clips.every(c=>c.cost!==null)) {
      add(status,'p',round.clips.reduce((n,c)=>n+c.cost,0)+' credits used','terms')
    }
  }

  async function send(action,pick) {
    if (panel.hidden || (busy && action)) return
    clearTimeout(timer)
    const token=++version
    if (action) {
      busy=true
      error.textContent=''
      if (action!=='stop' && action!=='resume') stop()
      panel.setAttribute('aria-busy','true')
    }
    const body=action==='start' ? {action,id:crypto.randomUUID(),previous:round?.id??null}
      : action ? {action,id:round.id,revision:round.revision,pick,slot:period()} : undefined
    try {
      const data=await request('/match',body,AbortSignal.timeout(8000))
      if (!data || token!==version) return
      error.textContent=''
      const finished=round?.status==='working' && data.round.status!=='working'
      round=data.round
      busy=false
      render()
      if (finished || action==='pick' || action==='undo') refresh()
    } catch (e) {
      if (token!==version) return
      error.textContent=e.status===409 ? 'Check the set or wait for the current song to finish.' : 'Could not confirm the set.'
      status.replaceChildren()
      delete status.dataset.info
      button(status,'Check set',()=>send(),'endRound')
      if (action) {
        clear()
        key=null
        stage.replaceChildren()
      }
    } finally {
      if (token===version) {
        busy=false
        panel.removeAttribute('aria-busy')
      }
    }
  }
  new MutationObserver(()=>{
    reset()
    if (!panel.hidden) {
      status.textContent='Checking set…'
      send()
    }
  }).observe(panel,{attributes:true,attributeFilter:['hidden']})
  return {reset}
}
