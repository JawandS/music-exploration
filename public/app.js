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
  const status = !active ? 'Station idle' : !active.ready ? (active.pending ? 'Composing…' : 'Waiting') : playing() ? 'On air' : 'Ready to play'
  if ($('#state').textContent !== status) $('#state').textContent = status
}

function render() {
  controls()
  $('#title').textContent = active?.title || active?.prompt || 'Your airwaves.'
  showVotes($('#vote'),active)
  sharing($('#visibility'),active)
  $('#playerWarning').textContent = active?.refineFailed ? fallback : ''
  const cover = $('#cover')
  const art = active?.cover && '/songs/' + active.id + '/cover'
  if (!art) {
    cover.removeAttribute('src')
    cover.hidden = true
  } else if (cover.getAttribute('src') !== art) {
    cover.hidden = true
    cover.src = art
  }
  $('#count').textContent = queue.length
  $('#empty').hidden = !!queue.length
  $('#add').disabled = !sessionId || checking || Boolean(pausedJob) || queue.filter(item=>!item.ready).length >= 5
  const focus = document.activeElement
  const selected = focus.closest('ol li')?.track
  const rows = queue.map((track,index) => {
    const li = document.createElement('li')
    const text = document.createElement('div')
    text.append(element('span',track.title || track.prompt))
    const status = document.createElement('small')
    status.textContent = track.ready ? 'Ready' : track.pending ? 'Composing…' : 'Waiting'
    status.append(' · ' + timeText(track.seconds))
    text.append(status)
    li.track = track
    const actions = element('div','','order')
    const title = track.title || track.prompt
    for (const [action,label,icon,offset] of [['up','Move up','↑',-1],['down','Move down','↓',1],['remove','Remove','×',0]]) {
      const button = element('button',icon,action)
      button.setAttribute('aria-label',label + ' ' + title + ', position ' + (index+1))
      button.disabled = index+offset<0 || index+offset>=queue.length
      button.onclick = () => {
        const at = queue.indexOf(track)
        if (at < 0) return
        queue.splice(at,1)
        if (offset) queue.splice(at+offset,0,track)
        else dispose(track)
        $('#queueStatus').textContent = offset ? 'Moved to position ' + (at+offset+1)
          : track.pending ? 'Removed from playback. Generation continues and credits may apply.' : 'Removed from queue.'
        render()
        const target = $('ol').children[Math.min(at+offset,queue.length-1)]
        const next = target?.querySelector('.'+action+':enabled') || target?.querySelector('button:enabled') || $('#add')
        next.focus({preventScroll:true})
      }
      actions.append(button)
    }
    li.append(text,actions)
    return li
  })
  $('ol').replaceChildren(...rows)
  if (selected) rows.find(row=>row.track===selected)?.querySelector('.'+focus.className)?.focus({preventScroll:true})
}

function dispose(track) {
  if (track?.pending) notice('Already submitted to ElevenLabs. Credits may still apply.')
}

async function play() {
  const track = active
  if (!track?.ready) return
  try { await audio.play() }
  catch { if (track === active) notice('Tap play to start audio. If playback fails, skip this track.') }
  controls()
}

function advance(next = queue.shift()) {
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
const jump = $('#jobJump')
function showJob(text, failed = false) {
  $('#jobStatus').textContent = text
  job.hidden = !text
  job.toggleAttribute('data-failed',failed)
  jump.textContent = failed ? 'Request needs attention' : text
  jobVisibility()
}

// Keep a route back to the result when the keyboard or scroll hides the form.
function jobVisibility() {
  const bounds = job.getBoundingClientRect()
  const viewport = window.visualViewport
  const top = viewport?.offsetTop || 0
  const bottom = top + (viewport?.height || innerHeight)
  jump.hidden = job.hidden || (bounds.top >= top && $('#jobStatus').getBoundingClientRect().bottom <= bottom)
  jump.style.transform = 'translateY(' + Math.min(0,bottom-innerHeight) + 'px)'
}
new ResizeObserver(jobVisibility).observe(job)
window.addEventListener('scroll',jobVisibility,{passive:true})
window.visualViewport?.addEventListener('resize',jobVisibility)
window.visualViewport?.addEventListener('scroll',jobVisibility)
jump.onclick = () => {
  job.scrollIntoView({block:'center'})
  $('#jobStatus').focus({preventScroll:true})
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
  savedDraft = current
  $('#restoreRequest').textContent = 'Swap requests'
  $('#prompt').focus()
}

function pendingText(track, action) {
  const count = [active,...queue].filter(item => item && !item.ready && item !== track).length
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
    // Only the first attempt may submit. A lost reply always recovers via GET.
    submit = false
    showJob(pendingText(track,interrupted ? 'Reconnecting…' : 'In progress…'))
    await wait(2000)
  }
}

async function generate(checkOnly = false) {
  if (generating || !sessionId || (pausedJob && !checkOnly)) return
  const track = pausedJob || [active,...queue].find(item => item && !item.ready)
  if (!track) return
  const originalSession = sessionId, epoch = revision
  pausedJob = null
  $('#checkJob').hidden = true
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
    if (track === active) {
      audio.src = '/songs/' + song.id + '/audio'
      play()
    }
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
    if (track === active) advance()
    else if (queue.includes(track)) queue.splice(queue.indexOf(track),1)
    // Do not submit more paid jobs after a failure without another owner action.
    if ([active,...queue].some(item => item && !item.ready)) $('#resume').hidden = false
    return
  } finally {
    if (revision === epoch && sessionId === originalSession) {
      generating = false
      refreshLibrary()
      refreshCredits()
    }
    track.pending = pausedJob === track
    render()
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
  if (!active) advance()
  else render()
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
$('#cover').onload = () => $('#cover').hidden = false
$('#cover').onerror = () => $('#cover').hidden = true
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
audio.onloadedmetadata = controls
audio.onerror = () => {
  if (active?.id) notice('Audio unavailable. Try replaying from your library or skip this song.')
}
audio.onpause = audio.onplaying = audio.ontimeupdate = controls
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
          } else if ([active,...queue].some(item=>item && !item.ready)) $('#resume').hidden = false
          render()
        }
      }
      else if (sessionId !== session) {
        resetStation()
        setMode(session,openai)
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) revisit() })
window.addEventListener('pageshow', event => { if (event.persisted) revisit() })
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
    if (active?.id===song.id) $('#playerAlert').textContent = error.message
    notice(error.message)
    await refreshLibrary()
    if (sessionId === owner && epoch === revision) $('#libraryStatus').textContent = error.message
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
        link.select()
      }
    }
    container.append(copy)
  }
  if (focused) share.focus({preventScroll:true})
}

function libraryEntry(song) {
  const li = element('li')
  li.id = 'saved-' + song.id
  const row = element('div','','track')
  const sleeve = element('canvas')
  sleeve.width = sleeve.height = 104
  sleeve.getContext('2d').drawImage($('.record canvas'),0,0,104,104)
  if (song.cover) {
    const image = element('img')
    image.loading = 'lazy'
    image.alt = ''
    image.onerror = () => image.replaceWith(sleeve)
    image.src = '/songs/' + song.id + '/cover'
    row.append(image)
  } else row.append(sleeve)
  const info = element('div',song.title)
  const cost = Number.isFinite(song.cost)
    ? (song.estimated ? 'Estimated ' : '') + number.format(song.cost) + ' credits' : song.costPending ? 'Cost pending' : 'Cost unavailable'
  info.append(element('small',[timeText(song.seconds),cost].join(' · ')))
  const playNow = element('button','Play')
  playNow.setAttribute('aria-label','Play ' + song.title)
  playNow.onclick = () => {
    if (active && !active.ready) {
      queue.unshift(active)
      active = null
    }
    advance({...song,ready:true})
    $('#player').scrollIntoView({block:'nearest'})
  }
  const votes = element('div')
  showVotes(votes,song)
  const add = element('button','Queue','enqueue')
  add.setAttribute('aria-label','Queue ' + song.title)
  add.onclick = () => {
    const track = {...song,ready:true}
    if (!active) advance(track)
    else {
      queue.push(track)
      render()
    }
    $('#libraryStatus').textContent = (track === active ? 'Now playing ' : 'Queued ') + song.title
  }
  const visibility = element('div','','visibility')
  sharing(visibility,song)
  if (song.refineFailed) info.append(element('small',fallback,'warning'))
  row.append(info,playNow,add,votes,visibility)
  const details = element('details')
  details.append(element('summary','Song details'),promptNote('Original prompt',song.prompt))
  if (song.refinedPrompt) details.append(promptNote('Refined by OpenAI',song.refinedPrompt))

  if (song.coverPending) details.append(element('p','Creating cover art…'))
  else if (!song.cover) details.append(element('p','No custom cover. Showing station artwork.'))
  details.append(element('p','Public links share the recording, title and art. Prompts, votes and costs stay private.'))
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
  const entry = libraryEntry(song)
  entry.dataset.version = version
  if (!old) $('ul').prepend(entry)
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
    for (const song of songs.reverse()) applySong(song)
    $('#libraryStatus').textContent = songs.length ? '' : 'Songs you generate will be saved here.'
    const nextCheck = songs.reduce((delay,song)=>Math.min(delay,
      song.coverPending ? 5000 : song.checkAfter ?? Infinity),Infinity)
    if (Number.isFinite(nextCheck)) libraryTimer = setTimeout(refreshLibrary,nextCheck)
    if (active?.id || queue.length) render()
  } catch {
    if (sessionId) $('#libraryStatus').textContent = 'Library unavailable. Try refreshing.'
  }
}
$('#refresh').onclick = () => {
  refreshLibrary()
  refreshCredits()
}
