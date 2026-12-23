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
let token = '', active, generating = false, demoTime = 0, demoPlaying = false
const playing = () => token ? !audio.paused : demoPlaying
const notice = text => $('#notice').textContent = text

function controls() {
  const time = token ? audio.currentTime : demoTime
  $('progress').value = time
  $('output').textContent = '0:' + String(Math.floor(time)).padStart(2,'0')
  $('#play').disabled = !active?.ready
  $('#skip').disabled = !active
  $('#play').setAttribute('aria-label', playing() ? 'Pause' : 'Play')
  $('#icon').setAttribute('d', playing() ? 'M4 2H8V18H4ZM12 2H16V18H12Z' : 'M4 2L18 10L4 18Z')
  $('#state').textContent = !active ? 'Station idle' : !active.ready ? (active.pending ? 'Composing…' : 'Waiting') : !token ? 'Silent demo' : playing() ? 'On air' : 'Ready to play'
}

function render() {
  controls()
  $('#title').textContent = active?.prompt || 'Your airwaves.'
  $('#count').textContent = queue.length
  $('#empty').hidden = !!queue.length
  $('#add').disabled = queue.length >= 5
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
  if (!token) demoPlaying = true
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

async function post(path, data) {
  const result = await fetch(path, {
    method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+token},
    body: JSON.stringify(data)
  })
  if (!result.ok) {
    if (result.status === 401 && token) $('#access').textContent = 'Unlock again'
    throw new Error((await result.json()).error)
  }
  return result
}

async function generate() {
  if (generating || !token) return
  const track = [active,...queue].find(item => item && !item.ready)
  if (!track) return
  generating = track.pending = true
  render()
  try {
    const response = await post('/song',{prompt:track.prompt})
    const blob = await response.blob()
    if (track === active || queue.includes(track)) {
      track.url = URL.createObjectURL(blob)
      track.ready = true
      if (track === active) {
        audio.src = track.url
        play()
      }
    }
  } catch (error) {
    notice(error.message || 'Request failed. Check credits before retrying.')
    track.pending = false
    if (!$('#prompt').value) $('#prompt').value = track.prompt
    if (track === active) advance()
    else if (queue.includes(track)) queue.splice(queue.indexOf(track),1)
    // Do not submit more paid jobs after a failure without another owner action.
    if ([active,...queue].some(item => item && !item.ready)) $('#resume').hidden = false
    return
  } finally {
    generating = track.pending = false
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
  if (!prompt || queue.length >= 5) return
  notice('')
  queue.push({ prompt, ready: !token })
  $('#prompt').value = ''
  if (!active) advance()
  else render()
  if ($('#resume').hidden) generate()
}
$('#play').onclick = () => {
  if (!playing()) play()
  else if (token) audio.pause()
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

$('#access').onclick = () => {
  if ($('#access').textContent === 'Lock station') return location.reload()
  $('dialog').showModal()
}
$('#close').onclick = () => $('dialog').close()
$('dialog').onclose = () => $('#password').value = ''
$('#login').onsubmit = async event => {
  event.preventDefault()
  try {
    const response = await post('/unlock',{password:$('#password').value})
    if (!token) {
      queue.length = 0
      advance()
    }
    token = (await response.json()).token
    $('dialog').close()
    $('#access').textContent = 'Lock station'
    $('#mode').textContent = '30s per song · Uses ElevenLabs credits. Refresh clears the queue.'
    $('#add').textContent = 'Generate & queue'
    notice('')
    render()
  } catch (error) { $('#error').textContent = error.message }
}
