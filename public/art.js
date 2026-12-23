// One 8 kHz offline decode, independent of the native audio graph.
const steps = 25
export function envelope(buffer) {
  const width = Math.max(1,Math.round(buffer.sampleRate/steps))
  const count = Math.ceil(buffer.length/width)
  const levels = new Float32Array(count)
  const bass = new Float32Array(count)
  const edge = new Float32Array(count)
  // Two cascaded low passes isolate kick and bass from brighter transients.
  const alpha = 1-Math.exp(-2*Math.PI*170/buffer.sampleRate)
  for (let channel=0;channel<buffer.numberOfChannels;channel++) {
    const samples = buffer.getChannelData(channel)
    let low=0, deep=0, previous=0
    for (let at=0,i=0;at<samples.length;at+=width,i++) {
      const end = Math.min(at+width,samples.length)
      let sum=0, bottom=0, change=0
      for (let j=at;j<end;j++) {
        const value=samples[j]
        low+=alpha*(value-low)
        deep+=alpha*(low-deep)
        bottom+=deep*deep
        change+=(value-previous)**2
        previous=value
        sum+=value*value
      }
      const scale=1/((end-at)*buffer.numberOfChannels)
      levels[i]+=sum*scale
      bass[i]+=bottom*scale
      edge[i]+=change*scale
    }
  }
  for (let i=0;i<count;i++) {
    levels[i]=Math.sqrt(levels[i])
    bass[i]=Math.sqrt(bass[i])
    edge[i]=Math.sqrt(edge[i])
  }
  return {levels,bass,edge}
}

// Store smoothed responses and accumulated travel at each time index. Seeking
// and returning from Library then land on the same frame as continuous playback.
export function motionMap({levels,bass,edge}) {
  const count=levels.length
  const energy=new Float32Array(count), swell=new Float32Array(count)
  const attack=new Float32Array(count), travel=new Float32Array(count)
  let avg=.04, low=.03, high=.02, phase=0
  for (let i=0;i<count;i++) {
    const power=levels[i], bottom=bass[i], treble=edge[i]
    // Relative rises still register when mastering keeps absolute RMS high.
    const gain=power<.0008 ? 0 : power/(power+.065)
    const hit=Math.max(0,(treble-high)/(high+.035),(power-avg)/(avg+.06))
    const weight=bottom/(bottom+.06)*(.65+.95*(bottom-low)/(low+.06))
    const last=energy[i-1] || 0
    energy[i]=last+(gain-last)*(gain>last ? .48 : .22)
    swell[i]=.65*(swell[i-1] || 0)+.35*Math.min(1,Math.max(0,weight))
    attack[i]=Math.max(.66*(attack[i-1] || 0),Math.min(1,hit)*gain)
    travel[i]=phase
    phase+=(energy[i]*1.9+swell[i]*1.5+attack[i]*.8)/steps
    avg+=(power-avg)*.09
    low+=(bottom-low)*.08
    high+=(treble-high)*.14
  }
  return {energy,swell,attack,travel}
}

function coverHues(image) {
  const sample=document.createElement('canvas')
  sample.width=sample.height=16
  const context=sample.getContext('2d')
  context.drawImage(image,0,0,16,16)
  const data=context.getImageData(0,0,16,16).data
  const bins=new Float32Array(24)
  for (let i=0;i<data.length;i+=4) {
    const r=data[i],g=data[i+1],b=data[i+2]
    const saturation=Math.max(r,g,b)-Math.min(r,g,b)
    if (saturation<25) continue
    const angle=Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)
    bins[(Math.round(angle*12/Math.PI)+24)%24]+=saturation
  }
  const hues=[]
  while (hues.length<3) {
    const best=Math.max(...bins)
    if (!best || best<300) break
    const index=bins.indexOf(best)
    hues.push(index*15)
    for (let j=-3;j<=3;j++) bins[(index+j+24)%24]=0
  }
  if (hues.length===1) hues.push((hues[0]+155)%360)
  return hues.length ? hues : null
}

function ribbons(ctx,w,h,hues,dark,energy,bass,hit,phase) {
  const tones=hues || (dark ? [186,320,38] : [201,343,31])
  const count=Math.min(144,Math.ceil(w/5))
  const span=Math.min(h,w*1.6)
  const speed=phase*.73
  const strength=Math.min(1,energy*1.6)
  const color=(n,l)=>'hsl('+tones[n%tones.length]+' 91% '+l+'%)'
  for (let band=0;band<5;band++) {
    const direction=band%2 ? 1 : -1
    const offset=band*2.35
    const gradient=ctx.createLinearGradient(0,0,w,0)
    gradient.addColorStop(0,color(band,dark ? 53 : 57))
    gradient.addColorStop(.48,color(band+1,dark ? 44 : 63))
    gradient.addColorStop(1,color(band+2,dark ? 58 : 52))
    ctx.fillStyle=ctx.strokeStyle=gradient
    const center=[], radius=[], ripple=[]
    for (let j=0;j<=count;j++) {
      const x=j/count
      const angle=x*5.3+direction*speed+offset
      const fold=Math.sin(angle)+.32*Math.cos(x*9-speed*.87+offset)
      center.push(h*(.08+band*.215)+span*(.09+energy*.07+bass*.085)*fold)
      radius.push(h*(.065+.04*energy+.045*bass)*(.96+.5*Math.sin(angle*.8+offset+speed*.44)))
      ripple.push(span*(.004+hit*.025)*Math.sin(x*36+direction*phase*4+offset)*Math.cos(angle*2))
    }
    // Build a twisting band with translucent edges and a brighter inner seam.
    function trace(t,reverse,fine) {
      for (let j=0;j<=count;j++) {
        const k=reverse ? count-j : j
        const y=center[k]+radius[k]*t+(fine ? ripple[k]*(1+t*.5) : 0)
        ctx.lineTo(w*k/count,y)
      }
    }
    for (const [a,b,opacity] of [[-1.35,1.35,.13],[-1,1,.24],[-.75,.6,.28],[-.45,.2,.27]]) {
      ctx.beginPath()
      trace(a,false,false)
      trace(b,true,false)
      ctx.globalAlpha=strength*opacity
      ctx.fill()
    }
    for (let line=0;line<8;line++) {
      ctx.beginPath()
      trace((line-4)*.28,false,true)
      ctx.strokeStyle=line===3 ? (dark ? '#fff9de' : '#fffdf6') : gradient
      ctx.lineWidth=line===3 ? 1.6 : 1
      ctx.globalAlpha=strength*(.64-Math.abs(line-3)*.072)
      ctx.stroke()
    }
  }
}

export function playerArt(audio) {
  const frame=document.querySelector('#art')
  const canvas=document.querySelector('#wave')
  const listen=document.querySelector('#listen')
  const ctx=canvas.getContext('2d')
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let track, cover, request, levels, animation, hues, pending
  let stalled=true, decoding=false, unavailable=false, last=0, fade=0
  const enabled=()=>track && !listen.hidden && !document.hidden && !motion.matches && ctx
  const moving=()=>!stalled && !audio.paused && !audio.ended && !audio.seeking

  function stop() {
    cancelAnimationFrame(animation)
    animation=undefined
    last=fade=0
    ctx?.clearRect(0,0,canvas.width,canvas.height)
    canvas.removeAttribute('data-active')
  }

  function draw(now) {
    animation=undefined
    if (!enabled() || !levels) return stop()
    if (last && now-last<32) return start()
    const dt=Math.min(80,now-last || 40)
    last=now
    const position=audio.currentTime*steps
    const i=Math.floor(position)
    const sample=values=>{
      const value=values[i] || 0
      return value+((values[i+1] ?? value)-value)*(position-i)
    }
    fade=Math.max(0,Math.min(1,fade+(moving() ? dt/240 : -dt/320)))
    if (!fade) return stop()
    const strength=sample(levels.energy)*fade
    if (strength<.008) {
      if (canvas.hasAttribute('data-active')) stop()
      return start()
    }
    const w=canvas.clientWidth,h=canvas.clientHeight
    const scale=Math.min(devicePixelRatio,1.35,Math.sqrt(540000/(w*h)))
    const width=Math.round(w*scale),height=Math.round(h*scale)
    if (canvas.width!==width || canvas.height!==height) {
      canvas.width=width
      canvas.height=height
    }
    canvas.toggleAttribute('data-active',true)
    ctx.clearRect(0,0,width,height)
    ribbons(ctx,width,height,hues,getComputedStyle(canvas).color==='rgb(255, 255, 255)',
      strength,sample(levels.swell)*fade,sample(levels.attack)*fade,sample(levels.travel))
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
      if (!pending) {
        const response=await fetch('/songs/'+track+'/audio',{
          cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])})
        const size=Number(response.headers.get('content-length'))
        if (!response.ok || !size || size>12000000) {
          await response.body?.cancel()
          throw new Error()
        }
        const bytes=await response.arrayBuffer()
        if (request!==controller) return
        pending=bytes
      }
      // Keep an in-flight read across tab changes, without fetching a second copy.
      if (!enabled()) return
      decoding=true
      const decodingAudio=new OfflineAudioContext(1,1,8000).decodeAudioData(pending)
      pending=null
      const buffer=await decodingAudio
      if (request===controller) {
        levels=motionMap(envelope(buffer))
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

  function clear() {
    request?.abort()
    request=null
    stop()
    track=cover=levels=hues=pending=null
    unavailable=false
    stalled=true
    frame.replaceChildren()
    frame.hidden=true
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
      hues=coverHues(image)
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
  motion.onchange=()=>motion.matches ? stop() : resume()
  new MutationObserver(()=>listen.hidden ? stop() : resume()).observe(listen,{attributes:true,attributeFilter:['hidden']})
  return {clear,update,suspend:stop,resume}
}
