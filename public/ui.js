// Only fixed icon paths belong in this table. Song text always uses textContent.
const paths = {
  camera:'M3 6h4l2-3h6l2 3h4v14H3zM16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
  mic:'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6',
  gear:'M9 3l.5-1h5l.5 2 2 1 2-.5 2.5 4-1.5 2v3l1.5 2-2.5 4-2-.5-2 1-.5 2h-5L9 20l-2-1-2 .5-2.5-4 1.5-2v-3l-1.5-2 2.5-4 2 .5 2-1zM16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
  moon:'M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z',
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  exit:'M14 7V3H2v17h12v-3M2 3l6 3v16l-6-2M11 12h11m-4-4 4 4-4 4',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 15v2',
  globe:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  play:'M6 4l13 8-13 8z', pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  skip:'M5 5l11 7-11 7zM19 5v14',
  spark:'M10 4q1 9 8 9-7 1-8 9-1-8-8-9 7 0 8-9',
  more:'M12 5v.1M12 12v.1M12 19v.1',
  search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6',
  filters:'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
  refresh:'M20 10a8 8 0 1 0-.5 6M20 4v6h-6',
  close:'M6 6l12 12M6 18 18 6',
  listen:'M3 15v-3a9 9 0 0 1 18 0v3M3 14h4v7H5q-2 0-2-2zM21 14h-4v7h2q2 0 2-2z',
  library:'M4 4v16M9 4v16M14 5l5 15',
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
  const panes = [$('listen'),$('library')]
  let previous = panes[0]
  const positions = new Map()
  function switchTo(next) {
    if (previous===next) return
    positions.set(previous,previous.scrollTop)
    previous.hidden = true

    previous = next
    next.hidden = false

    next.scrollTop = positions.get(next) || 0
    const focus = next.lastFocus
    if (focus?.isConnected && focus.getClientRects().length) focus.focus({preventScroll:true})
    else next.focus({preventScroll:true})
  }
  for (const pane of panes) {
    pane.addEventListener('focusin',event => { if (event.target!==pane) pane.lastFocus=event.target })
    $(pane.id+'Tab').onclick = () => switchTo(pane)
  }
  $('return').onclick = () => {
    switchTo(panes[0])
    panes[0].scrollTop=0
    $('play').focus({preventScroll:true})
  }

  const settings=$('settings')
  $('gear').onclick=()=>{
    $('libraryTab').hidden=!$('library').hidden
    history.pushState({settings:true},'')
    settings.showModal()
  }
  function closeSettings(back=false) {
    if (!settings.open) return
    settings.close()
    if (!back && history.state?.settings) history.back()
  }
  settings.oncancel=e=>{e.preventDefault();closeSettings()}
  settings.onclick=e=>{if(e.target===settings) closeSettings()}
  $('settingsClose').onclick=()=>closeSettings()
  $('libraryTab').onclick=()=>{closeSettings();switchTo(panes[1])}
  const signOut=$('signOut')
  function confirmExit() {
    if (signOut.open) return
    if (settings.open) {
      settings.close()
      history.replaceState({signOut:true},'')
    } else history.pushState({signOut:true},'')
    signOut.showModal()
  }
  function cancelExit(back=false) {
    if (!signOut.open) return
    signOut.close()
    if (!back && history.state?.signOut) history.back()
  }
  signOut.oncancel=event=>{ event.preventDefault(); cancelExit() }
  signOut.onclick=event=>{ if (event.target===signOut) cancelExit() }
  $('cancelSignOut').onclick=()=>cancelExit()

  const sheet = $('sheet')
  let opener
  function open(song,building=false) {
    opener = document.activeElement
    $('buildBody').hidden = $('buildActions').hidden = !building
    $('filterBody').hidden = building || Boolean(song)
    sheet.setAttribute('aria-labelledby',building ? 'buildHeading' : song ? 'sheetHeading' : 'filterHeading')
    history.pushState({sheet:true},'')
    sheet.showModal()
    $('sheetBody').scrollTop=0
  }
  function close(back=false) {
    if (!sheet.open) return
    if (!$('buildBody').hidden) sheet.dispatchEvent(new Event('dismissbuild'))
    sheet.close()
    $('buildActions').hidden = $('buildBody').hidden = true
    $('songBody').replaceChildren()
    delete $('songBody').dataset.song
    if (!back && history.state?.sheet) history.back()
    if (opener?.getClientRects().length) opener.focus({preventScroll:true})
    else (document.querySelector('ul li:not([hidden]) .more') || document.querySelector('#resetFilters:not([hidden])') || $('search')).focus()
    opener = null
  }
  window.addEventListener('popstate',()=>{ closeSettings(true); cancelExit(true); close(true) })
  sheet.oncancel = event => { event.preventDefault(); close() }
  sheet.onclick = event => { if (event.target===sheet) close() }
  $('done').onclick = $('close').onclick = () => close()
  $('filters').onclick = () => open()
  let start
  sheet.ontouchstart = event => {
    start = !$('sheetBody').scrollTop || $('grip').contains(event.target) ? event.touches[0].clientY : null
  }
  sheet.ontouchend = event => {
    if (start!==null && event.changedTouches[0].clientY-start>64) close()
  }
  return {open,close,confirmExit,reset(){
    closeSettings()
    cancelExit()
    close()
    positions.clear()
    for (const pane of panes) {
      pane.lastFocus=null
      pane.scrollTop=0
    }
    switchTo(panes[0])
  }}
}

// Local, opt-in output troubleshooting. The media clock cannot tell us whether
// a phone speaker is audible. Record transitions only, never titles or URLs.
export function playbackLog(audio) {
  const button=document.getElementById('traceToggle')
  const output=document.getElementById('traceOutput')
  const panel=document.getElementById('tracePanel')
  let controller
  const entries=[]
  function record(event) {
    const state=audio.error ? 'error '+audio.error.code : audio.ended ? 'ended' : audio.paused ? 'paused' : 'running'
    const visibility=document.hidden ? 'hidden' : 'visible'
    const time=new Date().toTimeString().slice(0,8)
    entries.push(time+' '+event.type+' '+visibility+' '+state+' '+audio.currentTime.toFixed(1)+'s ready='+audio.readyState+
      (audio.muted ? ' muted' : ''))
    if (entries.length>80) entries.shift()
    output.textContent=entries.join('\n')
    output.scrollTop=output.scrollHeight
  }
  function reset() {
    controller?.abort()
    controller=null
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
      [audio,'play playing pause waiting stalled volumechange error ended emptied seeking seeked'],
      [document,'visibilitychange freeze resume'],[window,'focus blur pageshow']]) {
      for (const type of events.split(' ')) target.addEventListener(type,record,{signal})
    }
    for (const id of ['play','toggle']) {
      document.getElementById(id).addEventListener('click',event=>{
        if (event.isTrusted) record({type:audio.paused?'tap-play':'tap-pause'})
      },{capture:true,signal})
    }
    panel.addEventListener('toggle',()=>{if(panel.open) record({type:'check'})},{signal})
    record({type:'start'})
  }
  return ()=>{reset();panel.open=false}
}
