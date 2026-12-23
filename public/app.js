const $ = selector => document.querySelector(selector)

// Draw a print of the sunset in concentric grooves.
function sunset() {
  const ctx = $('canvas').getContext('2d')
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

const queue = []
const audio = new Audio()
let sessionId = null, checking = true, active, generating = false, demoTime = 0, demoPlaying = false
const playing = () => sessionId ? !audio.paused : demoPlaying
const notice = text => $('#notice').textContent = text

function controls() {
  const time = sessionId ? audio.currentTime : demoTime
  $('progress').value = time
  $('output').textContent = '0:' + String(Math.floor(time)).padStart(2,'0')
  $('#play').disabled = !active?.ready
  $('#skip').disabled = !active
  $('#play').setAttribute('aria-label', playing() ? 'Pause' : 'Play')
  $('#icon').setAttribute('d', playing() ? 'M4 2H8V18H4ZM12 2H16V18H12Z' : 'M4 2L18 10L4 18Z')
  $('#state').textContent = !active ? 'Station idle' : !active.ready ? (active.pending ? 'Composing…' : 'Waiting') : !sessionId ? 'Silent demo' : playing() ? 'On air' : 'Ready to play'
}

function render() {
  controls()
  $('#title').textContent = active?.prompt || 'Your airwaves.'
  $('#count').textContent = queue.length
  $('#empty').hidden = !!queue.length
  $('#add').disabled = checking || queue.length >= 5
  $('ol').replaceChildren(...queue.map(track => {
    const li = document.createElement('li')
    const text = document.createElement('div')
    text.textContent = track.prompt
    const status = document.createElement('span')
    status.textContent = track.ready ? 'Ready' : track.pending ? 'Composing…' : 'Waiting'
    text.append(status)
    const remove = document.createElement('button')
    remove.textContent = '×'
    remove.setAttribute('aria-label','Remove ' + track.prompt)
    remove.onclick = () => {
      queue.splice(queue.indexOf(track),1)
      dispose(track)
      render()
    }
    li.append(text,remove)
    return li
  }))
}

function dispose(track) {
  if (track?.url) URL.revokeObjectURL(track.url)
  if (track?.pending) notice('Already submitted to ElevenLabs. Credits may still apply.')
}

async function play() {
  const track = active
  if (!track?.ready) return
  if (!sessionId) demoPlaying = true
  else {
    try { await audio.play() }
    catch { if (track === active) notice('Tap play to start audio. If playback fails, skip this track.') }
  }
  controls()
}

function advance() {
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  dispose(active)
  active = queue.shift()
  demoPlaying = false
  demoTime = 0
  if (active?.url) audio.src = active.url
  render()
  play()
}

async function post(path, data, signal) {
  const result = await fetch(path, {
    method:'POST', signal, headers:{'Content-Type':'application/json', 'X-Radio-Session':sessionId || ''},
    body: JSON.stringify(data)
  })
  if (!result.ok) {
    const error = new Error((await result.json()).error)
    error.status = result.status
    throw error
  }
  return result
}

async function generate() {
  if (generating || !sessionId) return
  const track = [active,...queue].find(item => item && !item.ready)
  if (!track) return
  const originalSession = sessionId
  generating = track.pending = true
  render()
  try {
    const response = await post('/song',{prompt:track.prompt})
    const blob = await response.blob()
    if (sessionId !== originalSession) return
    if (track === active || queue.includes(track)) {
      track.url = URL.createObjectURL(blob)
      track.ready = true
      if (track === active) {
        audio.src = track.url
        play()
      }
    }
  } catch (error) {
    if (sessionId !== originalSession) return
    if (error.status === 401) {
      resetStation()
      notice('Station locked. Unlock again to continue.')
      return
    }
    notice(error.message || 'Request failed. Check credits before retrying.')
    track.pending = false
    if (!$('#prompt').value) $('#prompt').value = track.prompt
    if (track === active) advance()
    else if (queue.includes(track)) queue.splice(queue.indexOf(track),1)
    // Do not submit more paid jobs after a failure without another owner action.
    if ([active,...queue].some(item => item && !item.ready)) $('#resume').hidden = false
    return
  } finally {
    if (sessionId === originalSession) generating = false
    track.pending = false
    render()
  }
  generate()
}

$('#resume').onclick = () => {
  $('#resume').hidden = true
  notice('')
  generate()
}
$('#request').onsubmit = event => {
  event.preventDefault()
  const prompt = $('#prompt').value.trim()
  if (checking || !prompt || queue.length >= 5) return
  notice('')
  queue.push({ prompt, ready: !sessionId })
  $('#prompt').value = ''
  if (!active) advance()
  else render()
  if ($('#resume').hidden) generate()
}
$('#play').onclick = () => {
  if (!playing()) play()
  else if (sessionId) audio.pause()
  else demoPlaying = false
  controls()
}
$('#skip').onclick = advance
audio.onended = advance
audio.onpause = audio.onplaying = audio.ontimeupdate = controls
setInterval(() => {
  if (demoPlaying && ++demoTime >= 30) advance()
  else if (demoPlaying) controls()
},1000)

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('radio') : null
let revision = 0
let loginRequest
let retryLock = false

// Serialize cookie changes across same-origin tabs, including a lock during login.
function changeAccess(action) {
  return navigator.locks ? navigator.locks.request('radio-access', action) : action()
}

function waitForAccess() {
  checking = true
  $('#prompt').disabled = $('#add').disabled = $('#access').disabled = true
}

function setMode(id) {
  sessionId = id
  checking = false
  $('#prompt').disabled = $('#access').disabled = false
  $('#access').textContent = id ? 'Lock station' : 'Unlock station'
  $('#mode').textContent = id ? '30s per song · Uses ElevenLabs credits. Refresh clears the queue.'
    : 'Silent demo · Try the queue without generating audio.'
  $('#add').textContent = id ? 'Generate & queue' : 'Add to queue'
  render()
}

function resetStation() {
  revision++
  generating = false
  queue.splice(0).forEach(dispose)
  $('#resume').hidden = true
  $('#prompt').value = ''
  $('dialog').close()
  setMode(null)
  advance()
}

if (channel) channel.onmessage = () => {
  loginRequest?.abort()
  if (sessionId || checking || loginRequest) resetStation()
}

async function restore(initial) {
  const current = revision
  try {
    const response = await fetch('/session', {signal:AbortSignal.timeout(8000)})
    if (!response.ok) throw new Error()
    const {session} = await response.json()
    if (current !== revision) return
    // Never promote an existing demo tab or its requests to paid mode.
    if (initial) setMode(session)
    else if (sessionId && sessionId !== session) resetStation()
  } catch {
    if (initial && current === revision) {
      setMode(null)
      notice('Could not check station access. Refresh to try again.')
    }
  }
}
restore(true)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && sessionId) restore(false)
})
window.addEventListener('pageshow', event => {
  if (event.persisted && sessionId) restore(false)
})

$('#access').onclick = async () => {
  if (!sessionId && !retryLock) return $('dialog').showModal()
  notice('')
  resetStation()
  waitForAccess()
  channel?.postMessage('lock')
  try {
    await changeAccess(() => post('/lock',{},AbortSignal.timeout(8000)))
    retryLock = false
    channel?.postMessage('lock')
    setMode(null)
  } catch {
    retryLock = true
    $('#access').textContent = 'Retry lock'
    $('#access').disabled = false
    notice('Lock not confirmed. Retry before leaving this browser.')
  }
}
$('#close').onclick = () => $('dialog').close()
$('dialog').onclose = () => { $('#password').value = ''; $('#error').textContent = '' }
$('#login').onsubmit = async event => {
  event.preventDefault()
  const submit = $('#login button')
  submit.disabled = true
  loginRequest = new AbortController()
  const signal = AbortSignal.any([loginRequest.signal,AbortSignal.timeout(10000)])
  try {
    await changeAccess(() => post('/unlock',{password:$('#password').value},signal))
    if (loginRequest.signal.aborted) return
    resetStation()
    notice('')
    waitForAccess()
    await restore(true)
    if (!sessionId) notice('Could not restore access. Check that cookies are enabled.')
  } catch (error) { if (!loginRequest.signal.aborted) $('#error').textContent = error.message }
  finally { loginRequest = null; submit.disabled = false }
}
