import {generation} from './generation.js'
import {publicStatsView} from './stats.js'
import {lyricsReader} from './lyrics.js'
import {soundMatch} from './sound-match.js'
import {learning} from './learning.js'
import {period,guided} from './taste.js'
import { sleeve, loadCover } from './sleeve.js'
import { dictation } from './dictate.js'
import { checkedIdea, maxDescription, readChoices, resolveText } from './choices.js'
import { builder, describe } from './build.js'
import { repeatOne, playbackLog, icon, setupViews, shortTitle } from './ui.js'
import { fields, indexSong, matches, words } from './catalog.js'
import { soundKey, createMix, enqueueManual, moveTrack } from './mix.js'
import { playerArt } from './art.js'
const views = setupViews()
const $ = selector => document.querySelector(selector)

// Draw a print of the sunset in concentric grooves.
function sunset() {
  const ctx = $('#player .record canvas').getContext('2d')
  const sky = ctx.createLinearGradient(0, 0, 0, 680)
  for (const [stop, color] of [[0,'#523275'],[.4,'#d3566e'],[.7,'#ff975d'],[1,'#ffdc98']]) sky.addColorStop(stop,color)
  ctx.fillStyle = sky
  ctx.fillRect(0,0,960,960)
  for (let r = 400; r > 170; r -= 9) {
    ctx.beginPath()
    ctx.arc(480,368,r,0,2*Math.PI)
    ctx.strokeStyle = '#ffdeb05e'
    ctx.stroke()
  }
  ctx.fillStyle = '#ffe4a5'
  ctx.beginPath()
  ctx.arc(480,368,162,0,2*Math.PI)
  ctx.fill()
  for (let i=0; i<110; i++) {
    ctx.beginPath()
    for (let x=0; x<=960; x+=4) {
      const y = 470+i*6 + 60*Math.sin(x/167+i/22-1.5) + 27*Math.cos(x/70+i/13)
      ctx.lineTo(x,y)
    }
    ctx.lineTo(960,960)
    ctx.lineTo(0,960)
    ctx.fillStyle = 'hsl(' + (340-i*1.4) + ' 42% ' + Math.max(10,44-i*.45) + '%)'
    ctx.fill()
    ctx.strokeStyle = '#ffba9880'
    ctx.stroke()
  }
  const pixels = ctx.getImageData(0,0,960,960)
  for(let i=0;i<pixels.data.length;i+=4) {
    const noise = Math.random()*25-12
    for(let j=0;j<3;j++) pixels.data[i+j]+=noise
  }
  ctx.putImageData(pixels,0,0)
}
sunset()
$('#sleeve').getContext('2d').drawImage($('#player .record canvas'),0,0)

const theme = document.documentElement
const systemDark = matchMedia('(prefers-color-scheme: dark)')
try {
  const preferred = localStorage.getItem('theme')
  if (preferred==='dark' || preferred==='light') theme.dataset.mode = preferred
} catch {}
function updateThemeButton() {
  const dark = theme.dataset.mode ? theme.dataset.mode==='dark' : systemDark.matches
  $('meta[name=theme-color]').content=dark ? '#1b1b1a' : '#fbf8ef'
  const mode=theme.dataset.mode || 'system'
  icon($('#themeIcon'),dark ? 'moon' : 'sun')
  for (const option of document.querySelectorAll('#themeBody button')) {
    const selected=mode===option.value
    option.setAttribute('aria-pressed',selected)
    if (selected) $('#themeValue').textContent=option.textContent
    option.onclick=()=>{
      if (option.value==='system') delete theme.dataset.mode
      else theme.dataset.mode=option.value
      try { localStorage.setItem('theme',option.value) } catch {}
      updateThemeButton()
      views.close()
    }
  }
}
systemDark.addEventListener('change',updateThemeButton)
updateThemeButton()

const queue = []
// Only remember recordings that actually started in this unlocked tab.
const played = []
let started = false
const queueRows = new WeakMap()
const timeText = value => Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2,'0')
const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
const number = new Intl.NumberFormat(undefined,{maximumFractionDigits:2})
let libraryTimer, libraryVersion = 0, creditsVersion = 0

const audio = new Audio()
const looping=repeatOne(audio,()=>active?.streaming)
let waitingForSave=false
const lyrics=lyricsReader(audio)
const taste=learning(audio,ownerRequest,()=>{
  // Re-rank saved suggestions only. Current and manually ordered songs stay put.
  for(let i=queue.length-1;i>=0;i--) if(queue[i].auto) queue.splice(i,1)
  render()
  refreshLibrary()
})
const trace=playbackLog(audio,()=>!queue.length ? 'empty' : queue[0].ready ? 'ready' : 'pending')
const publicStats=publicStatsView(ownerRequest)
$('#publicStats').onclick=()=>{
  if (!sessionId || $('#sheet').open || $('#signOut').open) return
  views.open('stats')
  publicStats.load()
}
$('#sheet').addEventListener('dismissstats',()=>publicStats.cancel())
let mediaCover
const art = playerArt(audio,(id,src)=>{
  if (active?.id!==id || active.photoCover) return
  mediaCover={id,src}
  updateMedia()
})
let sessionId = null, checking = true, active, generating = false
const playing = () => !audio.paused && !audio.error
const notice = text => $(sessionId ? '#notice' : '#error').textContent = text

function duration() {
  if ($('#duration').value==='dynamic') return 'dynamic'
  return Number($('#duration').value === 'custom' ? $('#seconds').value : $('#duration').value)
}

// A chunked MP3 can report Infinity until natural end. Once the full file
// has passed duration validation, use its duration without replacing src.
function mediaLength() {
  if (Number.isFinite(audio.duration)) return audio.duration
  return active?.received && !active.streaming ? active.seconds : 0
}

function controls() {
  const time = audio.currentTime
  $('#listen').toggleAttribute('data-playing',playing())
  const loaded = mediaLength()>0
  const length = loaded ? mediaLength() : active?.seconds || 0
  $('#seek').disabled = !active?.ready || active.streaming || !loaded
  $('#seek').max = length
  $('#seek').value = time
  $('#seek').setAttribute('aria-valuetext',timeText(time) + ' of ' + timeText(length))
  $('output').textContent = timeText(time)
  $('#total').textContent = timeText(length)
  $('#play').disabled = !active?.ready
  $('#skip').disabled = !active
  $('#playSleeve').hidden=active ? !audio.paused || audio.ended : !idlePick
  $('#playSleeve').setAttribute('aria-label',active ? 'Resume song' : 'Play a saved song')
  $('#previous').disabled = !played.length
  $('#play').setAttribute('aria-label', playing() ? 'Pause' : 'Play')
  $('#toggle').setAttribute('aria-label',playing() ? 'Pause' : 'Play')
  for (const button of [$('#play'),$('#toggle')]) icon(button,playing() ? 'pause' : 'play')
}

const trackTime = track => track.seconds==='dynamic' ? 'Dynamic' : timeText(track.seconds)

function queueStatus(track) {
  if (track.ready) return 'Ready'
  if (track.sending) return 'Sending…'
  if (track.queued) return 'Queued'
  if (track === pausedJob) return 'Check status'
  if (track.reconnecting) return 'Reconnecting…'
  return track.pending ? (track.refining ? 'Refining…' : 'Composing…') : 'Waiting'
}

const mix=createMix()
const autoQueue=$('#autoQueue')
let idlePick
try {autoQueue.checked=localStorage.getItem('autoQueue')!=='off'} catch {}
autoQueue.onchange=()=>{
  try {localStorage.setItem('autoQueue',autoQueue.checked?'on':'off')} catch {}
  render()
}
$('#playSleeve').onclick=()=>{
  if (active) {
    if (audio.paused) play('sleeve')
  } else if (idlePick && !generating && !pausedJob) {
    mix.restart()
    if (queue.length) advance()
    else advance({...idlePick,ready:true},false,true,'sleeve')
  }
}

let anchor
function refill() {
  const nextAnchor=active && active.id+':'+soundKey(active)
  const changed=anchor!==nextAnchor
  anchor=nextAnchor
  for (let i=queue.length-1;i>=0;i--) {
    const item=queue[i]
    if (item.auto && (changed || !autoQueue.checked || !active || item.rating==='dislike' ||
        item.available===false || item.id===active.id)) queue.splice(i,1)
  }
  idlePick=null
  if (!sessionId) return
  if (!active && !generating && !pausedJob) {
    mix.restart()
    idlePick=queue.length ? (queue[0].ready && queue[0]) : mix.picks(catalog,queue,null,taste.state)[0]
  } else if (active && started && autoQueue.checked) {
    const slots=2-queue.filter(item=>item.auto).length
    if (slots>0) for (const song of mix.picks(catalog,queue,active,taste.state,slots).slice(0,slots)) {
      queue.push({...song,auto:true,ready:true})
    }
  }
}

function submissionBlocked() {
  return !sessionId || checking || Boolean(pausedJob) || $('#suggest').hasAttribute('aria-busy') ||
    watching.size>=4 || [...watching].some(track=>track.sending)
}

function render() {
  refill()
  controls()
  $('#transport').hidden = $('#mini').hidden = !active
  $('#title').textContent = active ? shortTitle(active) : ''
  const mini = $('#return')
  const version = active ? active.id+active.cover : ''
  if (mini.dataset.version !== version) {
    mini.dataset.version = version
    mini.replaceChildren()
    if (active) mini.append(thumbnail(active),element('span',shortTitle(active)))
  }
  lyrics.update(active)
  if ($('#songBody').dataset.playing && $('#songBody').dataset.playing!==active?.id) views.close()
  showVotes($('#vote'),active)
  sharing($('#visibility'),active)
  $('#vote').inert=$('#visibility').inert=Boolean(active?.streaming)
  if (sessionId) art.update(active)
  updateMedia()
  $('#count').textContent = queue.length || ''
  const blocked=submissionBlocked()
  syncCreate()
  if ($('#repeat')) $('#repeat').disabled=blocked
  $('#createToggle').disabled=!sessionId || checking
  const focus = document.activeElement
  const list = $('ol')
  const focusIndex = [...list.children].findIndex(row=>row.contains(focus))
  const rows = queue.map((track,index) => {
    let li = queueRows.get(track)
    if (!li) {
      li = createQueueRow(track)
      queueRows.set(track,li)
    }
    const title = track.title ? shortTitle(track) : track.prompt || describe(track.choices) || 'Photo song'
    const key = track.id+':'+track.cover
    if (li.dataset.art !== key) {
      li.dataset.art = key
      li.querySelector('.thumb').replaceWith(thumbnail(track))
    }
    const name=li.querySelector(':scope > div > span')
    if (name.textContent!==title) {
      const take=title.match(/ · Take \d+$/)
      if (take) name.replaceChildren(element('span',title.slice(0,take.index)),take[0])
      else name.textContent=title
    }
    li.querySelector('.playReady').hidden=!track.ready
    const detail=li.querySelector('small')
    detail.textContent = (track.ready ? '' : queueStatus(track)+' · ') + trackTime(track)
    detail.classList.toggle('pendingTime',!track.ready)
    for (const button of li.querySelectorAll('button')) {
      button.setAttribute('aria-label',button.dataset.label + ' ' + title + ', position ' + (index+1))
    }
    return li
  })
  const kept = new Set(rows)
  for (const row of [...list.children]) if (!kept.has(row)) row.remove()
  rows.forEach((row,index)=>{
    if (list.children[index] !== row) list.insertBefore(row,list.children[index] || null)
  })
  if (!$('#picker').hidden) syncPicker()
  syncProgress()
  if (focusIndex >= 0 && (focus.disabled || document.activeElement !== focus)) {
    const row = focus.closest('li')
    const nearest = rows[Math.min(focusIndex,rows.length-1)]
    const target = row?.isConnected ? (focus.disabled ? row.querySelector('.remove') : focus)
      : nearest?.querySelector('.remove') || $('#play:enabled') || $('#createToggle')
    target.focus({preventScroll:true})
  }
}

function createQueueRow(track) {
  const li = element('li')
  const text = element('div')
  text.append(element('span'),element('small'))
  const handle = element('button','','handle')
  handle.dataset.label='Reorder with up and down arrows'
  icon(handle,'grip')
  const remove = element('button','','remove')
  remove.dataset.label='Remove'
  icon(remove,'close')
  remove.onclick = () => {
    const at = queue.indexOf(track)
    if (at<0) return
    queue.splice(at,1)
    if (track.auto && mix.dismiss(track.id,catalog.get(track.id)?.index)) {
      taste.remove(track.id)
      // A dismissal can influence later picks only. Keep the entire prefix.
      for (let i=queue.length-1;i>=at;i--) if (queue[i].auto) queue.splice(i,1)
    } else if (!track.pending) mix.remove(track.id)
    $('#queueStatus').textContent=''
    if (track.restored && track.ready) api('/jobs',{requestId:track.requestId,action:'seen'}).catch(()=>{})
    if (track.pending) {
      if (track===pausedJob) { pausedJob=null; $('#checkJob').hidden=true }
      rememberJob()
      track.removed=true
      removeRequest(track)
    }
    if (at===0) playFrontOrRender()
    else render()
  }
  function move(to) {
    const at = queue.indexOf(track)
    if (!moveTrack(queue,at,to)) return
    $('#queueStatus').textContent = 'Moved to position '+(to+1)
    playFrontOrRender()
    if (handle.isConnected) handle.focus({preventScroll:true})
  }
  handle.onkeydown = event => {
    if (!['ArrowUp','ArrowDown'].includes(event.key)) return
    event.preventDefault()
    move(queue.indexOf(track)+(event.key==='ArrowUp' ? -1 : 1))
    handle.scrollIntoView({block:'nearest'})
  }
  handle.onpointerdown = event => {
    if (!event.isPrimary) return
    handle.setPointerCapture(event.pointerId)
    const pane = $('#listen')
    const origin = event.clientY
    const initial = pane.scrollTop
    let y = origin, frame
    function drag() {
      if (!li.isConnected || pane.hidden) return
      const rect = pane.getBoundingClientRect()
      if (y<rect.top+40) pane.scrollTop-=6
      if (y>rect.bottom-40) pane.scrollTop+=6
      li.style.transform='translateY('+(y-origin+pane.scrollTop-initial)+'px)'
      frame=requestAnimationFrame(drag)
    }
    li.classList.add('dragging')
    drag()
    handle.onpointermove = e => { y=e.clientY }
    handle.onlostpointercapture = () => {
      cancelAnimationFrame(frame)
      li.classList.remove('dragging')
      li.style.transform=''
      handle.onpointermove=null
    }
    handle.onpointerup = e => {
      handle.onlostpointercapture()
      const rows = [...$('ol').children]
      const target = rows.findIndex(row=>row.getBoundingClientRect().bottom>e.clientY)
      move(target<0 ? rows.length-1 : target)
    }
  }
  const ready=element('button','Play now','playReady')
  ready.dataset.label='Play now ·'
  ready.onclick=()=>{
    const index=queue.indexOf(track)
    if (index<0 || !track.ready) return
    queue.splice(index,1)
    advance(track,false,true,'queue')
  }
  text.append(ready)
  li.append(handle,thumbnail(track),text,remove)
  return li
}

const catalog = new Map()
const speech=dictation({audio,request:ownerRequest,trace})
$('#sheet').addEventListener('dismissbuild',()=>speech.reset(true))

function playFrontOrRender() {
  if (!active && queue[0]?.ready) advance(undefined,false,!document.hidden)
  else render()
}

function dispose(track) {
  if (track?.pending && !track.streaming) notice('Already submitted. Credits may still apply.')
}

let retryTrack
function playbackFailure() {
  looping.reset()
  waitingForSave=false
  retryTrack=active
  mix.remove(active?.id)
  if (!active) return
  $('#playerAlert').textContent = audio.error ? 'Audio unavailable. Try Play again or skip this song.' : 'Tap Play to listen, or skip this song.'
  syncMedia()
}

async function play(source='tap') {
  const track = active
  if (!track?.ready) return
  if (track.restored) api('/jobs',{requestId:track.requestId,action:'seen'}).catch(()=>{})
  retryTrack=null
  if (audio.error) audio.load()
  try { await trace.start(source) }
  catch (error) {
    if (track===active && error.name!=='AbortError') playbackFailure()
  }
  controls()
}

function previous() {
  if (!active || !played.length) return
  const focus = document.activeElement===$('#previous')
  delete active.auto
  queue.unshift(active)
  advance(played.pop(),true,true,'previous')
  if (focus && $('#previous').disabled) $('#play').focus({preventScroll:true})
}

function advance(next = queue[0]?.ready ? queue.shift() : undefined, back=false, autoplay=true, source='advance') {
  looping.reset()
  waitingForSave=false
  trace.note(source+(!next ? (queue.length ? '-pending' : '-empty') : autoplay ? '-selected' : '-held'))
  if (source==='skip') taste.skip()
  if (!back && started && active && sessionId) {
    mix.finish(active.id)
    played.push(active)
    if (played.length>50) played.shift()
  }
  started=false
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  dispose(active)
  mediaCover=null
  retryTrack=null
  active = next
  if (next && ['library','previous','queue'].includes(source)) mix.accept(next.id)
  const queued=next && ['ended','advance','skip'].includes(source)
  taste.select(next,queued ? (next.auto ? 'auto' : 'queue') : source)
  $('#playerAlert').textContent = ''
  if (active?.id) audio.src = '/songs/' + active.id + '/audio'
  render()
  if (autoplay) play(source)
  else $('#playerAlert').textContent='Ready. Tap Play to listen.'
}

async function api(path, data, signal = AbortSignal.timeout(20000), measure=false) {
  const result = await fetch(path, {
    method:data ? 'POST' : 'GET', signal, headers:{'Content-Type':'application/json', 'X-Radio-Session':sessionId || '',...(path==='/library' && {'X-Radio-Slot':period()}),...(measure && {'X-Measure-Music':'1'})},
    body: JSON.stringify(data)
  })
  if (!result.ok) {
    const details = await result.json().catch(() => null)
    const error = new Error(details?.error || 'Station unavailable. Try again later.')
    error.refineFailed = details?.refineFailed
    error.status = result.status
    error.reason = details?.reason
    error.gateway = result.status >= 500 && details?.failed !== true
    throw error
  }
  return result
}

// Persist no draft, credentials or audio. Only the same unlock can resume a
// status check, and after navigation even a completed job waits for Play.
function rememberJob(id) {
  try {
    if (id) sessionStorage.setItem('pendingSong',sessionId+':'+id)
    else sessionStorage.removeItem('pendingSong')
  } catch {}
}
function restoredJob() {
  let saved
  try { saved=sessionStorage.getItem('pendingSong') } catch {}
  if (!saved) return
  const [owner,requestId]=saved.split(':')
  if (owner!==sessionId || !/^[a-f0-9-]{36}$/.test(requestId)) return rememberJob()
  return {requestId,seconds:'dynamic',pending:true,restored:true,title:'Previous request'}
}

let pausedJob, interruptedView
const watching=new Set(), known=new Set()
let discoverTimer

async function removeRequest(track) {
  const epoch=revision
  const status=$('#queueStatus')
  status.textContent='Removing…'
  try {
    const {cancelled}=await (await api('/jobs',{requestId:track.requestId,action:'remove'})).json()
    track.removalConfirmed=true
    if (epoch===revision) status.textContent=cancelled ? 'Cancelled before music submission.' : 'Removed from playback. Generation continues and credits may apply.'
  } catch {
    if (epoch===revision) status.textContent='Removed here. Cancellation unconfirmed. Check saved songs and credits.'
  }
}

async function discover() {
  const epoch=revision
  clearTimeout(discoverTimer)
  if (!sessionId) return
  for (const track of [active,...queue]) {
    if (track?.pending && !watching.has(track)) {
      generate(true,track)
    }
  }
  try {
    const {jobs}=await (await api('/jobs')).json()
    if (epoch!==revision || !sessionId) return
    const fallback=restoredJob()
    if (fallback && !jobs.some(item=>item.requestId===fallback.requestId)) jobs.push(fallback)
    for (const item of jobs) {
      if (known.has(item.requestId) || [active,...queue].some(t=>t && (t.id===item.requestId || t.requestId===item.requestId))) continue
      const track={...item,title:item.title || 'Previous request',seconds:item.seconds || 'dynamic',pending:true,restored:true}
      enqueueManual(queue,track)
      generate(true,track)
    }
  } catch (error) {
    if (epoch!==revision) return
    if (pausedJob && !watching.has(pausedJob) && !queue.includes(pausedJob)) {
      enqueueManual(queue,pausedJob)
      generate(true,pausedJob)
    }
    if (!error.status || error.gateway) discoverTimer=setTimeout(discover,5000)
  }
}
const savedDrafts=[]
const reuseDrafts=new Map()
const job = $('#job')
// Keep progress by the composer only while the pending row is out of view.
let progress = ''
function syncProgress() {
  const pending = queue.filter(item=>!item.ready)
  const row = queueRows.get(pending[0])
  const pane = $('#listen').getBoundingClientRect()
  const rect = row?.getBoundingClientRect()
  $('#progress').textContent = rect && rect.top>=pane.top && rect.bottom<=pane.bottom ? '' : progress
}
$('#listen').addEventListener('scroll',syncProgress)
new ResizeObserver(syncProgress).observe($('#listen'))
// A short visual viewport can put feedback just below the tapped button.
function revealFeedback() {
  if ($('#listen').hidden) return
  const target = job.hasAttribute('data-failed') ? job : $('ol li:last-child') || $('.balance')
  target.scrollIntoView({block:'nearest'})
}
function showJob(text, failed = false) {
  progress = failed ? '' : text
  $('#jobStatus').textContent = failed ? text : ''
  job.hidden = !failed && $('#restoreRequest').hidden
  job.toggleAttribute('data-failed',failed)
  if (failed) requestAnimationFrame(()=>{ if (job.hasAttribute('data-failed')) revealFeedback() })
  syncProgress()
}
let edits=0
function invalidateIdea() {
  edits++
  $('#undoIdea').hidden=true
}
$('#buildBody').addEventListener('soundedit',invalidateIdea)
$('#photoInput').addEventListener('change',invalidateIdea)
$('#removePhoto').addEventListener('click',invalidateIdea)
$('#duration').addEventListener('change',invalidateIdea)
$('#seconds').addEventListener('input',invalidateIdea)
const description=$('#description')
function syncCreate() {
  const length=description.value.length
  const extra=length-maxDescription
  const error=$('#descriptionError')
  const message=extra>0 ? 'Remove '+extra.toLocaleString('en-US')+' character'+(extra===1?'':'s')+' ('+maxDescription.toLocaleString('en-US')+' max).' : ''
  if (error.textContent!==message) error.textContent=message
  description.setAttribute('aria-invalid',String(extra>0))
  description.toggleAttribute('data-long',length>500)
  $('#add').disabled=extra>0 || submissionBlocked() || !$('#noAI').hidden
  $('#suggest').disabled=extra>0 || $('#suggest').hasAttribute('aria-busy')
  if (!speech.busy()) $('#dictateDescription').disabled=extra>=0
}
const build = builder(syncCreate)
description.oninput=()=>{
  edits++
  build.reconcile()
  $('#undoIdea').hidden=true
  $('#buildError').textContent=''
}
$('#sheet').addEventListener('dismissbuild',()=>{ edits++ })
let starters,starterBase,starterEpoch
function openCreate() {
  if (starters) {
    const state=taste.state
    const reset=state?.epoch!==starterEpoch && !state?.feedback && !state?.matches
    build.palette(guided(reset && starterBase || starters,state,period()))
  }
  views.open('create')
}
function createError(text) {
  $('#buildError').textContent=text
}
function draft() {
  return {prompt:description.value.trim(), seconds:duration(),...build.request(),...build.draft(),photo:build.photo(),
    durationChoice:$('#duration').value}
}

function fillDraft(track) {
  build.set(track)
  $('#duration').value = track.durationChoice
  if (track.durationChoice==='custom') $('#seconds').value = track.seconds
  $('#duration').onchange()
  invalidateIdea()
  createError('')
}

function showDrafts() {
  const restore=$('#restoreRequest')
  restore.hidden=!savedDrafts.length
  restore.textContent=savedDrafts.length>1 ? 'Next draft ('+savedDrafts.length+')' : 'Swap requests'
  job.hidden=restore.hidden && !job.hasAttribute('data-failed')
}

$('#restoreRequest').onclick = () => {
  const current = draft()
  if (current.prompt || current.choices || current.photo) savedDrafts.push(current)
  const restored=savedDrafts.shift()
  fillDraft(restored)
  if (restored.requestId) {
    if (lastSubmission?.requestId===restored.requestId) lastSubmission=null
    if (!pausedJob) showJob('')
  }
  showDrafts()
  openCreate()
}

function fallbackMessage(result) {
  return result.durationFallback ? 'Duration unavailable. Using 3:00.' : ''
}
async function jobResponse(track, session, checkOnly, epoch) {
  let interrupted = 0
  let submit = !checkOnly
  track.sending=submit
  const progressive=!active && queue[0]===track && !checkOnly
  while (sessionId === session && epoch === revision) {
    const {prompt,seconds,requestId,choices,sources,changes,overrides,photo} = track
    try {
      const response = submit ? await api('/song',track.reuse ? {requestId,reuse:track.reuse,progressive,queue:true} : {prompt,seconds,requestId,queue:true,slot:period(),choices,sources,changes,overrides,photo,progressive},undefined,trace.measuring)
        : await api('/jobs/' + requestId + (progressive && !track.streaming ? '?wait' : ''),undefined,AbortSignal.timeout(6500))
      const status = await response.json()
      if (sessionId!==session || epoch!==revision) return
      trace.timing(response.headers.get('Server-Timing'))
      if (track.removed && !track.removalConfirmed && !track.removalRetried) {
        track.removalRetried=true
        removeRequest(track)
      }
      if (response.status !== 202) {
        if (status.id!==requestId) throw Error('Unexpected recording')
        trace.note('saved')
        return status
      }
      if (status.requestId!==requestId) throw Error('Unexpected request')
      track.sending=false
      track.queued=status.queued
      if (track.queued && !job.hasAttribute('data-failed')) showJob('')
      track.refining=!status.title
      if (Number.isInteger(status.seconds)) track.seconds=status.seconds
      if (status.title) track.title=status.title
      if (progressive && status.playable && !active && !track.streaming && queue[0]===track) {
        trace.note('stream-ready')
        Object.assign(track,{ready:true,received:true,streaming:true,id:requestId,photoCover:Boolean(track.photo)})
        advance(queue.shift(),false,true,'stream')
      }
      $('#fallback').textContent=fallbackMessage(status)
      render()
      interrupted = 0
    } catch (error) {
      if (error.status && !error.gateway) throw error
      trace.note(submit ? 'reply-lost' : 'wait-interrupted')
      track.sending=false
      if (++interrupted > 2) throw new Error('Status unknown')
    }
    if (sessionId !== session || revision !== epoch) return
    if (track.reconnecting !== Boolean(interrupted)) {
      track.reconnecting = Boolean(interrupted)
      render()
    }
    // Only the first attempt may submit. A lost reply always recovers via GET.
    submit = false
    if (!job.hasAttribute('data-failed') && !track.removed && !track.queued) showJob(interrupted ? 'Reconnecting…' : track.streaming ? '' : (track.refining ? 'Refining · ' : 'Composing · ')+trackTime(track))
    // The server holds a status GET for up to four seconds. Bound a
    // half-open connection and recover only through the existing job.
    await wait(interrupted ? 450*interrupted : !progressive ? 2000 : active || track.streaming ? 800 : 30)
  }
}

async function generate(checkOnly = false,track=pausedJob || queue.find(item=>!item.ready && !item.pending)) {
  if (!track || !sessionId || watching.has(track)) return
  known.add(track.requestId)
  watching.add(track)
  track.sending=!checkOnly
  const originalSession = sessionId, epoch = revision
  rememberJob(track.requestId)
  pausedJob = null
  $('#checkJob').hidden = true
  track.reconnecting = false
  generating = track.pending = true
  if (!checkOnly) $('#fallback').textContent = ''
  if (!checkOnly || !savedDrafts.length || !job.hasAttribute('data-failed')) {
    showJob(checkOnly ? 'Checking status…' : 'Submitting · '+trackTime(track))
  }
  render()
  try {
    const song = await jobResponse(track, originalSession, checkOnly, epoch)
    if (revision !== epoch || sessionId !== originalSession) return
    $('#fallback').textContent=fallbackMessage(song)
    if (!job.hasAttribute('data-failed')) showJob('')
    delete track.streaming
    applySong(song)
    delete track.photo
    if (track.reuse && reuseDrafts.get(track.reuse.id)===track.reuse) reuseDrafts.delete(track.reuse.id)
    delete track.reuse
    Object.assign(track,song,{ready:true})
    if (active===track) {
      looping.sync()
      if (waitingForSave) {
        waitingForSave=false
        if (looping.enabled) {
          audio.src='/songs/'+song.id+'/audio'
          play('repeat')
        } else advance(undefined,false,true,'ended')
      }
    }
  } catch (error) {
    if (revision !== epoch || sessionId !== originalSession) return
    if (error.status === 401) {
      resetStation()
      notice('Station locked. Unlock again to continue.')
      return
    }
    if (track.removed) return
    if (!error.status) {
      pausedJob = track
      clearTimeout(discoverTimer)
      discoverTimer=setTimeout(discover,5000)
      $('#checkJob').hidden = false
      showJob('Connection lost. Check this request without submitting again.',true)
      return
    }
    showJob(error.refineFailed || error.status === 409 ? error.message : 'Song failed. ' + error.message,true)
    track.pending = false
    if (track.streaming) {
      const index=played.indexOf(track)
      if (index>=0) played.splice(index,1)
      if (active===track) {
        started=false
        advance(null)
      }
      delete track.streaming
      delete track.id
    }
    if (!track.restored && !track.reuse) {
      savedDrafts.unshift(track)
      showDrafts()
      $('#restoreRequest').textContent='Edit and retry'
    }
    if (queue.includes(track)) queue.splice(queue.indexOf(track),1)
    return
  } finally {
    if (revision === epoch && sessionId === originalSession) {
      watching.delete(track)
      generating=watching.size>0
      if (!pausedJob) rememberJob([...watching].find(t=>!t.removed)?.requestId)
      if (track!==pausedJob && !track.removed && !document.hidden && (!track.restored || !track.ready)) api('/jobs',{requestId:track.requestId,action:'seen'}).catch(()=>{})
      track.pending = pausedJob === track
      if (track.restored && !active && queue[0]===track && track.ready) advance(queue.shift(),false,false,'restored')
      else if (!active && queue[0]===track && track.ready) advance(queue.shift(),false,true,'generated')
      else if (track.restored || track.removed) render()
      else playFrontOrRender()
      refreshLibrary()
      refreshCredits()
    }
  }
}

$('#checkJob').onclick = () => {
  if (pausedJob) discover()
}
const match=soundMatch(audio,ownerRequest,()=>{
  refreshCredits()
  refreshLibrary()
},favorite=>{
  const current=draft()
  if (current.prompt || current.choices || current.photo) savedDrafts.push(current)
  fillDraft({...favorite,durationChoice:'dynamic'})
  showDrafts()
  // Return first so submitting exposes the job and its recovery controls.
  const epoch=revision
  window.addEventListener('popstate',()=>{
    if (sessionId && epoch===revision && !$('#listen').hidden) openCreate()
  },{once:true})
  $('#return').click()
})
$('#createToggle').onclick=openCreate
let lastSubmission
$('#add').onclick = () => {
  if (speech.busy()) return createError('Finish dictating first.')
  if ($('#add').disabled || $('#buildBody').hidden || !sessionId || checking) return
  if (build.review()) return
  if ($('#add').dataset.preparing) return createError('Wait for the photo to finish.')
  if (!$('#seconds').reportValidity()) return
  const request = draft()
  if (!request.prompt && !request.choices && !request.photo) return createError('Add a description, photo or sound choice.')
  try { request.choices=readChoices(request.choices,request.prompt,request.overrides) }
  catch (error) { return createError(error.message) }
  const signature = JSON.stringify(request)
  if (lastSubmission?.signature === signature && performance.now() < lastSubmission.until) return
  const marker=lastSubmission = {signature,until:performance.now()+800,requestId:crypto.randomUUID()}
  setTimeout(()=>{ if (lastSubmission===marker) lastSubmission=null },850)
  if (request.photo && !navigator.onLine) return createError('Reconnect to generate from this photo.')
  notice('')
  trace.begin()
  enqueueManual(queue,{...request,refining:true,ready:false,requestId:marker.requestId})
  views.close()
  build.reset()
  description.oninput()
  $('#undoIdea').onclick=null
  $('#duration').value='dynamic'
  $('#duration').onchange()
  render()
  generate()
  revealFeedback()
}
$('#toggle').onclick = $('#play').onclick = () => {
  if (!playing()) play()
  else audio.pause()
  controls()
}
$('#duration').onchange = () => {
  $('#custom').hidden = $('#seconds').disabled = $('#duration').value !== 'custom'
  controls()
}
$('#seconds').oninput = controls
$('#seek').oninput = event => {
  if (!active?.ready) return
  audio.currentTime = event.target.valueAsNumber
  controls()
}
$('#previous').onclick = previous
$('#skip').onclick=()=>advance(undefined,false,true,'skip')
audio.onended=()=>{
  if (looping.enabled && active?.streaming) {
    waitingForSave=true
    return
  }
  advance(undefined,false,true,'ended')
}
const media = navigator.mediaSession
let metadataKey
function updateMedia() {
  if (!media) return
  const song = sessionId && active?.ready ? active : null
  const artwork=mediaCover?.id===song?.id ? mediaCover?.src : null
  const key = song ? song.id + artwork + Boolean(played.length) + Boolean(song.streaming) : ''
  if (key === metadataKey) return
  metadataKey = key
  if (window.MediaMetadata) media.metadata = song ? new MediaMetadata({
    title:shortTitle(song),artist:'Jinx',
    artwork:song.photoCover ? [{src:location.origin+'/icon-512.png',type:'image/png'}] : artwork ? [{src:artwork,type:'image/jpeg'}] : [{src:sleeve(song.id),type:'image/svg+xml'}]
  }) : null
  const seek = seconds => {
    if (!active?.streaming && mediaLength() && Number.isFinite(seconds)) audio.currentTime = Math.max(0,Math.min(seconds,mediaLength()))
  }
  const handlers = {
    play:()=>play('system'),pause:()=>audio.pause(),nexttrack:()=>advance(undefined,false,true,'skip'),
    previoustrack:played.length ? previous : null,
    seekto:event=>seek(event.seekTime),
    seekbackward:event=>seek(audio.currentTime-(event.seekOffset || 10)),
    seekforward:event=>seek(audio.currentTime+(event.seekOffset || 10))
  }
  for (const [action,handler] of Object.entries(handlers)) {
    try { media.setActionHandler(action,song && handler ? event=>{
      trace.note('system-'+action)
      return handler(event)
    } : null) } catch { /* Optional platform action. */ }
  }
  syncMedia()
}
function syncMedia() {
  controls()
  if (!$('#picker').hidden) syncPicker()
  if (!media) return
  media.playbackState = !sessionId || !active?.ready ? 'none' : playing() ? 'playing' : 'paused'
  if (media.playbackState==='none') media.setPositionState?.()
  else if (mediaLength()>0) {
    media.setPositionState?.({duration:mediaLength(),position:Math.min(mediaLength(),audio.currentTime),playbackRate:1})
  }
}
audio.onloadedmetadata = syncMedia
audio.onseeked = syncMedia
audio.onerror = playbackFailure
audio.onpause = syncMedia
audio.onplaying = () => {
  if (active && playing()) {
    if (!started) {
      started=true
      render()
    }
    $('#playerAlert').textContent=''
  }
  syncMedia()
}
audio.ontimeupdate = controls
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('radio') : null
let revision = 0
let loginRequest
let retryLock = false
let configured = null

// Serialize cookie changes across same-origin tabs, including a lock during login.
function changeAccess(action) {
  return navigator.locks ? navigator.locks.request('radio-access', action) : action()
}

function waitForAccess() {
  checking = true
  $('#retryLock').hidden = $('#retryAccess').hidden = $('#login').hidden = true
  $('#gateMessage').textContent = 'Checking station access…'
  $('#add').disabled = $('#access').disabled = true
}

function setMode(id, ai = false) {
  $('#retryAccess').hidden = true
  sessionId = id
  checking = false
  $('#gate').hidden = Boolean(id)
  $('#station').hidden = !id
  $('#retryLock').hidden=true
  $('#gear').hidden = $('#access').hidden = !id
  $('#access').disabled = false
  $('#login').hidden = Boolean(id) || !configured
  $('#gateMessage').textContent = configured === null ? 'Refresh to check station access.' : configured
    ? ''
    : 'Station setup is incomplete. The owner needs to configure the station password and ElevenLabs access.'
  const openai = Boolean(id && ai)
  $('#suggest').hidden = !openai
  $('#noAI').hidden = !id || openai
  $('#costCue').hidden = !openai
  $('#credits').hidden = !id
  $('#suggest').disabled = false
  $('#suggest').removeAttribute('aria-busy')
  if (id) {
    $('#credits').textContent = 'Checking…'
    $('#libraryStatus').textContent = 'Loading songs…'
    refreshCredits()
    refreshLibrary()
    queueMicrotask(discover)
  } else {
    clearTimeout(libraryTimer)
    $('#credits').textContent = $('#libraryStatus').textContent = ''
  }
  render()
}

function resetStation(keepJob=false) {
  if (!keepJob) rememberJob()
  mix.reset()
  trace.reset()
  match.reset()
  taste.reset()
  publicStats.reset()
  starters=starterBase=null
  speech.reset()
  revision++
  interruptedView = null
  lastSubmission = null
  $('#undoIdea').onclick=null
  $('#undoIdea').hidden=true
  played.length=0
  started=false
  $('#fallback').textContent = $('#queueStatus').textContent = ''
  changing.clear()
  sharingPending.clear()
  art.clear()
  lyrics.update(null)
  views.reset()
  build.reset()
  build.clearPalette()
  clearCatalog()
  $('#duration').value='dynamic'
  $('#duration').onchange()
  libraryVersion++
  creditsVersion++
  savedDrafts.length=0
  reuseDrafts.clear()
  pausedJob = null
  $('#restoreRequest').hidden = $('#checkJob').hidden = true
  showJob('')
  notice('')
  generating = false
  known.clear()
  watching.clear()
  clearTimeout(discoverTimer)
  queue.splice(0).forEach(dispose)
  $('#password').value = $('#error').textContent = $('#notice').textContent = ''
  setMode(null)
  advance()
}

if (channel) channel.onmessage = event => {
  if (event.data === 'unlock') {
    if (!sessionId && !checking && !loginRequest && !retryLock) {
      waitForAccess()
      $('#password').value = $('#error').textContent = ''
      restore(true)
    }
    return
  }
  loginRequest?.abort()
  if (sessionId || checking || loginRequest || interruptedView) resetStation()
}

let lookup = 0
async function restore(initial) {
  const current = revision
  const check = ++lookup
  for (const delay of [0,500,1500]) {
    if (delay) await wait(delay)
    if (check !== lookup || current !== revision || retryLock) return
    try {
      const response = await fetch('/session', {signal:AbortSignal.timeout(4500),cache:'no-store'})
      if (!response.ok) throw new Error()
      const {session,openai,configured:ready} = await response.json()
      if (typeof ready !== 'boolean' || !(session === null || typeof session === 'string')) throw new Error()
      if (check !== lookup || current !== revision) return
      configured = ready
      if (initial) {
        const view = interruptedView
        interruptedView = null
        setMode(session,openai)
        if (session && session === view?.session) {
          fillDraft(view.draft)
          savedDrafts.push(...view.savedDrafts)
          showDrafts()
          queue.push(...view.queue)
          active = view.active
          if (active?.ready) audio.src = '/songs/' + active.id + '/audio'
          pausedJob = view.pending
          for (const track of [active,...queue]) if (track?.pending) track.restored=true
          render()
        } else if (session && (pausedJob=restoredJob())) {
          showJob('Reconnecting…')
          render()
        } else if (!session) rememberJob()
      }
      else if (sessionId !== session) {
        resetStation()
        setMode(session,openai)
      } else if (sessionId && !document.hidden) {
        recoverLibrary()
        discover()
      }
      return
    } catch {
      if (current !== revision || check !== lookup) return
      if (initial) $('#gateMessage').textContent = 'Connection interrupted. Checking access again…'
    }
  }
  if (!initial) {
    const view = {session:sessionId,savedDrafts:[...savedDrafts],draft:draft(),active,queue:[...queue],
      pending:pausedJob || [active,...queue].find(item=>item?.pending)}
    resetStation(true)
    interruptedView = view
  }
  waitForAccess()
  $('#gateMessage').textContent = 'Could not verify access. Check your connection and try again.'
  $('#retryAccess').hidden = false
}
$('#retryAccess').onclick = () => {
  waitForAccess()
  restore(true)
}
restore(true)
function revisit() {
  if (retryLock || loginRequest) return
  if (sessionId) restore(false)
  else if (!$('#retryAccess').hidden) $('#retryAccess').click()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearTimeout(libraryTimer)
    art.suspend()
  } else revisit()
})
window.addEventListener('pagehide',()=>{
  resetStation(true)
  waitForAccess()
})
window.addEventListener('pageshow', event => { if (event.persisted) restore(true) })
window.addEventListener('online',revisit)

$('#retryLock').onclick = lockStation
$('#access').onclick = () => {
  if (retryLock) lockStation()
  else if (sessionId) views.confirmExit()
}
$('#confirmSignOut').onclick = () => {
  if ($('#signOut').open && sessionId) lockStation()
}
async function lockStation() {
  if (!sessionId && !retryLock) return
  notice('')
  resetStation()
  waitForAccess()
  channel?.postMessage('lock')
  try {
    await changeAccess(() => api('/lock',{},AbortSignal.timeout(8000)))
    retryLock = false
    channel?.postMessage('lock')
    setMode(null)
  } catch {
    retryLock = true
    $('#gateMessage').textContent = 'Station lock incomplete.'
    $('#retryLock').hidden=false
    notice('Lock not confirmed. Retry before leaving this browser.')
  }
}
$('#login').onsubmit = async event => {
  event.preventDefault()
  if (checking || sessionId || loginRequest || !configured) return
  const submit = $('#login button')
  notice('')
  submit.textContent = 'Unlocking…'
  submit.disabled = true
  loginRequest = new AbortController()
  const signal = AbortSignal.any([loginRequest.signal,AbortSignal.timeout(10000)])
  try {
    await changeAccess(() => api('/unlock',{password:$('#password').value,remember:$('#remember').checked},signal))
    if (loginRequest.signal.aborted) return
    resetStation()
    notice('')
    waitForAccess()
    await restore(true)
    if (sessionId) channel?.postMessage('unlock')
    else if (!checking) notice('Could not restore access. Check that cookies are enabled.')
  } catch (error) { if (!loginRequest.signal.aborted) $('#error').textContent = error.message }
  finally { loginRequest = null; submit.disabled = false; submit.textContent = 'Unlock' }
}

async function ownerRequest(path, data, signal=AbortSignal.timeout(40000)) {
  const owner = sessionId, epoch = revision
  if (!owner) return null
  try {
    const response = await api(path,data,signal)
    const value = await response.json()
    return owner === sessionId && epoch === revision ? value : null
  } catch (error) {
    if (owner !== sessionId || epoch !== revision) return null
    if (error.status === 401) {
      resetStation()
      notice('Station locked. Unlock again to continue.')
      return null
    }
    throw error
  }
}

$('#suggest').onclick = async () => {
  const epoch = revision
  const button = $('#suggest')
  if (speech.busy()) return createError('Finish dictating first.')
  if (build.review()) return
  if ($('#add').dataset.preparing) return createError('Wait for the photo to finish.')
  const edit=edits
  const before = description.value
  const original=build.original()
  if (original.length>=maxDescription-1) return createError('Shorten the description to make room for an idea.')
  button.disabled = true
  button.setAttribute('aria-busy','true')
  render()
  createError('')
  try {
    const {choices,sources,overrides}=build.request(true)
    const fixed=readChoices(choices,original,overrides)
    const reply=await ownerRequest('/suggest',{slot:period(),prompt:original,choices:fixed,sources,overrides,seconds:duration()})
    if (!reply || edit!==edits || speech.busy()) return
    const idea=checkedIdea(reply,resolveText(original,fixed,overrides),fixed)
    if (description.value !== before || $('#buildBody').hidden) return
    // Keep supplied words, including a trailing Lyrics block, intact.
    const result=original.trim() ? idea.prompt+'\n'+original : idea.prompt
    if (result.length>maxDescription) return createError('Not enough space for this idea. Your words are unchanged.')
    const restore=build.suggest(idea,result)
    edits++
    $('#undoIdea').hidden=false
    $('#undoIdea').onclick=()=>{
      restore()
      invalidateIdea()
    }
  } catch (error) { if (edit===edits) createError(error.message) }
  finally {
    if (revision === epoch) {
      button.disabled = false
      button.removeAttribute('aria-busy')
      render()
    }
  }
}

async function refreshCredits() {
  const version = ++creditsVersion
  let value = null
  try {
    const balance = await ownerRequest('/credits')
    if (!balance) return
    value = balance.remaining
  } catch { /* Balance can be unavailable even when generation works. */ }
  if (version !== creditsVersion || !sessionId) return
  $('#credits').textContent = Number.isFinite(value) ? number.format(value) : 'Unavailable'
}

function element(tag,text,style) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (style) node.className = style
  return node
}

function showVotes(container,song) {
  if (!song?.id) return container.replaceChildren()
  if (container.firstChild?.dataset.song !== song.id) {
    const votes = element('div','','votes')
    votes.dataset.song = song.id
    for (const vote of ['dislike','like']) {
      const button = element('button')
      button.type = 'button'
      button.value = vote
      icon(button,'thumb')
      if (vote === 'dislike') button.querySelector('svg').setAttribute('transform','rotate(180)')
      button.onclick = () => rateSong(song,{rating:button.getAttribute('aria-pressed') === 'true' ? null : vote})
      votes.append(button)
    }
    container.replaceChildren(votes)
  }
  for (const button of container.querySelectorAll('button')) {
    const selected=song.rating===button.value
    button.setAttribute('aria-pressed',String(selected))
    button.title=button.value==='like' ? (selected ? 'Undo like and remove from favorites' : 'Like and save to favorites')
      : selected ? 'Undo dislike' : 'Dislike'
    button.setAttribute('aria-label',button.title+' · '+shortTitle(song))
  }
}

const changing = new Set()
// Ignore visibility snapshots from reads that began before a newer change.
const sharingPending = new Map()
let visibilityVersion=0
function refreshSharing(id) {
  const item=catalog.get(id)
  if (!item) return
  if (active?.id===id) sharing($('#visibility'),item.song)
  if ($('#songBody').dataset.song===id) sharing($('#links'),item.song)
}
async function setVisibility(id) {
  const prior=sharingPending.get(id)
  const song=catalog.get(id)?.song
  if (!song || prior?.busy) return
  const target=prior?.unknown ? prior.target : !song.public
  const operation={target,busy:true,unknown:prior?.unknown}
  sharingPending.set(id,operation)
  visibilityVersion++
  refreshSharing(id)
  let result
  if (!prior?.unknown) {
    try {
      result=await ownerRequest('/share',{id,public:target},AbortSignal.timeout(18000))
    } catch { /* A gateway failure can hide a committed change. Read back once. */ }
  }
  if (sharingPending.get(id)!==operation) return
  if (result?.id!==id || typeof result.public!=='boolean') {
    operation.unknown=true
    refreshSharing(id)
    try {
      const library=await ownerRequest('/library',undefined,AbortSignal.timeout(8000))
      result=library?.songs.find(item=>item.id===id)
    } catch { result=null }
  }
  if (sharingPending.get(id)!==operation) return
  visibilityVersion++
  if (typeof result?.public!=='boolean') {
    operation.busy=false
    operation.unknown=true
  } else {
    sharingPending.delete(id)
    if (result.public!==target) {
      const failed={failed:true}
      sharingPending.set(id,failed)
      setTimeout(()=>{
        if (sharingPending.get(id)!==failed) return
        sharingPending.delete(id)
        refreshSharing(id)
      },4500)
    }
    applySong({id,public:result.public})
  }
  refreshSharing(id)
}

async function rateSong(song,change) {
  if (changing.has(song.id)) return
  changing.add(song.id)
  if ($('#songBody').dataset.song===song.id) $('#sheetError').textContent=''
  $('#playerAlert').textContent = ''
  const owner = sessionId, epoch = revision
  try {
    const updated = await ownerRequest('/rate',{id:song.id,...change})
    if (!updated) return
    if (updated.rating==='like') {
      mix.accept(updated.id)
      taste.like(song)
    }
    applySong({id:song.id,rating:updated.rating})
    render()
    refreshLibrary()
  } catch (error) {
    const alert = $('#playerAlert')
    const line = document.getElementById('saved-'+song.id)?.querySelector('.sound')
    const message = 'Rating failed'
    if (active?.id === song.id) alert.textContent = message
    if ($('#songBody').dataset.song===song.id) $('#sheetError').textContent=message
    const prior = line?.textContent
    if (line) {
      line.textContent = message
      line.setAttribute('role','alert')
    }
    setTimeout(()=>{
      if (epoch !== revision) return
      if (alert.textContent===message) alert.textContent=''
      if (line?.textContent===message) {
        line.textContent=prior
        line.removeAttribute('role')
      }
    },5000)
    await refreshLibrary()
  } finally {
    if (sessionId===owner && epoch===revision) {
      changing.delete(song.id)
    }
  }
}

function promptNote(label,text) {
  const note = element('p')
  note.append(element('b',label),text)
  return note
}

function sharing(container,song) {
  if (!song?.id) {
    delete container.dataset.version
    return container.replaceChildren()
  }
  const {busy,unknown,failed}=sharingPending.get(song.id) || {}
  const pending=busy || unknown || song.streaming
  const version = [song.id,song.public,busy,unknown,failed,song.streaming].join(':')
  if (container.dataset.version === version) return
  container.dataset.version = version
  const focused = container.contains(document.activeElement)
  const share = element('button','','share')
  const unavailable=song.streaming
  if (unavailable) {
    icon(share,'clock')
    share.title='Sharing available after saving'
  } else if (unknown) {
    if (busy) icon(share,'refresh')
    else share.textContent='Check'
    share.title=busy ? 'Checking visibility' : 'Visibility unknown. Check again'
  } else {
    icon(share,song.public ? 'globe' : 'lock')
    share.setAttribute('role','switch')
    share.setAttribute('aria-checked',String(song.public))
    share.title=busy ? (song.public ? 'Making private' : 'Making public') :
      song.public ? 'Make private' : 'Make public to anyone with the link'
  }
  share.setAttribute('aria-label',share.title+' · '+shortTitle(song))
  if (busy) share.setAttribute('aria-busy','true')
  if (busy || unavailable) share.setAttribute('aria-disabled','true')
  else share.onclick=()=>setVisibility(song.id)
  container.replaceChildren(share)
  const copy=element('button','','copy')
  const label='Copy public link for '+shortTitle(song)
  copy.disabled=pending || !song.public
  copy.title=pending ? share.title : song.public ? 'Copy link' : 'Unavailable for private songs'
  copy.setAttribute('aria-label',copy.disabled ? 'Copy link · '+copy.title : label)
  icon(copy,'copy')
  container.append(copy)
  if (failed || unknown && !busy) {
    const status=element('span',failed ? 'Not saved. Try again.' : 'Visibility unknown','shareStatus')
    status.setAttribute('role','status')
    container.append(status)
  }
  if (!copy.disabled) {
    let timer
    copy.onclick=async()=>{
      const url=location.origin+'/s/'+song.id
      const valid=()=>copy.isConnected && !copy.disabled && container.dataset.version===version
      try {
        await navigator.clipboard.writeText(url)
        if (!valid()) return
        copy.setAttribute('aria-label','Copied')
        copy.title='Copied'
        icon(copy,'check')
        clearTimeout(timer)
        timer=setTimeout(()=>{
          if (!valid()) return
          icon(copy,'copy')
          copy.title='Copy link'
          copy.setAttribute('aria-label',label)
        },1400)
      } catch {
        if (!valid()) return
        const link=container.querySelector('input') || element('input')
        link.readOnly=true
        link.onblur=()=>link.remove()
        link.onkeydown=event=>{ if (event.key==='Escape') { event.preventDefault(); copy.focus() } }
        link.setAttribute('aria-label','Public song link')
        link.value=url
        container.append(link)
        link.focus({preventScroll:true})
        link.select()
      }
    }
  }
  if (focused) share.focus({preventScroll:true})
}

const search = $('#pickSearch')
let catalogError=false
const selections = () => ({genre:$('#genre').value,mood:$('#mood').value,favorites:$('#favorites').checked})

function filterLibrary(rebuild=false) {
  const filters = selections()
  const query = search.value
  const filtered = Boolean(query.trim() || filters.genre || filters.mood || filters.favorites)
  let count=0
  for (const {entry,index,song} of catalog.values()) {
    entry.hidden = song.available===false || !matches(index,query,filters)
    if (!entry.hidden) count++
  }
  if (rebuild) for (const field of fields) {
    const select = $('#'+field)
    const options = new Map()
    for (const {index} of catalog.values()) for (const label of index.tags[field]) options.set(words(label),label)
    // Retain an active filter even if a refresh removed its last result.
    if (filters[field] && !options.has(filters[field])) options.set(filters[field],select.selectedOptions[0].textContent)
    const sorted = [...options].sort(([a],[b])=>a.localeCompare(b))
    const key = JSON.stringify(sorted)
    if (select.dataset.key !== key) {
      select.dataset.key = key
      select.replaceChildren(new Option(field==='genre' ? 'All genres' : 'All moods',''),
        ...sorted.map(([value,label])=>new Option(label,value)))
      select.value = filters[field]
    }
    select.disabled = !options.size
  }
  $('#clearFilters').hidden=!(filters.genre || filters.mood || filters.favorites)
  $('#resetFilters').hidden = !filtered || !!count
  $('#clearSearch').hidden = !query
  $('#filters').classList.toggle('active',!$('#clearFilters').hidden)
  $('#libraryStatus').textContent = catalogError
    ? (catalog.size ? 'Refresh unavailable. Showing saved results.' : 'Songs unavailable. Tap Refresh to retry.')
    : !count ? filtered ? 'No matches.' : 'No saved songs yet.' : ''
  const chips = $('#chips')
  if (chips.dataset.key !== JSON.stringify(filters)) {
    chips.dataset.key = JSON.stringify(filters)
    chips.replaceChildren()
    for (const field of [...fields,'favorites']) if (filters[field]) {
      const select=$('#'+field)
      const label=field==='favorites' ? 'Favorites' : select.selectedOptions[0].textContent
      const chip=element('button',label)
      chip.setAttribute('aria-label','Remove '+field+' filter '+label)
      const x=element('span')
      icon(x,'close')
      chip.append(x)
      chip.onclick=()=>{
        if (field==='favorites') select.checked=false
        else select.value=''
        filterLibrary()
        $('#filters').focus()
      }
      chips.append(chip)
    }
  }
}

search.oninput = $('#favorites').onchange = () => filterLibrary()
for (const field of fields) $('#'+field).onchange = () => filterLibrary()
$('#clearSearch').onclick = () => {
  search.value = ''
  filterLibrary()
  search.focus({preventScroll:true})
}
$('#clearFilters').onclick=()=>{
  $('#favorites').checked=false
  for (const field of fields) $('#'+field).value=''
  filterLibrary(true)
}
$('#resetFilters').onclick = () => {
  $('#favorites').checked=false
  for (const field of fields) $('#'+field).value = ''
  search.value = ''
  filterLibrary(true)
  search.focus({preventScroll:true})
}
function clearCatalog() {
  $('#favorites').checked=false
  catalog.clear()
  search.value = ''
  $('#chips').replaceChildren()
  delete $('#chips').dataset.key
  pickList.replaceChildren()
  catalogError=false
  $('#filters').classList.remove('active')
  $('#recommended').setAttribute('aria-pressed','true')
  $('#recent').setAttribute('aria-pressed','false')
  $('#clearSearch').hidden=$('#resetFilters').hidden=true
  for (const field of fields) {
    const select = $('#'+field)
    select.replaceChildren()
    delete select.dataset.key
  }
  $('#refresh').removeAttribute('aria-busy')
}

// Keep the order fixed while the listener is choosing songs. A promoted
// suggestion becomes manual, without moving the other manual requests.
const pickList=$('#pickList')
const picked=new WeakMap()
function syncPicker() {
  for (const row of pickList.children) {
    const button=row.querySelector('.pick')
    const chosen=picked.get(row)
    const added=chosen && queue.includes(chosen.track)
    const present=queue.some(track=>track.id===row.dataset.id && !track.auto)
    const current=active?.id===row.dataset.id
    const retry=current && retryTrack===active
    const detail=row.querySelector('small')
    if (current) {
      const label=retry ? 'Retry' : playing() ? (started?'Playing':'Starting…') : 'Paused'
      detail.textContent=label
      button.disabled=!retry
      button.removeAttribute('aria-pressed')
      button.setAttribute('aria-label',label+' · '+row.querySelector('b').textContent)
      icon(button,retry?'play':playing()?'pulse':'pause')
      continue
    }
    detail.textContent=row.dataset.duration
    button.disabled=present && !added
    button.setAttribute('aria-pressed',String(present))
    button.setAttribute('aria-label',(added?'Undo add':present?'Already queued':'Add')+' · '+row.querySelector('b').textContent)
    icon(button,present?'check':'plus')
  }
}
function addControl(song,row) {
  const button=element('button','','pick')
  button.onclick=()=>{
    if (active?.id===song.id) {
      if (retryTrack===active) {
        play()
        syncPicker()
      }
      return
    }
    const saved=picked.get(row)
    if (saved && queue.includes(saved.track)) {
      queue.splice(queue.indexOf(saved.track),1)
      if (saved.auto && autoQueue.checked && active && active.id!==song.id) {
        const last=queue.findLastIndex(item=>item.auto)
        if (queue.filter(item=>item.auto).length>=2) queue.splice(last,1)
        queue.splice(Math.max(queue.findLastIndex(item=>!item.auto)+1,saved.position),0,saved.auto)
      }
      picked.delete(row)
    } else {
      const position=queue.findIndex(item=>item.auto && item.id===song.id)
      const track={...song,ready:true,manual:true}
      picked.set(row,{track,position,auto:queue[position]})
      mix.accept(song.id)
      enqueueManual(queue,track)
      if (queue[0]===track && !generating && !pausedJob) return playFrontOrRender()
    }
    render()
  }
  return button
}

// Keep existing rows stable through cover, cost and visibility refreshes.
// Rerank only on entering the picker or explicitly changing the sort.
function sortPicker(recommended,reset=true) {
  $('#recommended').setAttribute('aria-pressed',String(recommended))
  $('#recent').setAttribute('aria-pressed',String(!recommended))
  const rows=[...pickList.children]
  if (recommended && reset) {
    const ranks=new Map(mix.picks(catalog,queue,active,taste.state).map((song,i)=>[song.id,i]))
    for (const row of rows) row.rank=ranks.get(row.dataset.id) ?? ranks.size
  }
  const timestamp=row=>Date.parse(catalog.get(row.dataset.id).song.createdAt) || 0
  const focus=document.activeElement
  const pane=$('#sheetBody')
  const anchor=!reset && pane.scrollTop>0 && rows.find(row=>!row.hidden && row.getBoundingClientRect().bottom>$('#tools').getBoundingClientRect().bottom)
  const top=anchor && anchor.getBoundingClientRect().top
  if (!recommended || reset) rows.sort((a,b)=>(recommended && a.rank-b.rank) || timestamp(b)-timestamp(a))
  rows.forEach((row,i)=>{
    if (row!==pickList.children[i]) pickList.insertBefore(row,pickList.children[i] || null)
  })
  if (focus && pickList.contains(focus)) focus.focus({preventScroll:true})
  if (reset) pane.scrollTop=0
  else if (anchor) pane.scrollTop+=anchor.getBoundingClientRect().top-top
  syncPicker()
}
$('#recommended').onclick=()=>sortPicker(true)
$('#recent').onclick=()=>sortPicker(false)
$('#addQueue').onclick=()=>{
  views.open('picker')
  sortPicker($('#recommended').getAttribute('aria-pressed')==='true')
  if (catalogError) recoverLibrary()
}

function thumbnail(song) {
  const box = element('span','','thumb')
  box.style.backgroundImage='url("'+sleeve(song.id || song.requestId)+'")'
  box.style.backgroundSize='cover'
  if (song.cover) {
    const image = element('img')
    if (song.photoCover) image.className='photo'
    image.alt=''
    image.loading='lazy'
    box.append(image)
    loadCover(image,song.id,()=>image.isConnected,null,()=>{
      const entry=box.closest('li,#return')
      if (entry) entry.dataset.broken='true'
      image.remove()
    })
  }
  return box
}

// Refresh changing fields in place. Keep the editor and disclosure state intact.
function reuseOptions(song) {
  const section=element('details')
  section.id='reuse'
  section.innerHTML='<summary>Reuse arrangement</summary>'+
    '<label for="tweak">One sound change (optional)</label>'+
    '<input class="writing" id="tweak" maxlength="200" placeholder="e.g. softer drums" autocomplete="off">'+
    '<label class="row"><input id="fresh" type="checkbox">Try a new seed</label>'+
    '<p aria-live="polite"></p><button class="primary" id="repeat">Generate · '+timeText(song.seconds)+'</button>'
  const [tweak,fresh]=section.querySelectorAll('input')
  const submit=section.querySelector('button')
  const draft=reuseDrafts.get(song.id)
  tweak.disabled=!$('#noAI').hidden
  if (tweak.disabled) tweak.placeholder='Editing requires OpenAI'
  else tweak.value=draft?.tweak || ''
  fresh.checked=Boolean(draft?.fresh)
  const options=()=>({id:song.id,tweak:tweak.value.trim(),fresh:fresh.checked})
  function describe() {
    const change=tweak.value.trim() ? 'One change' : 'Same plan'
    section.querySelector('p').textContent=change+(fresh.checked ? ', new seed.' : ', same seed.')+
      ' Audio may vary. Uses credits. Public by link.'
  }
  describe()
  section.oninput=()=>{
    reuseDrafts.set(song.id,options())
    describe()
  }
  section.ontoggle=()=>{
    if (section.open) section.scrollIntoView({block:'nearest'})
  }
  submit.disabled=submissionBlocked()
  submit.onclick=()=>{
    if (!section.isConnected || submit.disabled || submissionBlocked()) return
    submit.disabled=true
    const reuse=options()
    reuseDrafts.set(song.id,reuse)
    notice('')
    trace.begin()
    enqueueManual(queue,{reuse,prompt:shortTitle(song)+' · variation',seconds:song.seconds,
      refining:Boolean(reuse.tweak),ready:false,requestId:crypto.randomUUID()})
    views.close(true,true)
    window.addEventListener('popstate',revealFeedback,{once:true})
    views.returnToPlayer(2)
    render()
    generate()
  }
  return section
}

function prompts(container,song) {
  const original=song.prompt?.trim()
  const expanded=song.submittedPrompt?.trim() || song.refinedPrompt?.trim()
  if (original) container.append(promptNote('Original prompt',original))
  if (expanded && expanded!==original) container.append(promptNote('Expanded prompt',expanded))
}

const creationTime=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
function created(container,song) {
  if (typeof song.createdAt!=='string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(song.createdAt)) return
  const date=new Date(song.createdAt)
  const day=song.createdAt.slice(0,10)
  if (!Number.isFinite(date.getTime()) || !new Date(day+'T00:00:00Z').toISOString().startsWith(day)) return
  const line=element('time','Created '+creationTime.format(date))
  line.dateTime=song.createdAt
  line.id='created'
  container.append(line)
}

function playerDetails(song) {
  const body=$('#songBody')
  body.dataset.playing=song.id
  body.replaceChildren()
  created(body,song)
  generation(body,song.id,ownerRequest)
  prompts(body,song)
  const metadata=[indexSong(song).tags.genre[0],Number.isFinite(song.seconds) && timeText(song.seconds),
    Number.isFinite(song.cost) && (song.estimated ? 'Estimated ' : '')+number.format(song.cost)+' credits']
  body.append(element('h2',shortTitle(song)))
  if (metadata.some(Boolean)) body.append(element('small',metadata.filter(Boolean).join(' · ')))
}
$('#songInfo').onclick=()=>{
  if (!active?.id || !sessionId || $('#sheet').open) return
  playerDetails(active)
  views.open('info')
}

function details(song,tags) {
  const body=$('#songBody')
  if (body.dataset.song!==song.id) {
    body.dataset.song=song.id
    body.innerHTML='<div class="summary"><div id="detailArt"></div><div><h2 id="sheetHeading"></h2><p id="length"></p><p id="sound"></p></div></div>'+
      '<div class="row"><div id="ratings"></div><div id="links"></div></div><p id="sheetError" role="alert"></p>'
    $('#sheetHeading').textContent=song.title
    $('#length').textContent=timeText(song.seconds)
    $('#sound').textContent=[tags.genre[0],...tags.mood.slice(0,2)].filter(Boolean).join(' · ')
    const info=element('details')
    info.innerHTML='<summary>Details</summary>'
    created(body,song)
    generation(body,song.id,ownerRequest)
    info.append(element('p'))
    info.lastElementChild.id='cost'
    if (song.refineFailed) info.append(element('p','Saved without enhancement.','warning'))
    if (fallbackMessage(song)) info.append(element('p',fallbackMessage(song),'warning'))
    prompts(info,song)
    if (song.reusable) body.append(reuseOptions(song))
    body.append(info)
  }
  $('#detailArt').replaceChildren(thumbnail(song))
  $('#cost').textContent=Number.isFinite(song.cost)
    ? (song.estimated ? 'Estimated ' : '')+number.format(song.cost)+' credits' : song.costPending ? 'Cost pending' : 'Cost unavailable'
  showVotes($('#ratings'),song)
  sharing($('#links'),song)
}

function libraryEntry(song) {
  const li=element('li','','track')
  li.id='saved-'+song.id
  li.dataset.id=song.id
  li.dataset.duration=timeText(song.seconds)
  const playNow=element('button','','playSong')
  icon(playNow,'play')
  playNow.setAttribute('aria-label','Play '+shortTitle(song))
  // Opt-in device comparison. Use Chrome's player in this tab with the same
  // authenticated media endpoint. No publishing, upload or persisted setting.
  playNow.onclick=()=>{
    if (location.search==='?audio-check') location.assign('/songs/'+song.id+'/audio')
    else {
      views.close()
      if (active?.id===song.id) {
        if (!playing()) play()
      } else {
        const at=queue.findIndex(track=>track.id===song.id)
        if (at>=0) queue.splice(at,1)
        advance({...song,ready:true},false,true,'library')
      }
    }
  }
  const info=element('button','','trackInfo')
  info.append(element('b',shortTitle(song)),element('span','','sound'),element('small',timeText(song.seconds)))
  info.setAttribute('aria-label','Song details for '+shortTitle(song))
  info.onclick=()=>{
    details(song,catalog.get(song.id).index.tags)
    views.open('song',info)
  }
  li.append(playNow,info,addControl(song,li))
  return li
}

function applySong(update,batch=false) {
  for (const track of [active,...queue,...played]) {
    if (track?.id===update.id) Object.assign(track,update)
  }
  if ($('#songBody').dataset.playing===update.id && active?.id===update.id && !$('#songBody .generation[open]')) playerDetails(active)
  const old=catalog.get(update.id)
  const song=Object.assign(old?.song || {},update)
  const version=JSON.stringify([song.cover,song.coverPending,song.public,song.rating,song.cost,song.estimated,song.costPending,song.available])
  if (old?.entry.dataset.version===version && !old.entry.dataset.broken) return
  const index=indexSong(song)
  const entry=old?.entry || libraryEntry(song)
  catalog.set(song.id,{entry,index,song})
  entry.dataset.version=version
  entry.hidden=!matches(index,search.value,selections())
  entry.toggleAttribute('data-pending',Boolean(song.coverPending))
  const playNow=entry.querySelector('.playSong')
  if (playNow.dataset.cover!==String(song.cover) || entry.dataset.broken) {
    delete entry.dataset.broken
    playNow.dataset.cover=String(song.cover)
    playNow.querySelector('.thumb')?.remove()
    playNow.prepend(thumbnail(song))
  }
  entry.querySelector('.sound').textContent=[index.tags.genre[0],index.tags.mood[0]].filter(Boolean).join(' · ')
  if (!old) pickList.append(entry)
  if ($('#songBody').dataset.song===song.id) details(song,index.tags)
  if (!batch) {
    filterLibrary(true)
    if (!old && !$('#picker').hidden) sortPicker($('#recommended').getAttribute('aria-pressed')==='true',false)
  }
}

async function refreshLibrary(attempt=0) {
  const version = ++libraryVersion, sharingAtRead=visibilityVersion
  clearTimeout(libraryTimer)
  $('#refresh').setAttribute('aria-busy','true')
  try {
    const result = await ownerRequest('/library')
    if (!result || version !== libraryVersion) return
    const {songs} = result
    const count=catalog.size
    catalogError=false
    taste.sync(result.learning)
    starters=result.palette
    starterBase=result.starterBase
    starterEpoch=result.learning?.epoch
    build.palette(guided(starters,taste.state,period()))
    for (const song of [...songs].reverse()) {
      const pending=sharingPending.get(song.id)
      if (pending?.busy || (sharingAtRead!==visibilityVersion && catalog.has(song.id))) delete song.public
      else if (pending?.unknown && typeof song.public==='boolean') sharingPending.delete(song.id)
      applySong(song,true)
      if (pending?.unknown) refreshSharing(song.id)
    }
    filterLibrary(true)
    if (count!==catalog.size && !$('#picker').hidden) sortPicker($('#recommended').getAttribute('aria-pressed')==='true',count===0)
    const nextCheck = songs.reduce((delay,song)=>Math.min(delay,
      song.coverPending ? 2500 : song.checkAfter ?? Infinity),Infinity)
    if (!document.hidden && Number.isFinite(nextCheck)) libraryTimer = setTimeout(refreshLibrary,nextCheck)
    render()
  } catch {
    if (sessionId && version === libraryVersion) {
      catalogError=true
      filterLibrary()
      const delay=[1000,2500,5000,10000][attempt]
      if (!document.hidden && delay && $('#pickList [data-pending]')) {
        libraryTimer=setTimeout(()=>refreshLibrary(attempt+1),delay)
      }
    }
  } finally {
    if (version===libraryVersion) $('#refresh').removeAttribute('aria-busy')
  }
}
function recoverLibrary() {
  for (const row of document.querySelectorAll('ol li[data-broken],#return[data-broken]')) {
    delete row.dataset.broken
    delete row.dataset.art
    delete row.dataset.version
  }
  art.resume()
  refreshLibrary()
}
$('#refresh').onclick = () => {
  recoverLibrary()
  refreshCredits()
}
