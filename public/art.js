// Offline decoding never connects to the native player's audio graph.
const steps = 25
export function envelope(buffer) {
  const width = Math.round(buffer.sampleRate/steps)
  const levels = new Float32Array(Math.ceil(buffer.length/width))
  for (let channel=0;channel<buffer.numberOfChannels;channel++) {
    const samples = buffer.getChannelData(channel)
    for (let at=0,i=0;at<samples.length;at+=width,i++) {
      const end = Math.min(at+width,samples.length)
      let sum=0
      for (let j=at;j<end;j++) sum+=samples[j]*samples[j]
      levels[i]+=sum/(end-at)/buffer.numberOfChannels
    }
  }
  for (let i=0;i<levels.length;i++) levels[i]=Math.min(1,Math.sqrt(levels[i])*3.5)
  return levels
}

export function playerArt(audio) {
  const frame = document.querySelector('#art')
  const canvas = document.querySelector('#wave')
  const ctx = canvas.getContext('2d')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let track, cover, request, levels, animation, last=0, amplitude=0
  let stalled=true, decoding=false, unavailable=false
  const enabled = () => track && !document.hidden && !motion.matches && ctx
  const moving = () => !stalled && !audio.paused && !audio.ended && !audio.seeking

  function tint(image) {
    const sample = document.createElement('canvas')
    sample.width=sample.height=8
    const context=sample.getContext('2d')
    context.drawImage(image,0,0,8,8)
    const data=context.getImageData(0,0,8,8).data
    let score=-1
    for (let i=0;i<data.length;i+=4) {
      const rgb=data.slice(i,i+3)
      const saturation=Math.max(...rgb)-Math.min(...rgb)
      if (saturation<=score) continue
      score=saturation
      canvas.style.color='rgb('+rgb.join(',')+')'
    }
  }

  function stop() {
    cancelAnimationFrame(animation)
    animation=undefined
    amplitude=last=0
    ctx?.clearRect(0,0,canvas.width,canvas.height)
  }

  function draw(now) {
    animation=undefined
    if (!enabled() || !levels) return stop()
    if (last && now-last<32) return start()
    const position=Math.floor(audio.currentTime*steps)
    const target=moving() ? levels[position] || 0 : 0
    const dt=Math.min(80,now-last || 40)
    amplitude+=(target-amplitude)*(1-Math.exp(-dt/(target>amplitude ? 85 : 230)))
    last=now
    ctx.clearRect(0,0,canvas.width,canvas.height)
    if (amplitude<0.003) return moving() ? start() : stop()
    ctx.strokeStyle=getComputedStyle(canvas).color
    for (let line=0;line<7;line++) {
      ctx.beginPath()
      ctx.globalAlpha=.7-Math.abs(line-3)*.13
      ctx.lineWidth=2.2
      for(let x=0;x<=960;x+=6) {
        // Static contours expand only with measured energy, including after seeks.
        const phase=x/55+line*.26
        const height=Math.sin(phase)*.68+Math.sin(x/22+line*.14)*.32
        ctx.lineTo(x,240+(line-3)*7+height*amplitude*164)
      }
      ctx.stroke()
    }
    start()
  }

  function start() {
    if (enabled() && levels && animation===undefined) animation=requestAnimationFrame(draw)
  }

  async function analyze() {
    if (!enabled() || !moving() || levels || request || decoding || unavailable || !window.OfflineAudioContext) return
    const controller=new AbortController()
    request=controller
    try {
      const response=await fetch('/songs/'+track+'/audio',{
        cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])})
      const size=Number(response.headers.get('content-length'))
      if (!response.ok || !size || size>12000000) {
        await response.body?.cancel()
        throw new Error()
      }
      const bytes=await response.arrayBuffer()
      if (request!==controller || !enabled()) return
      decoding=true
      const buffer=await new OfflineAudioContext(1,1,8000).decodeAudioData(bytes)
      if (request===controller && enabled()) {
        levels=envelope(buffer)
        start()
      }
    } catch {
      if (request===controller) unavailable=true
    } finally {
      decoding=false
      if (request===controller) request=null
      else analyze()
    }
  }

  function suspend() {
    request?.abort()
    request=null
    stop()
  }

  function clear() {
    suspend()
    track=cover=levels=null
    unavailable=false
    stalled=true
    frame.replaceChildren()
    frame.hidden=true
    canvas.style.removeProperty('color')
  }

  function update(song) {
    if (song?.id !== track) {
      clear()
      track=song?.id
    }
    if (!track || document.hidden || !song.cover || cover) return
    const image=new Image()
    image.alt=''
    cover=image
    image.src='/songs/'+track+'/cover'
    image.decode().then(()=>{
      if (image!==cover) return
      frame.replaceChildren(image)
      frame.hidden=false
      tint(image)
    }).catch(()=>{ /* Retain the station sleeve until a refresh. */ })
  }

  function resume() {
    if (frame.hidden) cover=null
    stalled=audio.readyState<3
    analyze()
    start()
  }
  for (const event of ['playing','seeked','canplay']) audio.addEventListener(event,()=>{
    stalled=audio.readyState<3
    analyze()
    start()
  })
  for (const event of ['waiting','pause','seeking','ended','emptied']) audio.addEventListener(event,()=>{stalled=true})
  motion.onchange=()=>motion.matches ? suspend() : resume()
  return {clear,update,suspend,resume}
}
