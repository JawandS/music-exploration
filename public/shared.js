import {repeatOne} from './ui.js'
import {lyricsReader} from './lyrics.js'
import {playerArt} from './art.js'
import {listened} from './taste.js'

const round1=n=>Math.round(n*10)/10

function randomVisitId() {
  if(globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes=new Uint8Array(16)
  globalThis.crypto?.getRandomValues?.(bytes)
  if(!bytes.some(Boolean)) for(let i=0;i<16;i++) bytes[i]=Math.floor(Math.random()*256)
  bytes[6]=(bytes[6] & 0x0f) | 0x40
  bytes[8]=(bytes[8] & 0x3f) | 0x80
  const hex=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('')
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}

export function sharedTracker(audio,endpoint,{
  doc=typeof document!=='undefined'?document:null,
  win=typeof window!=='undefined'?window:null,
  now=()=>Date.now(),
  send=(url,payload,keepalive)=>fetch(url,{
    method:'POST',
    credentials:'same-origin',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload),
    keepalive
  }).then(res=>({ok:Boolean(res?.ok),status:res?.status || 0}),()=>({ok:false,status:0})),
  uuid=randomVisitId
}={}) {
  if(!audio || !endpoint) return null
  const visit=uuid()
  let wantView=false, started=false, ended=false, elapsed=0, maxHeard=0, lastTime=null
  let sentView=false, sentPlayed=0, sentHeard=0, sentStart=false, sentEnded=false
  let inFlight=false, pendingForce=false, stopped=false, failures=0, retryAt=0

  function sample() {
    if(audio.error) { lastTime=null; return }
    const currentHeard=audio.played?listened(audio.played):0
    if(currentHeard>maxHeard) maxHeard=currentHeard
    const current=Number.isFinite(audio.currentTime)?audio.currentTime:0
    if(lastTime!==null && !audio.seeking) {
      const dt=current-lastTime
      if(dt>0 && dt<=2.5) elapsed+=dt
    }
    if(maxHeard>elapsed) elapsed=maxHeard
    lastTime=audio.paused || audio.seeking ? null : current
  }

  function flush({view=false,force=false,keepalive=false}={}) {
    if(stopped) return
    if(view) wantView=true
    const currentHeard=audio.played?listened(audio.played):0
    if(currentHeard>maxHeard) maxHeard=currentHeard
    if(maxHeard>elapsed) elapsed=maxHeard
    const heard=round1(Math.max(sentHeard,maxHeard))
    const played=round1(Math.max(sentPlayed,heard,elapsed))
    if(!started && played>=0.25) started=true
    const sendView=wantView && !sentView
    const sendStart=started && !sentStart
    const sendEnd=ended && !sentEnded
    const delta=round1(Math.max(0,played-sentPlayed))
    if(!sendView && !sendStart && !sendEnd && !(force && delta>=0.1) && delta<15) return
    if(!keepalive) {
      if(inFlight) { pendingForce=pendingForce || force || sendEnd; return }
      if(now()<retryAt) return
    }
    const payload={
      visit,
      ...(sendView && {view:true}),
      ...(sendStart && {start:true}),
      played,
      heard,
      priorPlayed:sentPlayed,
      priorHeard:sentHeard,
      ...(sendEnd && {ended:true})
    }
    if(keepalive) {
      if(sendView) sentView=true
      sentPlayed=Math.max(sentPlayed,played)
      sentHeard=Math.max(sentHeard,heard)
      if(sendStart) sentStart=true
      if(sendEnd) sentEnded=true
    } else {
      inFlight=true
      pendingForce=false
    }
    return Promise.resolve(send(endpoint,payload,keepalive)).then(result=>{
      const ok=typeof result==='boolean'?result:Boolean(result?.ok)
      const status=typeof result==='object' && result?result.status:0
      if(!keepalive) inFlight=false
      if(ok) {
        failures=0
        retryAt=0
        if(sendView) sentView=true
        sentPlayed=Math.max(sentPlayed,played)
        sentHeard=Math.max(sentHeard,heard)
        if(sendStart) sentStart=true
        if(sendEnd) sentEnded=true
        if(!keepalive && pendingForce) {
          pendingForce=false
          flush({force:true})
        }
        return true
      }
      if(status>=400 && status<500 && status!==429) {
        stopped=true
        return false
      }
      failures++
      retryAt=now()+Math.min(60000,2000*2**(failures-1))
      return false
    },()=>{
      if(!keepalive) inFlight=false
      failures++
      retryAt=now()+Math.min(60000,2000*2**(failures-1))
      return false
    })
  }

  if(doc?.prerendering) doc.addEventListener('prerenderingchange',()=>flush({view:true}),{once:true})
  else flush({view:true})

  audio.addEventListener('play',()=>{ lastTime=Number.isFinite(audio.currentTime)?audio.currentTime:0 })
  audio.addEventListener('seeking',()=>{ lastTime=null })
  audio.addEventListener('seeked',()=>{ lastTime=audio.paused?null:(Number.isFinite(audio.currentTime)?audio.currentTime:0) })
  audio.addEventListener('timeupdate',()=>{
    if(audio.error || audio.seeking || audio.paused || audio.readyState<2) return
    sample()
    flush()
  })
  audio.addEventListener('pause',()=>{
    if(audio.ended) return
    sample()
    lastTime=null
    flush({force:true})
  })
  audio.addEventListener('ended',()=>{ sample(); lastTime=null; ended=true; flush({force:true}) })
  doc?.addEventListener('visibilitychange',()=>{ if(doc.hidden) { sample(); flush({force:true,keepalive:true}) } })
  win?.addEventListener('pagehide',()=>{ sample(); flush({force:true,keepalive:true}) })
  return {flush}
}

if(typeof document!=='undefined') {
  const audio=document.querySelector('audio')
  repeatOne(audio)
  const art=playerArt(audio,null,document.querySelector('main img'))
  document.addEventListener('visibilitychange',()=>document.hidden ? art.suspend() : art.resume())
  try { sharedTracker(audio,location.pathname.replace(/\/$/,'')+'/listen') } catch {}

  const button=document.querySelector('#lyrics')
  if(button) {
    const reader=lyricsReader(audio,location.pathname+'/lyrics')
    reader.update({title:document.querySelector('h1').textContent,supported:button.dataset.supported==='true'})
    button.hidden=false
  }
}
