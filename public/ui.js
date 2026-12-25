// Only fixed icon paths belong in this table. Song text always uses textContent.
const paths = {
  plus:'M12 4v16M4 12h16',back:'M20 12H4l7-7m-7 7 7 7',right:'M9 5l7 7-7 7',
  arrow:'M4 12h16l-7-7m7 7-7 7',system:'M3 4h18v13H3zM12 17v3m-4 0h8',
  coins:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 8a5 5 0 1 0 0 8',
  pulse:'M2 12h5l3-9 4 18 3-9h5',download:'M12 3v12m-5-5 5 5 5-5M3 16v5h18v-5',
  camera:'M3 6h4l2-3h6l2 3h4v14H3zM16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6',
  gear:'M9 3l.5-1h5l.5 2 2 1 2-.5 2.5 4-1.5 2v3l1.5 2-2.5 4-2-.5-2 1-.5 2h-5L9 20l-2-1-2 .5-2.5-4 1.5-2v-3l-1.5-2 2.5-4 2 .5 2-1zM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
  moon:'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  exit:'M14 7V3H2v17h12v-3M2 3l6 3v16l-6-2M11 12h11m-4-4 4 4-4 4',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 15v2',
  globe:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  play:'M6 4l13 8-13 8z', pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  repeatOne:'M3 11V9a4 4 0 0 1 4-4h13l-3-3m3 3-3 3M21 13v2a4 4 0 0 1-4 4H4l3 3m-3-3 3-3M10.5 10.5 12.5 9v6',
  skip:'M5 5l11 7-11 7zM19 5v14',
  spark:'M10 4q1 9 8 9-7 1-8 9-1-8-8-9 7 0 8-9',
  more:'M12 5v.1M12 12v.1M12 19v.1',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6',
  filters:'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
  reset:'M4 10a8 8 0 1 1 .5 6M4 4v6h6',
  refresh:'M20 10a8 8 0 1 0-.5 6M20 4v6h-6',
  close:'M6 6l12 12M6 18 18 6',
  listen:'M3 15v-3a9 9 0 0 1 18 0v3M3 14h4v7H5q-2 0-2-2zM21 14h-4v7h2q2 0 2-2z',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 7.8v.2',
  lyrics:'M3 5h12M3 10h9M3 15h5M17 16V6l4 2M17 16a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  queue:'M3 5h14M3 11h9M3 17h5M17 12v10m-5-5h10',
  check:'M4 12l5 5L20 6', grip:'M6 9h12M6 15h12',
  copy:'M8 8h12v13H8zM5 16H4V3h12v2',
  thumb:'M3 10h4v11H3zM7 11l4-5 1-4q4 0 3 4l-1 4h6q2 0 1.5 2L19 20q-.4 1-2 1H7'
}
export function icon(node,name) {
  if (node.firstElementChild?.dataset.shape===name) return
  node.innerHTML = '<svg data-shape="'+name+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[name]+'"/></svg>'
}
export const shortTitle = song => song.title.replace(/ · [0-9A-F]{4}$/,'')
export function setupViews() {
  const $ = id => document.getElementById(id)
  for (const node of document.querySelectorAll('[data-icon]')) icon(node,node.dataset.icon)
  $('suggest').querySelector('svg').insertAdjacentHTML('beforeend','<path d="M19 2v6m-3-3h6"/>')
  // A reload always starts on Radio, even if the old document was in Settings.
  history.replaceState({page:'listen'},'')
  const panes=['listen','settings','tracePanel','tastePanel','matchPanel'].map($)
  const sheet=$('sheet'), signOut=$('signOut')
  let pickerReturn
  let current=$('listen'), opener
  const depth=()=>current===$('listen') ? 0 : current===$('settings') ? 1 : 2
  function show(next) {
    if (current===next) return
    if (current===$('tastePanel')) {
      $('profile').replaceChildren()
      $('confirmForget').hidden=true
      $('tasteStatus').textContent=''
    }
    current.position=current.scrollTop
    current.hidden=true
    current=next
    current.hidden=false
    const home=current===$('listen')
    document.querySelector('header').hidden=!home
    $('pageHeading').hidden=home
    $('pageHeading').querySelector('h1').textContent=current.getAttribute('aria-label')
    current.scrollTop=current.position || 0
    const focus=current.lastFocus
    if (focus?.getClientRects().length) focus.focus({preventScroll:true})
    else current.focus({preventScroll:true})
  }
  for (const pane of panes) pane.addEventListener('focusin',event=>{
    if (event.target!==pane) pane.lastFocus=event.target
  })
  function visit(page) {
    history.pushState({page},'')
    show($(page))
  }
  $('gear').onclick=()=>visit('settings')
  $('matchTab').onclick=()=>visit('matchPanel')
  $('tasteTab').onclick=()=>visit('tastePanel')
  $('diagnostics').onclick=()=>visit('tracePanel')
  $('back').onclick=()=>history.back()
  $('return').onclick=()=>returnToPlayer()
  function returnToPlayer(fromSheet=false) {
    history.go(-depth()-Number(fromSheet))
    $('listen').position=0
    $('listen').lastFocus=$('play')
  }

  function showSheet(kind) {
    $('picker').hidden=kind!=='picker'
    $('buildBody').hidden=$('buildActions').hidden=kind!=='create'
    $('filterBody').hidden=kind!=='filters'
    $('themeBody').hidden=kind!=='theme'
    $('statsBody').hidden=kind!=='stats'
    $('sheetTitle').textContent={picker:'Add to queue',create:'Create song',theme:'Theme',stats:'Public stats',filters:'Filters',song:'Song',info:'Song info'}[kind]
    $('close').setAttribute('aria-label',pickerReturn?'Back to songs':'Close')
    icon($('close'),pickerReturn?'back':'close')
    $('sheetBody').scrollTop=0
  }
  function open(kind,trigger) {
    if (signOut.open) return
    if (sheet.open) {
      if ($('picker').hidden || !['song','filters'].includes(kind)) return
      pickerReturn={focus:trigger,scroll:$('sheetBody').scrollTop}
    } else opener=kind==='info' ? $('songInfo') : kind==='picker' ? $('addQueue') : kind==='stats' ? $('publicStats') : document.activeElement
    history.pushState({page:current.id,sheet:kind},'')
    showSheet(kind)
    if (!sheet.open) sheet.showModal()
    $('close').focus({preventScroll:true})
  }
  function clearDetails() {
    $('songBody').replaceChildren()
    delete $('songBody').dataset.song
    delete $('songBody').dataset.playing
  }
  function confirmExit() {
    if (signOut.open) return
    history.pushState({page:current.id,sheet:true},'')
    signOut.showModal()
  }
  function close(back=false,all=false) {
    if (!sheet.open && !signOut.open) return
    if (!back && history.state?.sheet) history.back()
    if (signOut.open) {
      signOut.close()
      $('access').focus({preventScroll:true})
      return
    }
    clearDetails()
    if (pickerReturn && !all) {
      const {focus,scroll}=pickerReturn
      pickerReturn=null
      showSheet('picker')
      $('sheetBody').scrollTop=scroll
      const target=focus?.getClientRects().length ? focus : $('pickSearch')
      target.focus({preventScroll:true})
      return
    }
    pickerReturn=null
    if (!$('buildBody').hidden) sheet.dispatchEvent(new Event('dismissbuild'))
    if (!$('statsBody').hidden) sheet.dispatchEvent(new Event('dismissstats'))
    sheet.close()
    $('picker').hidden=$('filterBody').hidden=$('themeBody').hidden=$('statsBody').hidden=true
    $('buildActions').hidden=$('buildBody').hidden=true
    if (opener?.getClientRects().length) opener.focus({preventScroll:true})
    else current.focus({preventScroll:true})
    opener=null
  }
  window.addEventListener('popstate',event=>{
    if (event.state?.sheet!=='picker' || pickerReturn) close(true,event.state?.sheet!=='picker')
    if (!$('station').hidden) show($(event.state?.page || 'listen'))
  })
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape' && depth() && !sheet.open && !signOut.open) history.back()
  })
  for (const dialog of [sheet,signOut]) {
    dialog.oncancel=event=>{event.preventDefault(); close()}
    dialog.onclick=event=>{ if (event.target===dialog) close() }
  }
  $('done').onclick=$('close').onclick=$('cancelSignOut').onclick=()=>close()
  $('filters').onclick=()=>open('filters',$('filters'))
  $('theme').onclick=()=>open('theme')
  let start
  $('grip').ontouchstart=event=>{ start=event.touches[0].clientY }
  $('grip').ontouchend=event=>{ if (event.changedTouches[0].clientY-start>64) close() }
  return {open,close,confirmExit,returnToPlayer,reset(){
    const count=depth()+Number(sheet.open || signOut.open)+Number(Boolean(pickerReturn))
    close(true,true)
    if (count) history.go(-count)
    show($('listen'))
    for (const pane of panes) {
      pane.lastFocus=null
      pane.position=pane.scrollTop=0
    }
  }}
}

// Local, opt-in output troubleshooting. The media clock cannot tell us whether
// a phone speaker is audible. Record transitions only, never titles or URLs.
export function playbackLog(audio,front) {
  const button=document.getElementById('traceToggle')
  const output=document.getElementById('traceOutput')
  let controller,origin
  const stages=new Set()
  const entries=[]
  function record(event) {
    if (!controller) return
    const state=audio.error ? 'error '+audio.error.code : audio.ended ? 'ended' : audio.paused ? 'paused' : 'running'
    const visibility=document.hidden ? 'hidden' : 'visible'
    const time=new Date().toTimeString().slice(0,8)
    const elapsed=origin===undefined ? '' : ' +'+Math.round(performance.now()-origin)+'ms'
    entries.push(time+elapsed+' '+event.type+' '+visibility+' '+state+' '+audio.currentTime.toFixed(1)+'s ready='+audio.readyState+
      ' vol='+audio.volume.toFixed(2)+(audio.muted ? ' muted' : '')+' next='+front())
    if (entries.length>80) entries.shift()
    output.textContent=entries.join('\n')
    output.scrollTop=output.scrollHeight
  }
  function reset() {
    controller?.abort()
    controller=null
    origin=undefined
    entries.length=0
    output.textContent=''
    button.textContent='Start log'
  }
  button.onclick=()=>{
    if (controller) return reset()
    controller=new AbortController()
    const signal=controller.signal
    button.textContent='Stop and clear'
    for (const [target,events] of [
      [audio,'play loadeddata canplay playing pause waiting stalled volumechange error ended emptied seeking seeked'],
      [document,'visibilitychange freeze resume'],[window,'focus blur pageshow']]) {
      for (const type of events.split(' ')) target.addEventListener(type,record,{signal})
    }
    for (const id of ['play','toggle']) {
      document.getElementById(id).addEventListener('click',event=>{
        if (event.isTrusted) record({type:audio.paused?'tap-play':'tap-pause'})
      },{capture:true,signal})
    }
    document.getElementById('diagnostics').addEventListener('click',()=>record({type:'check'}),{signal})
    record({type:'start'})
  }
  function note(type) { record({type}) }
  function start(source) {
    const session=controller
    note('play-'+source)
    const result=audio.play()
    if (session) {
      const outcome=state=>{ if (controller===session) note(source+'-'+state) }
      result.then(()=>outcome('accepted'),error=>outcome(error.name==='AbortError'?'aborted':'blocked'))
    }
    return result
  }
  function begin() {
    if (!controller) return
    origin=performance.now()
    stages.clear()
    note('generate')
  }
  function timing(header) {
    if (!controller || origin===undefined || !header) return
    for (const field of header.split(',')) {
      const match=/^(refine|setup|music|buffer);dur=(\d{1,6})$/.exec(field.trim())
      if (!match || stages.has(match[1])) continue
      stages.add(match[1])
      note(match[1]+'='+match[2]+'ms')
    }
  }
  return {note,start,reset,begin,timing,get measuring(){return Boolean(controller)}}
}


// Native looping keeps the same media element and listening session. A live
// stream only becomes eligible for a rewind after the saved file is verified.
export function repeatOne(audio,streaming=()=>false) {
  const button=document.querySelector('#repeatOne')
  let enabled=false
  function sync() {
    audio.loop=enabled && !streaming()
    button.setAttribute('aria-pressed',String(enabled))
  }
  function reset() {enabled=false;sync()}
  icon(button,'repeatOne')
  button.hidden=false
  button.onclick=()=>{enabled=!enabled;sync()}
  audio.addEventListener('error',reset)
  return {reset,sync,get enabled(){return enabled}}
}
