import {icon,shortTitle} from './ui.js'

// The existing media element is the only clock. Never reroute or restart it.
export function lyricsReader(audio,guestUrl) {
  const button=document.querySelector('#lyrics')
  icon(button,'lyrics')
  button.setAttribute('aria-haspopup','dialog')
  const sheet=document.createElement('dialog')
  sheet.id='reader'
  sheet.setAttribute('aria-labelledby','readerTitle')
  sheet.innerHTML='<div class="row"><h2 id="readerTitle"></h2><button aria-label="Close lyrics" autofocus></button></div><div id="lines" tabindex="0" dir="auto"></div>'
  const heading=sheet.querySelector('h2'),close=sheet.querySelector('button'),body=sheet.lastElementChild
  icon(close,'close')
  document.body.append(sheet)
  let song,words,spans=[],selected=-1,manualUntil=0,frame,controller
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  function dismiss(back=false) {
    if(!sheet.open) return
    controller?.abort()
    cancelAnimationFrame(frame)
    sheet.close()
    body.replaceChildren()
    heading.textContent=''
    spans=[]
    selected=-1
    words=null
    if(!back && history.state?.reader) history.back()
    button.focus({preventScroll:true})
  }
  function update(next) {
    const supported=guestUrl ? next?.supported : next?.lyrics?.length || next?.lyricDraft?.draft
    if(!supported || next?.id!==song?.id) dismiss()
    song=next
    button.disabled=!supported
    button.title=button.disabled?'Lyrics unavailable':'Lyrics'
    button.setAttribute('aria-label',button.title)
  }
  function sync(force=false) {
    if(!words) return
    const now=audio.currentTime*1000
    let lo=0,hi=words.length
    while(lo<hi) {
      const mid=(lo+hi)>>1
      if(words[mid].end_ms<=now) lo=mid+1
      else hi=mid
    }
    const next=!audio.ended && words[lo]?.start_ms<=now ? lo : -1
    if(next===selected && !force) return
    const old=spans[selected],span=spans[next]
    old?.removeAttribute('aria-current')
    selected=next
    if(!span) return
    span.setAttribute('aria-current','true')
    if(performance.now()<manualUntil) return
    const center=span.offsetTop+span.offsetHeight/2
    if(force || !old || old.offsetTop!==span.offsetTop) {
      body.scrollTo({top:center-body.clientHeight*.41,behavior:force||motion.matches?'instant':'smooth'})
    }
  }
  function tick() {
    cancelAnimationFrame(frame)
    if(!words || document.hidden) return
    sync()
    if(!audio.paused && !audio.ended) frame=requestAnimationFrame(tick)
  }
  for(const name of ['playing','pause','timeupdate','ended','waiting']) audio.addEventListener(name,tick)
  audio.addEventListener('seeked',()=>{manualUntil=0;sync(true);tick()})
  for(const name of ['wheel','touchmove','pointerdown','keydown']) body.addEventListener(name,()=>{
    manualUntil=performance.now()+5500
  },{passive:true})
  function display(list) {
    if (list.draft) {
      const note=document.createElement('small'),text=document.createElement('p')
      note.textContent='Lyric draft · May differ from the recording'
      text.style.whiteSpace='pre-line'
      text.textContent=list.draft
      body.replaceChildren(note,text)
      body.scrollTop=0
      return
    }
    words=list
    manualUntil=0
    body.replaceChildren()
    let line,first=0
    spans=words.map(({word,start_ms:start},i)=>{
      const gap=i ? start-words[i-1].end_ms : 0
      if(!i || i-first>=7 || gap>=400 || /[.!?…]$/.test(words[i-1].word)) {
        first=i
        line=document.createElement('p')
        if(gap>=1800) line.className='stanza'
        body.append(line)
      } else line.append(' ')
      const span=document.createElement('span')
      span.textContent=word
      line.append(span)
      return span
    })
    body.scrollTop=0
    sync(true)
    tick()
  }
  async function load() {
    controller?.abort()
    const request=controller=new AbortController()
    try {
      const response=await fetch(guestUrl,{credentials:'omit',signal:AbortSignal.any([request.signal,AbortSignal.timeout(8000)])})
      if(request.signal.aborted) return
      if(response.status===404) return update(null)
      if(!response.ok) throw Error()
      const list=await response.json()
      if(!request.signal.aborted && !words && !body.querySelector("p")) display(list)
    } catch {
      if(!request.signal.aborted) dismiss()
    }
  }
  button.onclick=()=>{
    if(button.disabled || document.querySelector('dialog[open]')) return
    heading.textContent=shortTitle(song)
    history.pushState({...history.state,reader:true},'')
    sheet.showModal()
    if(guestUrl) {
      body.textContent='Loading lyrics…'
      load()
    } else display(song.lyrics || song.lyricDraft)
  }
  close.onclick=()=>dismiss()
  sheet.oncancel=e=>{e.preventDefault();dismiss()}
  sheet.onclick=e=>{if(e.target===sheet) dismiss()}
  window.addEventListener('popstate',()=>dismiss(true))
  document.addEventListener('visibilitychange',()=>{
    if(!sheet.open || document.hidden) return
    if(guestUrl) load()
    sync(true)
    tick()
  })
  return {update}
}
