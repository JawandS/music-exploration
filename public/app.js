import { icon, setupViews, shortTitle } from './ui.js'
import { cleanTags, fields, indexSong, matches, words } from './catalog.js'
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
  const button = $('#theme')
  icon(button,dark ? 'sun' : 'moon')
  button.setAttribute('aria-label',dark ? 'Switch to light mode' : 'Switch to dark mode')
  button.onclick = () => {
    theme.dataset.mode = dark ? 'light' : 'dark'
    try { localStorage.setItem('theme',theme.dataset.mode) } catch {}
    updateThemeButton()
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
const art = playerArt(audio)
let sessionId = null, checking = true, active, generating = false
const playing = () => !audio.paused && !audio.error
const notice = text => $(sessionId ? '#notice' : '#error').textContent = text

function duration() {
  if ($('#duration').value==='dynamic') return 'dynamic'
  return Number($('#duration').value === 'custom' ? $('#seconds').value : $('#duration').value)
}

function controls() {
  const time = audio.currentTime
  const loaded = Number.isFinite(audio.duration)
  const length = loaded ? audio.duration : active?.seconds || 0
  $('#seek').disabled = !active?.ready || !loaded
  $('#seek').max = length
  $('#seek').value = time
  $('#seek').setAttribute('aria-valuetext',timeText(time) + ' of ' + timeText(length))
  $('output').textContent = timeText(time)
  $('#total').textContent = timeText(length)
  $('#play').disabled = !active?.ready
  $('#skip').disabled = !active
  $('#previous').disabled = !played.length
  $('#play').setAttribute('aria-label', playing() ? 'Pause' : 'Play')
  $('#toggle').setAttribute('aria-label',playing() ? 'Pause' : 'Play')
  for (const button of [$('#play'),$('#toggle')]) icon(button,playing() ? 'pause' : 'play')
}

const trackTime = track => track.seconds==='dynamic' ? 'Dynamic' : timeText(track.seconds)

function queueStatus(track) {
  if (track.ready) return 'Ready'
  if (track === pausedJob) return 'Check status'
  if (track.reconnecting) return 'Reconnecting…'
  return track.pending ? 'Composing…' : 'Waiting'
}

function render() {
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
  showVotes($('#vote'),active)
  sharing($('#visibility'),active)
  if (sessionId) art.update(active)
  updateMedia()
  $('#count').textContent = queue.length
  $('#upnext').hidden = !queue.length
  $('#add').disabled = !sessionId || checking || Boolean(pausedJob) || queue.filter(item=>!item.ready).length >= 5
  const focus = document.activeElement
  const list = $('ol')
  const focusIndex = [...list.children].findIndex(row=>row.contains(focus))
  const rows = queue.map((track,index) => {
    let li = queueRows.get(track)
    if (!li) {
      li = createQueueRow(track)
      queueRows.set(track,li)
    }
    const title = track.title ? shortTitle(track) : track.prompt
    const key = track.id+':'+track.cover
    if (li.dataset.art !== key) {
      li.dataset.art = key
      li.querySelector('.thumb').replaceWith(thumbnail(track))
    }
    li.querySelector(':scope > div > span').textContent = title
    li.querySelector('small').textContent = (track.ready ? '' : queueStatus(track)+' · ') + trackTime(track)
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
  syncProgress()
  if (focusIndex >= 0 && (focus.disabled || document.activeElement !== focus)) {
    const row = focus.closest('li')
    const nearest = rows[Math.min(focusIndex,rows.length-1)]
    const target = row?.isConnected ? (focus.disabled ? row.querySelector('.remove') : focus)
      : nearest?.querySelector('.remove') || $('#play:enabled') || $('#prompt')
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
    $('#queueStatus').textContent = track.pending ? 'Removed from playback. Generation continues and credits may apply.' : ''
    playFrontOrRender()
  }
  function move(to) {
    const at = queue.indexOf(track)
    if (at<0 || to<0 || to>=queue.length || at===to) return
    queue.splice(at,1)
    queue.splice(to,0,track)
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
  li.append(handle,thumbnail(track),text,remove)
  return li
}

// Pending work remains in Up next. Only a playable front row can leave it.
function playFrontOrRender() {
  if (!active && queue[0]?.ready) advance()
  else render()
}

function dispose(track) {
  if (track?.pending) notice('Already submitted. Credits may still apply.')
}

function playbackFailure() {
  if (!active) return
  $('#playerAlert').textContent = audio.error ? 'Audio unavailable. Try Play again or skip this song.' : 'Tap Play to listen, or skip this song.'
  syncMedia()
}

async function play() {
  const track = active
  if (!track?.ready) return
  if (audio.error) audio.load()
  try { await audio.play() }
  catch (error) {
    if (track===active && error.name!=='AbortError') playbackFailure()
  }
  controls()
}

function previous() {
  if (!active || !played.length) return
  const focus = document.activeElement===$('#previous')
  queue.unshift(active)
  advance(played.pop(),true)
  if (focus && $('#previous').disabled) $('#play').focus({preventScroll:true})
}

function advance(next = queue[0]?.ready ? queue.shift() : undefined, back=false) {
  if (!back && started && active && sessionId) {
    played.push(active)
    if (played.length>50) played.shift()
  }
  started=false
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  dispose(active)
  active = next
  $('#playerAlert').textContent = ''
  if (active?.id) audio.src = '/songs/' + active.id + '/audio'
  render()
  play()
}

async function api(path, data, signal = AbortSignal.timeout(20000)) {
  const result = await fetch(path, {
    method:data ? 'POST' : 'GET', signal, headers:{'Content-Type':'application/json', 'X-Radio-Session':sessionId || ''},
    body: JSON.stringify(data)
  })
  if (!result.ok) {
    const details = await result.json().catch(() => null)
    const error = new Error(details?.error || 'Station unavailable. Try again later.')
    error.refineFailed = details?.refineFailed
    error.durationFallback = details?.durationFallback
    error.status = result.status
    error.gateway = result.status >= 500 && details?.failed !== true
    throw error
  }
  return result
}

let pausedJob, savedDraft, interruptedView
const job = $('#job')
// Keep progress by the composer only while the pending row is out of view.
let progress = ''
function syncProgress() {
  const pending = queue.filter(item=>!item.ready)
  const row = queueRows.get(progress==='Queued' ? pending.at(-1) : pending[0])
  const pane = $('#listen').getBoundingClientRect()
  const rect = row?.getBoundingClientRect()
  $('#progress').textContent = rect && rect.top>=pane.top && rect.bottom<=pane.bottom ? '' : progress
}
$('#listen').addEventListener('scroll',syncProgress)
new ResizeObserver(syncProgress).observe($('#listen'))
// A short visual viewport can put feedback just below the tapped button.
function revealFeedback() {
  if ($('#listen').hidden) return
  const target = job.hasAttribute('data-failed') ? ($('#resume').hidden ? job : $('#resume')) : $('.balance')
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
$('#prompt').oninput = () => {
  const input = $('#prompt')
  input.style.height='auto'
  input.style.height=input.scrollHeight+'px'
  if (document.activeElement===input) $('.composer').scrollIntoView({block:'nearest'})
}
function draft() {
  return {prompt:$('#prompt').value.trim(), seconds:duration(),
    durationChoice:$('#duration').value}
}

function fillDraft(track) {
  $('#prompt').value = track.prompt
  $('#duration').value = track.durationChoice
  if (track.durationChoice==='custom') $('#seconds').value = track.seconds
  $('#duration').onchange()
  $('#prompt').oninput()
}

$('#restoreRequest').onclick = () => {
  const current = draft()
  fillDraft(savedDraft)
  $('#prompt').oninput()
  savedDraft = current
  $('#restoreRequest').textContent = 'Swap requests'
  $('#prompt').focus()
}

function fallbackMessage(result) {
  if (result.refineFailed) return result.durationFallback ? 'Refinement unavailable. Using your original for 3:00.' : 'Refinement unavailable. Using your original.'
  return result.durationFallback ? 'Duration unavailable. Using 3:00.' : ''
}
async function jobResponse(track, session, checkOnly, epoch) {
  let interrupted = 0
  let submit = !checkOnly
  while (sessionId === session && epoch === revision) {
    const {prompt,seconds,requestId} = track
    try {
      const response = submit ? await api('/song',{prompt,seconds,requestId})
        : await api('/jobs/' + requestId)
      if (response.status !== 202) return await response.json()
      const status = await response.json()
      if (sessionId!==session || epoch!==revision) return
      if (Number.isInteger(status.seconds)) track.seconds=status.seconds
      if (status.title) track.title=status.title
      $('#fallback').textContent=fallbackMessage(status)
      render()
      interrupted = 0
    } catch (error) {
      if (error.status && !error.gateway) throw error
      if (++interrupted > 2) throw new Error('Status unknown')
    }
    if (sessionId !== session || revision !== epoch) return
    if (track.reconnecting !== Boolean(interrupted)) {
      track.reconnecting = Boolean(interrupted)
      render()
    }
    // Only the first attempt may submit. A lost reply always recovers via GET.
    submit = false
    showJob(interrupted ? 'Reconnecting…' : 'Composing · '+trackTime(track))
    await wait(2000)
  }
}

async function generate(checkOnly = false) {
  if (generating || !sessionId || (pausedJob && !checkOnly)) return
  const track = pausedJob || queue.find(item => !item.ready)
  if (!track) return
  const originalSession = sessionId, epoch = revision
  pausedJob = null
  $('#checkJob').hidden = true
  track.reconnecting = false
  generating = track.pending = true
  if (!checkOnly) $('#fallback').textContent = ''
  showJob(checkOnly ? 'Checking status…' : 'Submitting · '+trackTime(track))
  render()
  try {
    const song = await jobResponse(track, originalSession, checkOnly, epoch)
    if (revision !== epoch || sessionId !== originalSession) return
    $('#fallback').textContent=fallbackMessage(song)
    showJob('')
    applySong(song)
    Object.assign(track,song,{ready:true})
  } catch (error) {
    if (revision !== epoch || sessionId !== originalSession) return
    if (error.status === 401) {
      resetStation()
      notice('Station locked. Unlock again to continue.')
      return
    }
    if (fallbackMessage(error)) $('#fallback').textContent=fallbackMessage(error)
    if (!error.status) {
      pausedJob = track
      $('#checkJob').hidden = false
      showJob('Connection lost. Check this request without submitting again.',true)
      return
    }
    showJob(error.status === 409 ? error.message : 'Song failed. ' + error.message,true)
    track.pending = false
    if ($('#prompt').value.trim()) {
      savedDraft = track
      $('#restoreRequest').textContent = 'Swap with failed request'
      $('#restoreRequest').hidden = false
    } else fillDraft(track)
    if (queue.includes(track)) queue.splice(queue.indexOf(track),1)
    // Do not submit more paid jobs after a failure without another owner action.
    if (queue.some(item => !item.ready)) $('#resume').hidden = false
    return
  } finally {
    if (revision === epoch && sessionId === originalSession) {
      generating = false
      track.pending = pausedJob === track
      playFrontOrRender()
      refreshLibrary()
      refreshCredits()
    }
  }
  generate()
}

$('#checkJob').onclick = () => {
  if (pausedJob) generate(true)
}
$('#resume').onclick = () => {
  $('#resume').hidden = true
  notice('')
  generate()
}
let lastSubmission
$('#request').onsubmit = event => {
  event.preventDefault()
  const request = draft()
  if (!sessionId || checking || !request.prompt || queue.filter(item=>!item.ready).length >= 5 || pausedJob) return
  const signature = JSON.stringify(request)
  if (lastSubmission?.signature === signature && performance.now() < lastSubmission.until) return
  lastSubmission = {signature,until:performance.now()+800}
  notice('')
  queue.push({...request,ready:false,requestId:crypto.randomUUID()})
  $('#prompt').value = ''
  $('#prompt').oninput()
  render()
  if (generating || !$('#resume').hidden) {
    showJob('Queued')
  }
  if ($('#resume').hidden) generate()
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
$('#skip').onclick = audio.onended = () => advance()
const media = navigator.mediaSession
let metadataKey
function updateMedia() {
  if (!media) return
  const song = sessionId && active?.ready ? active : null
  const key = song ? song.id + song.cover + Boolean(played.length) : ''
  if (key === metadataKey) return
  metadataKey = key
  if (window.MediaMetadata) media.metadata = song ? new MediaMetadata({
    title:shortTitle(song),artist:'Unheard',
    artwork:song.cover ? [{src:location.origin+'/songs/'+song.id+'/cover',type:'image/jpeg'}] : []
  }) : null
  const seek = seconds => {
    if (Number.isFinite(audio.duration) && Number.isFinite(seconds)) audio.currentTime = Math.max(0,Math.min(seconds,audio.duration))
  }
  const handlers = {
    play:()=>play(),pause:()=>audio.pause(),nexttrack:()=>advance(),
    previoustrack:played.length ? previous : null,
    seekto:event=>seek(event.seekTime),
    seekbackward:event=>seek(audio.currentTime-(event.seekOffset || 10)),
    seekforward:event=>seek(audio.currentTime+(event.seekOffset || 10))
  }
  for (const [action,handler] of Object.entries(handlers)) {
    try { media.setActionHandler(action,song ? handler : null) } catch { /* Optional platform action. */ }
  }
  syncMedia()
}
function syncMedia() {
  controls()
  if (!media) return
  media.playbackState = !sessionId || !active?.ready ? 'none' : playing() ? 'playing' : 'paused'
  if (media.playbackState==='none') media.setPositionState?.()
  else if (Number.isFinite(audio.duration) && audio.duration>0) {
    media.setPositionState?.({duration:audio.duration,position:Math.min(audio.duration,audio.currentTime),playbackRate:1})
  }
}
audio.onloadedmetadata = audio.onseeked = syncMedia
audio.onerror = playbackFailure
audio.onpause = syncMedia
audio.onplaying = () => {
  if (active && playing()) {
    started=true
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
  $('#retryAccess').hidden = $('#login').hidden = true
  $('#gateMessage').textContent = 'Checking station access…'
  $('#prompt').disabled = $('#add').disabled = $('#access').disabled = true
}

function setMode(id, ai = false) {
  $('#retryAccess').hidden = true
  sessionId = id
  checking = false
  $('#gate').hidden = Boolean(id)
  $('#station').hidden = !id
  $('#gear').hidden = !id
  $('#retryLock').hidden = true
  $('#access').disabled = false
  $('#login').hidden = Boolean(id) || !configured
  $('#gateMessage').textContent = configured === null ? 'Refresh to check station access.' : configured
    ? ''
    : 'Station setup is incomplete. The owner needs to configure the station password and ElevenLabs access.'
  $('#prompt').disabled = !id
  const openai = Boolean(id && ai)
  $('#suggest').hidden = !openai
  $('#noAI').hidden = !id || openai
  $('#credits').hidden = !id
  $('#suggest').disabled = false
  $('#suggest').removeAttribute('aria-busy')
  if (id) {
    $('#credits').textContent = 'Checking credits…'
    $('#libraryStatus').textContent = 'Loading songs…'
    refreshCredits()
    refreshLibrary()
  } else {
    clearTimeout(libraryTimer)
    $('#credits').textContent = $('#libraryStatus').textContent = ''
    $('ul').replaceChildren()
  }
  render()
}

function resetStation() {
  revision++
  interruptedView = null
  lastSubmission = null
  played.length=0
  started=false
  $('#fallback').textContent = $('#queueStatus').textContent = ''
  changing.clear()
  sharingPending.clear()
  art.clear()
  views.reset()
  clearCatalog()
  $('#prompt').style.height=''
  $('#duration').value='dynamic'
  $('#duration').onchange()
  libraryVersion++
  creditsVersion++
  savedDraft = pausedJob = null
  $('#restoreRequest').hidden = $('#checkJob').hidden = true
  showJob('')
  notice('')
  generating = false
  queue.splice(0).forEach(dispose)
  $('#resume').hidden = true
  $('#prompt').value = ''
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
          queue.push(...view.queue)
          active = view.active
          if (active?.ready) audio.src = '/songs/' + active.id + '/audio'
          pausedJob = view.pending
          if (pausedJob) {
            $('#checkJob').hidden = false
            showJob('Connection restored. Check the previous request before submitting again.',true)
          } else if (queue.some(item=>!item.ready)) $('#resume').hidden = false
          render()
        }
      }
      else if (sessionId !== session) {
        resetStation()
        setMode(session,openai)
      } else if (sessionId && !document.hidden) {
        recoverLibrary()
      }
      return
    } catch {
      if (current !== revision || check !== lookup) return
      if (initial) $('#gateMessage').textContent = 'Connection interrupted. Checking access again…'
    }
  }
  if (!initial) {
    const view = {session:sessionId,draft:{...draft(),prompt:$('#prompt').value},active,queue:[...queue],
      pending:pausedJob || [active,...queue].find(item=>item?.pending)}
    resetStation()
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
  resetStation()
  waitForAccess()
})
window.addEventListener('pageshow', event => { if (event.persisted) restore(true) })
window.addEventListener('online',revisit)

$('#retryLock').onclick = $('#access').onclick = () => {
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
    $('#retryLock').hidden = false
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

async function ownerRequest(path, data) {
  const owner = sessionId, epoch = revision
  if (!owner) return null
  try {
    const response = await api(path,data,AbortSignal.timeout(40000))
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
  const before = $('#prompt').value
  button.disabled = true
  button.setAttribute('aria-busy','true')
  notice('')
  try {
    const idea = await ownerRequest('/suggest',{})
    if (!idea) return
    if ($('#prompt').value !== before) return notice('Suggestion: ' + idea.prompt)
    $('#prompt').value = idea.prompt
    $('#prompt').oninput()
    $('#prompt').focus()
  } catch (error) { notice(error.message) }
  finally {
    if (revision === epoch) {
      button.disabled = false
      button.removeAttribute('aria-busy')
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
  $('#credits').textContent = Number.isFinite(value) ? number.format(value) + ' credits' : 'Credit balance unavailable'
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
      button.onclick = () => updateSong(song,'/rate',{rating:button.getAttribute('aria-pressed') === 'true' ? null : vote})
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
const sharingPending = new Set()
function refreshSharing(id) {
  const item=catalog.get(id)
  if (!item) return
  if (active?.id===id) sharing($('#visibility'),item.song)
  if ($('#songBody').dataset.song===id) sharing($('#links'),item.song)
}
async function updateSong(song,path,change) {
  if (changing.has(song.id)) return
  changing.add(song.id)
  if (path==='/share') {
    sharingPending.add(song.id)
    refreshSharing(song.id)
  }
  if ($('#songBody').dataset.song===song.id) $('#sheetError').textContent=''
  $('#playerAlert').textContent = ''
  const owner = sessionId, epoch = revision
  try {
    const updated = await ownerRequest(path,{id:song.id,...change})
    if (!updated) return
    sharingPending.delete(song.id)
    applySong(updated)
    render()
    refreshLibrary()
  } catch (error) {
    const alert = $('#playerAlert')
    const line = document.getElementById('saved-'+song.id)?.querySelector('.sound')
    const message = path==='/share' ? 'Sharing failed' : 'Rating failed'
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
      sharingPending.delete(song.id)
      refreshSharing(song.id)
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
  const pending=sharingPending.has(song.id)
  const version = song.id + song.public + pending
  if (container.dataset.version === version) return
  container.dataset.version = version
  const focused = container.contains(document.activeElement)
  const share = element('button','','share')
  icon(share,song.public ? 'globe' : 'lock')
  share.setAttribute('role','switch')
  share.setAttribute('aria-checked',String(song.public))
  share.setAttribute('aria-label',(song.public ? 'Make private' : 'Make public to anyone with the link')+' · '+shortTitle(song))
  share.title = song.public ? 'Make private' : 'Make public to anyone with the link'
  share.onclick = () => updateSong(song,'/share',{public:!song.public})
  container.replaceChildren(share)
  const copy=element('button','','copy')
  const label='Copy public link for '+shortTitle(song)
  copy.disabled=pending || !song.public
  copy.title=pending ? 'Updating visibility' : song.public ? 'Copy link' : 'Unavailable for private songs'
  copy.setAttribute('aria-label',copy.disabled ? 'Copy link · '+copy.title : label)
  icon(copy,'copy')
  container.append(copy)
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

const catalog = new Map()
const search = $('#search')
const selections = () => ({genre:$('#genre').value,mood:$('#mood').value,favorites:$('#favorites').checked})

function filterLibrary(rebuild=false) {
  const filters = selections()
  const query = search.value
  const filtered = Boolean(query.trim() || filters.genre || filters.mood || filters.favorites)
  let count=0
  for (const {entry,index} of catalog.values()) {
    entry.hidden = !matches(index,query,filters)
    if (!entry.hidden) count++
  }
  if (rebuild) for (const field of fields) {
    const select = $('#'+field)
    const options = new Map()
    for (const {index} of catalog.values()) for (const label of index.tags[field]) options.set(words(label),label)
    // Retain an active filter even if a tag edit removed its last result.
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
  $('#resetFilters').hidden = !filtered || !!count
  $('#clearSearch').hidden = !query
  $('#libraryStatus').textContent = !catalog.size ? 'No recordings yet.' : !count ? 'No matches.' : ''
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
  $('#added').textContent=''
  $('#clearSearch').hidden=$('#resetFilters').hidden=true
  for (const field of fields) {
    const select = $('#'+field)
    select.replaceChildren()
    delete select.dataset.key
  }
  $('#refresh').removeAttribute('aria-busy')
}

function tagEditor(song,tags) {
  const form = element('form','','tags')
  form.dataset.version=String(song.tagVersion ?? 0)
  const status = element('p')
  status.setAttribute('role','status')
  form.autocomplete = 'off'
  form.append(element('p','Private tags · Separate with commas'))
  for (const field of fields) {
    const label = element('label',field==='genre' ? 'Genres' : 'Moods')
    const input = element('input')
    input.name = field
    input.value = tags[field].join(', ')
    input.maxLength = 270
    input.spellcheck = false
    label.append(input)
    form.append(label)
  }
  const save = element('button','Save tags')
  const infer = element('button','Use suggested tags')
  infer.type = 'button'
  const latest = element('button','Load latest tags')
  latest.type = 'button'
  latest.hidden = true
  latest.onclick = () => {
    const current = catalog.get(song.id)
    form.replaceWith(tagEditor(current.song,current.index.tags))
    $('#songBody .tags input').focus({preventScroll:true})
  }
  form.oninput = () => { form.dataset.dirty='true'; status.textContent='' }
  form.onsubmit = event => {
    event.preventDefault()
    try {
      const values = Object.fromEntries(fields.map(field=>[field,form.elements[field].value.split(',').map(value=>value.trim()).filter(Boolean)]))
      persist(cleanTags(values))
    } catch (error) { status.textContent=error.message }
  }
  infer.onclick = () => persist(null)
  async function persist(tags) {
    if (save.disabled) return
    const epoch = revision
    const focused = document.activeElement
    form.dataset.dirty='true'
    save.disabled = infer.disabled = true
    for (const input of form.querySelectorAll('input')) input.readOnly = true
    status.textContent = 'Saving…'
    try {
      const updated = await ownerRequest('/tags',{id:song.id,version:song.tagVersion ?? 0,tags})
      if (!updated) return
      delete form.dataset.dirty
      applySong(updated)
      filterLibrary(true)
      if ($('#songBody').dataset.song===song.id) {
        $('#songBody .tags p[role=status]').textContent = 'Tags saved.'
        if (form.contains(focused) && !form.isConnected && document.activeElement===document.body)
          $('#songBody .tags button').focus({preventScroll:true})
      }
      refreshLibrary()
    } catch(error) {
      if (epoch !== revision) return
      status.textContent = error.message
      if (error.status===409) {
        await refreshLibrary()
        latest.hidden = false
      }
    } finally {
      save.disabled = infer.disabled = false
      for (const input of form.querySelectorAll('input')) input.readOnly = false
    }
  }
  form.append(save,infer,status,latest)
  return form
}

function thumbnail(song) {
  const box = element('span','','thumb')
  const canvas = element('canvas')
  canvas.width=canvas.height=112
  canvas.getContext('2d').drawImage($('#sleeve'),0,0,112,112)
  box.append(canvas)
  if (song.cover) {
    const image = element('img')
    image.alt=''
    image.loading='lazy'
    image.onerror=()=>{
      const entry=box.closest('li')
      if (entry) entry.dataset.broken='true'
      image.remove()
    }
    image.src='/songs/'+song.id+'/cover'
    box.append(image)
  }
  return box
}

// Refresh changing fields in place. Keep the editor and disclosure state intact.
function details(song,tags) {
  const body=$('#songBody')
  if (body.dataset.song!==song.id) {
    body.dataset.song=song.id
    body.innerHTML='<div class="summary"><div id="detailArt"></div><div><h2 id="sheetHeading"></h2><p id="date"></p><p id="cost"></p></div></div>'+
      '<button class="enqueue">Add to queue</button><div class="row"><div id="ratings"></div><div id="links"></div></div><p id="sheetError" role="alert"></p>'
    $('#sheetHeading').textContent=song.title
    $('.enqueue').onclick=()=>{
      const row=catalog.get(song.id).entry
      const more=row.querySelector('.more')
      queue.push({...song,ready:true})
      playFrontOrRender()
      views.close()
      $('#added').textContent='Added to queue · '+shortTitle(song)
      icon(more,'check')
      clearTimeout(more.feedback)
      more.feedback=setTimeout(()=>icon(more,'more'),1200)
    }
    const date=song.createdAt && new Date(song.createdAt)
    $('#date').textContent=timeText(song.seconds)+(date && Number.isFinite(date.getTime()) ? ' · '+date.toLocaleDateString() : '')
    if (fallbackMessage(song)) body.append(element('p',fallbackMessage(song),'warning'))
    body.append(tagEditor(song,tags),promptNote('Original prompt',song.prompt))
    if (song.refinedPrompt) {
      const refined=element('details')
      refined.append(element('summary','Refined prompt'),element('p',song.refinedPrompt))
      body.append(refined)
    }
  }
  $('#detailArt').replaceChildren(thumbnail(song))
  $('#cost').textContent=Number.isFinite(song.cost)
    ? (song.estimated ? 'Estimated ' : '')+number.format(song.cost)+' credits' : song.costPending ? 'Cost pending' : 'Cost unavailable'
  showVotes($('#ratings'),song)
  sharing($('#links'),song)
  const editor=body.querySelector('.tags')
  if (!editor.dataset.dirty && editor.dataset.version!==String(song.tagVersion ?? 0)) {
    const focus=document.activeElement
    const input=editor.contains(focus) && focus.name
    const replacement=tagEditor(song,tags)
    editor.replaceWith(replacement)
    if (input) replacement.elements[input].focus({preventScroll:true})
  }
}

function libraryEntry(song) {
  const li=element('li','','track')
  li.id='saved-'+song.id
  const playNow=element('button','','playSong')
  icon(playNow,'play')
  playNow.setAttribute('aria-label','Play '+shortTitle(song))
  // Opt-in device comparison. Use Chrome's player in this tab with the same
  // authenticated media endpoint. No publishing, upload or persisted setting.
  playNow.onclick=()=>{
    if (location.search==='?audio-check') location.assign('/songs/'+song.id+'/audio')
    else advance({...song,ready:true})
  }
  const info=element('button','','trackInfo')
  info.append(element('b',shortTitle(song)),element('span','','sound'),element('small',timeText(song.seconds)))
  info.setAttribute('aria-label','Song details for '+shortTitle(song))
  const more=element('button','','more')
  more.setAttribute('aria-label','More actions for '+shortTitle(song))
  icon(more,'more')
  info.onclick=more.onclick=()=>{
    details(song,catalog.get(song.id).index.tags)
    views.open(song)
  }
  li.append(playNow,info,more)
  return li
}

function applySong(update,batch=false) {
  for (const track of [active,...queue,...played]) {
    if (track?.id===update.id) Object.assign(track,update)
  }
  const old=catalog.get(update.id)
  const song=Object.assign(old?.song || {},update)
  const version=JSON.stringify([song.cover,song.coverPending,song.public,song.rating,song.cost,song.estimated,song.costPending,song.tagVersion])
  if (old?.entry.dataset.version===version) return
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
  if (!old) {
    const pane=$('#library')
    const top=pane.scrollTop
    $('ul').prepend(entry)
    if (top>0) pane.scrollTop=top+entry.offsetHeight
  }
  if ($('#songBody').dataset.song===song.id) details(song,index.tags)
  if (!batch) filterLibrary(true)
}

async function refreshLibrary() {
  const version = ++libraryVersion
  clearTimeout(libraryTimer)
  $('#refresh').setAttribute('aria-busy','true')
  try {
    const result = await ownerRequest('/library')
    if (!result || version !== libraryVersion) return
    const {songs} = result
    for (const song of [...songs].reverse()) applySong(song,true)
    filterLibrary(true)
    const nextCheck = songs.reduce((delay,song)=>Math.min(delay,
      song.coverPending ? 5000 : song.checkAfter ?? Infinity),Infinity)
    if (!document.hidden && Number.isFinite(nextCheck)) libraryTimer = setTimeout(refreshLibrary,nextCheck)
    if (active?.id || queue.length) render()
  } catch {
    if (sessionId && version === libraryVersion) {
      $('#libraryStatus').textContent = 'Library unavailable. Try refreshing.'
      if (!document.hidden && $('#library [data-pending]')) libraryTimer = setTimeout(refreshLibrary,15000)
    }
  } finally {
    if (version===libraryVersion) $('#refresh').removeAttribute('aria-busy')
  }
}
function recoverLibrary() {
  for (const row of document.querySelectorAll('ul li[data-broken]')) delete row.dataset.version
  art.resume()
  refreshLibrary()
}
$('#refresh').onclick = () => {
  recoverLibrary()
  refreshCredits()
}
