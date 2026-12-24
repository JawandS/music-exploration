import { sleeve, loadCover } from './sleeve.js'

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

// Look for a consistent pulse in the existing 40 ms analysis. Strong rises in
// bass or full-band energy vote for a beat phase. Random accents cancel out.
export function estimateTempo({levels,bass}) {
  const peaks=[]
  let last=0,total=0
  for (let i=1;i<levels.length;i++) {
    const rise=Math.max(levels[i]-levels[i-1],bass[i]-bass[i-1])
    if (rise>.008 && rise>last) {
      // Collapse consecutive rises to one attack, independent of mastering.
      const weight=Math.min(.15,rise)
      const prior=peaks.at(-1)
      if (prior && i-prior.at<3) {
        if (weight<=prior.weight) continue
        total-=peaks.pop().weight
      }
      peaks.push({at:i,weight})
      total+=weight
    }
    last=rise
    if (peaks.length && i-peaks[0].at>=steps*45) break
  }
  if (peaks.length<8) return
  const span=(peaks.at(-1).at-peaks[0].at)/steps
  if (span<6) return
  let best=0,tempo
  for (let bpm=60;bpm<=180;bpm+=.5) {
    if (span*bpm/60>peaks.length*1.5) break
    const step=bpm*2*Math.PI/(60*steps)
    let x=0,y=0
    for (const {at,weight} of peaks) {
      x+=Math.cos(at*step)*weight
      y+=Math.sin(at*step)*weight
    }
    const strength=Math.hypot(x,y)/total
    if (strength>best) { best=strength; tempo=bpm }
  }
  // Demand stronger agreement from short or sparse recordings.
  if (best>Math.max(.46,2.4/Math.sqrt(peaks.length))) return tempo
}

// One turn every four beats. Integrate a one-second linear change in speed
// when analysis arrives, then use the media clock directly, never frame deltas.
export function vinylClock(bpm=72,detected=0) {
  const change=bpm-72
  let settling=true,previous=0,completed=0
  return (time,loopDuration)=>{
    // Carry the exact duration across a native loop, including the fractional
    // last turn. Ordinary seeks still follow the selected media position.
    if (loopDuration && previous>loopDuration-.5 && time<.5 && previous>time+1) completed+=loopDuration
    previous=time
    time+=completed
    const elapsed=time-detected
    if (elapsed<0 || elapsed>=1) settling=false
    const ramp=settling ? elapsed*elapsed/2 : elapsed-.5
    return (72*time+change*ramp)/240
  }
}

// Store smoothed responses and accumulated travel at each time index. Seeking
// and returning from Settings then land on the same frame as continuous playback.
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

function ribbons(ctx,w,h,hues,dark,energy,bass,hit,phase,shape) {
  const tones=hues || (dark ? [186,320,38] : [201,343,31])
  const count=Math.min(144,Math.ceil(w/5))
  const span=Math.min(h,w*1.6)
  const sharp=shape==='sharp',round=shape==='round',pulse=shape==='pulse'
  const speed=phase*(round ? .49 : pulse ? .94 : .73)
  const strength=Math.min(.74,energy*1.35)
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
      let fold=Math.sin(angle)+.32*Math.cos(x*9-speed*.87+offset)
      if (sharp) {
        const spike=1-2*Math.abs((x*8+phase*.74+band*.33)%1-.5)
        fold=fold*.65+(spike**4-.22)*(.65+hit*hit*2.8)
      } else if (round) fold=Math.sin(angle*.83)*(.94+.14*energy)
      else if (pulse) fold=.54*fold+(.38+bass*.8)*Math.sin(x*11-speed*2.2+offset)
      center.push(h*(.08+band*.215)+span*(.09+energy*.07+bass*.085)*fold)
      radius.push(h*(.065+.04*energy+.045*bass)*(.96+.5*Math.sin(angle*.8+offset+speed*.44)))
      ripple.push(span*(round ? .002 : .004+hit*.025)*Math.sin(x*36+direction*phase*4+offset)*Math.cos(angle*2))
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

function texture(image) {
  const scale=Math.min(1,768/Math.max(image.naturalWidth,image.naturalHeight))
  const copy=document.createElement('canvas')
  copy.width=Math.max(1,Math.round(image.naturalWidth*scale))
  copy.height=Math.max(1,Math.round(image.naturalHeight*scale))
  copy.getContext('2d').drawImage(image,0,0,copy.width,copy.height)
  return {image:copy,ratio:copy.width/copy.height,hues:coverHues(copy)}
}

export function playerArt(audio,decoded,sharedImage) {
  const frame=document.querySelector('#art')
  const record=!sharedImage && document.querySelector('#player .record')
  let turns=vinylClock()
  const canvas=document.querySelector('#wave')
  const ctx=canvas.getContext('2d')
  const listen=document.querySelector(sharedImage ? '.shared main' : '#listen')
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let track, streaming, cover, request, levels, animation, pending
  let current,shape=canvas.dataset.shape
  let stalled=true, decoding=false, unavailable=false, last=0, slow=0, quality=1
  const enabled=()=>track && !listen.hidden && !document.hidden && !motion.matches
  const moving=()=>!stalled && !audio.paused && !audio.ended && !audio.seeking

  function stop() {
    cancelAnimationFrame(animation)
    animation=undefined
    last=0
    canvas.removeAttribute('data-active')
  }

  function draw(now) {
    animation=undefined
    if (!enabled() || (!moving() && (sharedImage || !current))) return stop()
    if (moving() && last && now-last<32) return start()
    if (last && quality===1) {
      slow=Math.max(0,slow+(now-last>56 ? 1 : -1))
      if (slow>8) quality=.68
    }
    last=now
    const time=audio.currentTime
    if (record && moving()) {
      const angle=turns(time,audio.loop && audio.duration)
      if (!record.inert) record.style.setProperty('--vinyl-turn',angle+'turn')
    }
    const position=time*steps
    const i=Math.floor(position)
    const sample=values=>{
      if (!values) return 0
      const value=values[i] || 0
      return value+((values[i+1] ?? value)-value)*(position-i)
    }
    const energy=sample(levels?.energy),bass=sample(levels?.swell)
    const hit=sample(levels?.attack),travel=sample(levels?.travel)
    const w=canvas.clientWidth,h=canvas.clientHeight
    if (!w || !h) return stop()
    const scale=Math.min(devicePixelRatio,1.25,Math.sqrt(640000/(w*h)))*quality
    const width=Math.round(w*scale),height=Math.round(h*scale)
    if (canvas.width!==width || canvas.height!==height) {
      canvas.width=width
      canvas.height=height
    }
    if (!ctx) return stop()
    canvas.toggleAttribute('data-active',true)
    const dark=getComputedStyle(canvas).color==='rgb(255, 255, 255)'
    ctx.globalAlpha=1
    ctx.fillStyle=dark ? '#191a21' : '#fbf8ef'
    ctx.fillRect(0,0,width,height)
    if (current) {
      const w=Math.max(width,height*current.ratio),h=w/current.ratio
      ctx.globalAlpha=.66
      ctx.drawImage(current.image,(width-w)/2,(height-h)/2,w,h)
    }
    // A stationary player keeps one frame of this sleeve without an animation loop.
    if (!moving()) return
    if (energy>.001) ribbons(ctx,width,height,current?.hues,dark,energy,bass,hit,travel,shape)
    start()
  }

  function start() {
    if (enabled() && (moving() || (!sharedImage && current)) && animation===undefined) animation=requestAnimationFrame(draw)
  }

  async function analyze() {
    if (streaming || !enabled() || !moving() || levels || request || decoding || unavailable || !window.OfflineAudioContext) return
    const controller=new AbortController()
    request=controller
    try {
      if (!pending) {
        const response=await fetch('/songs/'+track+'/audio',{
          cache:'no-store',redirect:'error',credentials:sharedImage ? 'omit' : 'same-origin',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])})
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
        const input=envelope(buffer)
        levels=motionMap(input)
        if (record) turns=vinylClock(estimateTempo(input),audio.currentTime)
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
    canvas.width=canvas.height=1
    track=cover=levels=pending=current=null
    unavailable=false
    stalled=true
    frame.replaceChildren()
    frame.hidden=true
    if (record) {
      record.style.removeProperty('--vinyl-turn')
      turns=vinylClock()
    }
  }

  function update(song) {
    shape=song?.motion
    if (song?.id !== track) {
      clear()
      track=song?.id
    }
    const saved=streaming && !song?.streaming
    streaming=song?.streaming
    if (saved) analyze()
    if (!track || document.hidden) return
    if (!frame.firstChild) {
      const local=new Image()
      local.alt=''
      if (streaming && song.photo) local.className='photo'
      local.src=streaming && song.photo || sleeve(track)
      frame.replaceChildren(local)
      frame.hidden=false
      local.decode().then(()=>{
        if (frame.firstChild===local) { current=texture(local); start() }
      }).catch(()=>{})
    }
    if (!song.cover || cover) return
    const image=new Image()
    image.alt=''
    if (song.photoCover) image.className='photo'
    cover=image
    loadCover(image,track,()=>image===cover,()=>{
      frame.replaceChildren(image)
      current=texture(image)
      start()
      decoded(track,image.src)
    },()=>{ image.failed=true })
  }

  function resume() {
    if (cover?.failed) cover=null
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
  if (sharedImage) {
    // Never infer a cover endpoint from the public audio ID.
    track=new URL(audio.src).pathname.split('/')[2]
    sharedImage.decode().then(()=>{ current=texture(sharedImage) }).catch(()=>{})
    resume()
  }
  motion.onchange=()=>motion.matches ? stop() : resume()
  new MutationObserver(()=>listen.hidden ? stop() : resume()).observe(listen,{attributes:true,attributeFilter:['hidden']})
  return {clear,update,suspend:stop,resume}
}
