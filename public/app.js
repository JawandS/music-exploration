import { gallery } from './art.js'
const art = gallery()
const $ = selector => document.querySelector(selector)

// Draw a print of the sunset in concentric grooves.
function sunset() {
  const ctx = $('#player canvas').getContext('2d')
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
$('#sleeve').getContext('2d').drawImage($('#player canvas'),0,0)

const theme = document.documentElement
const systemDark = matchMedia('(prefers-color-scheme: dark)')
try {
  const preferred = localStorage.getItem('theme')
  if (preferred) theme.dataset.mode = preferred
} catch {}
$('#theme').onclick = () => {
  const mode = theme.dataset.mode || (systemDark.matches ? 'dark' : 'light')
  theme.dataset.mode = mode === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem('theme',theme.dataset.mode) } catch {}
}

const queue = []
const queueRows = new WeakMap()
const timeText = value => Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2,'0')
const wait = ms => new Promise(resolve => setTimeout(resolve,ms))
const number = new Intl.NumberFormat(undefined,{maximumFractionDigits:2})
let openai = false
let libraryTimer, libraryVersion = 0, creditsVersion = 0

const audio = new Audio()
let sessionId = null, checking = true, active, generating = false
const playing = () => !audio.paused
const notice = text => $(sessionId ? '#notice' : '#error').textContent = text

function duration() {
  return Number($('#duration').value === 'custom' ? $('#seconds').value : $('#duration').value)
}

function controls() {
  const time = audio.currentTime
  const loaded = Number.isFinite(audio.duration)
  const length = loaded ? audio.duration : active?.seconds || Math.min(600,Math.max(3,duration() || 30))
  $('#seek').disabled = !active?.ready || !loaded
  $('#seek').max = length
  $('#seek').value = time
  $('#seek').setAttribute('aria-valuetext',timeText(time) + ' of ' + timeText(length))
  $('output').textContent = timeText(time)
  $('#total').textContent = timeText(length)
  $('#play').disabled = !active?.ready
  $('#skip').disabled = !active
  $('#play').setAttribute('aria-label', playing() ? 'Pause' : 'Play')
  $('#icon').setAttribute('d', playing() ? 'M4 2H8V18H4ZM12 2H16V18H12Z' : 'M4 2L18 10L4 18Z')
  const status = !active ? (queue.length ? queueStatus(queue[0]) : 'Station idle')
    : active.blocked ? 'Tap Play to listen' : playing() ? 'On air' : 'Ready to play'
  const label = active?.refineFailed ? status + ' · Original used' : status
  if ($('#state').textContent !== label) $('#state').textContent = label
}

function queueStatus(track) {
  if (track.ready) return 'Ready'
  if (track === pausedJob) return 'Check status'
  if (track.reconnecting) return 'Reconnecting…'
  return track.pending ? 'Composing…' : 'Waiting'
}

function render() {
  controls()
  $('#title').textContent = active?.title || (queue.length ? 'Up next' : 'Your airwaves.')
  showVotes($('#vote'),active)
  sharing($('#visibility'),active)
  if (sessionId) art.update(active)
  updateMedia()
  const library = $('#library')
  const top = library.getBoundingClientRect().top
  $('#count').textContent = queue.length
  $('#empty').hidden = !!queue.length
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
    const title = track.title || track.prompt
    li.querySelector('span').textContent = title
    li.querySelector('small').textContent = queueStatus(track) + ' · ' + timeText(track.seconds)
    for (const button of li.querySelectorAll('button')) {
      button.setAttribute('aria-label',button.dataset.label + ' ' + title + ', position ' + (index+1))
      const target = index + Number(button.dataset.offset)
      button.disabled = target < 0 || target >= queue.length
    }
    return li
  })
  const kept = new Set(rows)
  for (const row of [...list.children]) if (!kept.has(row)) row.remove()
  rows.forEach((row,index)=>{
    if (list.children[index] !== row) list.insertBefore(row,list.children[index] || null)
  })
  if (sessionId && top < innerHeight && $('#upnext').getBoundingClientRect().top < 0) {
    window.scrollBy(0,library.getBoundingClientRect().top-top)
  }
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
  const actions = element('div','','order')
  for (const [action,label,icon,offset] of [['up','Move up','↑',-1],['down','Move down','↓',1],['remove','Remove','×',0]]) {
    const button = element('button',icon,action)
    button.dataset.label = label
    button.dataset.offset = offset
    button.onclick = () => {
      const at = queue.indexOf(track)
      if (at < 0) return
      queue.splice(at,1)
      if (offset) queue.splice(at+offset,0,track)
      else dispose(track)
      $('#queueStatus').textContent = offset ? 'Moved to position ' + (at+offset+1)
        : track.pending ? 'Removed from playback. Generation continues and credits may apply.' : 'Removed from queue.'
      playFrontOrRender()
      const target = $('ol').children[Math.min(at+offset,queue.length-1)]
      const next = target?.querySelector('.'+action+':enabled') || target?.querySelector('button:enabled') || $('#add')
      next.focus({preventScroll:true})
    }
    actions.append(button)
  }
  li.append(text,actions)
  return li
}

// Pending work remains in Up next. Only a playable front row can leave it.
function playFrontOrRender() {
  if (!active && queue[0]?.ready) advance()
  else render()
}

function dispose(track) {
  if (track?.pending) notice('Already submitted to ElevenLabs. Credits may still apply.')
}

async function play() {
  const track = active
  if (!track?.ready) return
  track.blocked = false
  try { await audio.play() }
  catch {
    if (track === active) {
      track.blocked = true
      notice('Tap Play to listen, or skip this song.')
    }
  }
  controls()
}

function advance(next = queue[0]?.ready ? queue.shift() : undefined) {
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
    error.status = result.status
    error.gateway = result.status >= 500 && details?.failed !== true
    throw error
  }
  return result
}

let pausedJob, savedDraft, interruptedView
const job = $('#job')
function showJob(text, failed = false) {
  $('#jobStatus').textContent = text
  job.hidden = !text
  job.toggleAttribute('data-failed',failed)
  $('#creative').hidden = Boolean(text) || !openai
  $('#add').textContent = failed ? (pausedJob ? 'Check status below' : 'Failed · Generate draft')
    : !text || $('#prompt').value ? 'Generate & queue' : text.startsWith('Saved') ? 'Saved to library' : 'Generating…'
}

$('#prompt').oninput = () => {
  if (!pausedJob) $('#add').textContent = 'Generate & queue'
}

function draft() {
  return {prompt:$('#prompt').value.trim(), seconds:duration(),
    durationChoice:$('#duration').value}
}

function fillDraft(track) {
  $('#prompt').value = track.prompt
  $('#duration').value = track.durationChoice
  $('#seconds').value = track.seconds
  $('#duration').onchange()
}

$('#restoreRequest').onclick = () => {
  const current = draft()
  fillDraft(savedDraft)
  $('#prompt').oninput()
  savedDraft = current
  $('#restoreRequest').textContent = 'Swap requests'
  $('#prompt').focus()
}

function pendingText(track, action) {
  const count = queue.filter(item => !item.ready && item !== track).length
  return action + ' · ' + timeText(track.seconds) + (count ? ' · ' + count + ' queued' : '')
}

const fallback = 'Refinement unavailable. The original request was used.'
async function jobResponse(track, session, checkOnly, epoch) {
  let interrupted = 0
  let submit = !checkOnly
  while (sessionId === session && epoch === revision) {
    const {prompt,seconds,requestId} = track
    try {
      const response = submit ? await api('/song',{prompt,seconds,requestId})
        : await api('/jobs/' + requestId)
      if (response.status !== 202) return await response.json()
      if ((await response.json()).refineFailed && sessionId === session && epoch === revision) $('#fallback').textContent = fallback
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
    showJob(pendingText(track,interrupted ? 'Reconnecting…' : 'In progress…'))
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
  showJob(pendingText(track,checkOnly ? 'Checking status…' : 'Submitting…'))
  render()
  try {
    const song = await jobResponse(track, originalSession, checkOnly, epoch)
    if (revision !== epoch || sessionId !== originalSession) return
    if (song.refineFailed) $('#fallback').textContent = fallback
    showJob('Saved to your library · ' + song.title)
    applySong(song)
    Object.assign(track,song,{ready:true})
  } catch (error) {
    if (revision !== epoch || sessionId !== originalSession) return
    if (error.status === 401) {
      resetStation()
      notice('Station locked. Unlock again to continue.')
      return
    }
    if (error.refineFailed) $('#fallback').textContent = fallback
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
  render()
  if (generating || !$('#resume').hidden) {
    showJob($('#resume').hidden ? 'Queued · Waiting for the current request.' : 'Queued · Resume generation when ready.')
  }
  if ($('#resume').hidden) generate()
}
$('#play').onclick = () => {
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
$('#skip').onclick = audio.onended = () => advance()
const media = navigator.mediaSession
let metadataKey
function updateMedia() {
  if (!media) return
  const song = sessionId && active?.ready ? active : null
  const key = song ? song.id + song.cover : ''
  if (key === metadataKey) return
  metadataKey = key
  if (window.MediaMetadata) media.metadata = song ? new MediaMetadata({
    title:song.title,artist:'Afterglow',
    artwork:song.cover ? [{src:location.origin+'/songs/'+song.id+'/cover',type:'image/jpeg'}] : []
  }) : null
  const seek = seconds => {
    if (Number.isFinite(audio.duration) && Number.isFinite(seconds)) audio.currentTime = Math.max(0,Math.min(seconds,audio.duration))
  }
  const handlers = {
    play:()=>play(),pause:()=>audio.pause(),nexttrack:()=>advance(),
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
audio.onerror = () => {
  if (active?.id) notice('Audio unavailable. Try replaying from your library or skip this song.')
}
audio.onpause = audio.onplaying = syncMedia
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
  $('#access').hidden = !id
  $('#access').disabled = false
  $('#access').textContent = 'Lock'
  $('#access').setAttribute('aria-label','Lock station')
  $('#login').hidden = Boolean(id) || !configured
  $('#gateMessage').textContent = configured === null ? 'Refresh to check station access.' : configured
    ? 'Unlock to play your library and create original songs.'
    : 'Station setup is incomplete. The owner needs to configure the station password and ElevenLabs access.'
  $('#prompt').disabled = !id
  openai = Boolean(id && ai)
  $('#creative').hidden = $('#suggest').hidden = !openai
  $('#noAI').hidden = !id || openai
  $('#library').hidden = $('#credits').hidden = !id
  $('#suggest').disabled = false
  $('#suggest').textContent = 'Suggest ideas'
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
  $('#fallback').textContent = $('#queueStatus').textContent = ''
  changing.clear()
  art.clear()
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

$('#access').onclick = async () => {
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
    $('#access').hidden = false
    $('#access').textContent = 'Retry lock'
    $('#access').setAttribute('aria-label','Retry lock')
    $('#access').disabled = false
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
  finally { loginRequest = null; submit.disabled = false; submit.textContent = 'Unlock station' }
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
  button.textContent = 'Thinking…'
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
      button.textContent = 'Suggest ideas'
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
  $('#credits').textContent = Number.isFinite(value) ? number.format(value) + ' ElevenLabs credits left' : 'Credit balance unavailable'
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
    for (const vote of ['like','dislike']) {
      const button = element('button')
      const label = vote === 'like' ? 'Like' : 'Dislike'
      button.type = 'button'
      button.setAttribute('aria-label',label + ' ' + song.title)
      button.title = label
      button.value = vote
      button.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 10h4v11H3zM7 11l4-5 1-4q4 0 3 4l-1 4h6q2 0 1.5 2L19 20q-.4 1-2 1H7"/></svg>'
      if (vote === 'dislike') button.querySelector('svg').setAttribute('transform','rotate(180)')
      button.onclick = () => updateSong(song,'/rate',{rating:button.getAttribute('aria-pressed') === 'true' ? null : vote})
      votes.append(button)
    }
    container.replaceChildren(votes)
  }
  for (const button of container.querySelectorAll('button')) {
    button.setAttribute('aria-pressed',String(song.rating === button.value))
  }
}

const changing = new Set()
async function updateSong(song,path,change) {
  if (changing.has(song.id)) return
  changing.add(song.id)
  $('#playerAlert').textContent = ''
  const owner = sessionId, epoch = revision
  try {
    const updated = await ownerRequest(path,{id:song.id,...change})
    if (!updated) return
    applySong(updated)
    render()
    refreshLibrary()
  } catch (error) {
    const alert = $('#playerAlert')
    const line = document.getElementById('saved-'+song.id)?.querySelector('.track small')
    const message = path==='/share' ? 'Sharing failed' : 'Rating failed'
    if (active?.id === song.id) alert.textContent = message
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
  } finally { if (sessionId === owner && epoch === revision) changing.delete(song.id) }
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
  const version = song.id + song.public
  if (container.dataset.version === version) return
  container.dataset.version = version
  const focused = container.contains(document.activeElement)
  const share = element('button',song.public ? 'Public' : 'Private','share')
  share.setAttribute('role','switch')
  share.setAttribute('aria-checked',String(song.public))
  share.setAttribute('aria-label','Public link for ' + song.title)
  share.title = song.public ? 'Make private' : 'Make public to anyone with the link'
  share.onclick = () => updateSong(song,'/share',{public:!song.public})
  container.replaceChildren(share)
  if (song.public) {
    const url = location.origin + '/s/' + song.id
    const copy = element('button','Copy link','copy')
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(url)
        copy.textContent = 'Copied'
      } catch {
        const link = element('input')
        link.readOnly = true
        link.setAttribute('aria-label','Public song link')
        link.value = url
        copy.replaceWith(link)
        link.focus({preventScroll:true})
        link.select()
      }
    }
    container.append(copy)
  }
  if (focused) share.focus({preventScroll:true})
}

function libraryEntry(song,previousImage) {
  const li = element('li')
  li.id = 'saved-' + song.id
  li.toggleAttribute('data-pending',Boolean(song.coverPending))
  const row = element('div','','track')
  const sleeve = element('canvas')
  sleeve.width = sleeve.height = 104
  sleeve.getContext('2d').drawImage($('.record canvas'),0,0,104,104)
  if (song.cover) {
    const image = previousImage || element('img')
    image.loading = 'lazy'
    image.alt = ''
    image.onerror = () => { li.dataset.broken = 'true'; image.replaceWith(sleeve) }
    if (!previousImage) image.src = '/songs/' + song.id + '/cover'
    row.append(image)
  } else row.append(sleeve)
  const info = element('div',song.title)
  const cost = Number.isFinite(song.cost)
    ? (song.estimated ? 'Estimated ' : '') + number.format(song.cost) + ' credits' : song.costPending ? 'Cost pending' : 'Cost unavailable'
  info.append(element('small',[timeText(song.seconds),cost].join(' · ')))
  const playNow = element('button','Play')
  playNow.setAttribute('aria-label','Play ' + song.title)
  playNow.onclick = () => {
    advance({...song,ready:true})
    $('#player').scrollIntoView({block:'nearest'})
  }
  const votes = element('div')
  showVotes(votes,song)
  const add = element('button','Queue','enqueue')
  add.setAttribute('aria-label','Queue ' + song.title)
  add.onclick = () => {
    const top = add.getBoundingClientRect().top
    const track = {...song,ready:true}
    queue.push(track)
    playFrontOrRender()
    $('#libraryStatus').textContent = (track === active ? 'Now playing ' : 'Queued ') + song.title
    window.scrollBy(0,add.getBoundingClientRect().top-top)
  }
  const visibility = element('div','','visibility')
  sharing(visibility,song)
  if (song.refineFailed) info.append(element('small',fallback,'warning'))
  row.append(info,playNow,add,votes,visibility)
  const details = element('details')
  details.append(element('summary','Song details'),promptNote('Original prompt',song.prompt))
  if (song.refinedPrompt) details.append(promptNote('Refined by OpenAI',song.refinedPrompt))

  if (song.coverPending) details.append(element('p','Creating cover art…'))
  else if (!song.cover) details.append(element('p','No cover available.'))
  li.append(row,details)
  return li
}

function applySong(song) {
  for (const track of [active,...queue]) {
    if (track?.id === song.id) Object.assign(track,song)
  }
  const old = document.getElementById('saved-' + song.id)
  const version = JSON.stringify([song.cover,song.coverPending,song.public,song.rating,song.cost,song.estimated,song.costPending])
  if (old?.dataset.version === version) return
  const entry = libraryEntry(song,old?.querySelector('.track img'))
  entry.dataset.version = version
  if (!old) {
    const first = $('ul').firstElementChild
    const y = first?.getBoundingClientRect().top
    $('ul').prepend(entry)
    if (y < innerHeight && $('#library').getBoundingClientRect().top < 0) window.scrollBy(0,first.getBoundingClientRect().top-y)
  }
  else {
    const focused = document.activeElement
    const shareFocused = focused.matches('.share,.copy') && old.contains(focused)
    const index = [...old.querySelectorAll('button,summary')].indexOf(focused)
    entry.querySelector('details').open = old.querySelector('details').open
    old.replaceWith(entry)
    const replacement = shareFocused ? entry.querySelector('.share') : entry.querySelectorAll('button,summary')[index]
    replacement?.focus({preventScroll:true})
  }
}

async function refreshLibrary() {
  const version = ++libraryVersion
  clearTimeout(libraryTimer)
  try {
    const result = await ownerRequest('/library')
    if (!result || version !== libraryVersion) return
    const {songs} = result
    for (const song of [...songs].reverse()) applySong(song)
    art.update(active,songs)
    if (!songs.length || !$('#libraryStatus').textContent.startsWith('Queued ')) {
      $('#libraryStatus').textContent = songs.length ? '' : 'No recordings yet.'
    }
    const nextCheck = songs.reduce((delay,song)=>Math.min(delay,
      song.coverPending ? 5000 : song.checkAfter ?? Infinity),Infinity)
    if (!document.hidden && Number.isFinite(nextCheck)) libraryTimer = setTimeout(refreshLibrary,nextCheck)
    if (active?.id || queue.length) render()
  } catch {
    if (sessionId && version === libraryVersion) {
      $('#libraryStatus').textContent = 'Library unavailable. Try refreshing.'
      if (!document.hidden && $('#library [data-pending]')) libraryTimer = setTimeout(refreshLibrary,15000)
    }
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
