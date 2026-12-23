const mime='audio/webm;codecs=opus'
const $=id=>document.getElementById(id)

function insertion(value,at,words) {
  const left=value.slice(0,at), right=value.slice(at)
  const before=left && !/[\s([{“‘]$/u.test(left) && !/^[,.;:!?]/.test(words)
  const after=right && !/^[\s,.;:!?)\]}”’]/u.test(right)
  return (before?' ':'')+words+(after?' ':'')
}

export function dictation({audio,request,hold,trace}) {
  let current
  const fields=['Prompt','Description'].map(name=>{
    const input=$(name.toLowerCase()), button=$('dictate'+name), status=$('voice'+name)
    const label=name==='Prompt'?'Dictate mood':'Dictate description'
    status.setAttribute('role','status')
    button.setAttribute('aria-controls',status.id)
    button.setAttribute('aria-label',label)
    return {input,button,status,label}
  })

  function show(run,message,allowCancel=false) {
    const {button,status}=run.field
    const recording=run.recorder?.state==='recording'
    button.setAttribute('aria-pressed',String(recording))
    button.setAttribute('aria-label',recording?'Stop recording':run.field.label)
    status.replaceChildren()
    if (message) {
      const text=document.createElement('span')
      text.textContent=message
      status.append(text)
    }
    if (allowCancel) {
      const cancel=document.createElement('button')
      cancel.type='button'
      cancel.textContent='Cancel'
      cancel.addEventListener('click',()=>finish(run))
      status.append(cancel)
    }
  }

  function release(run,resume) {
    clearTimeout(run.timer)
    if (run.recorder?.state==='recording') run.recorder.stop()
    run.stream?.getTracks().forEach(track=>track.stop())
    run.stream=null
    if (resume && run.playing && audio.paused && audio.src===run.src && !audio.ended && !document.hidden) {
      trace.start('dictation').catch(()=>{})
    }
    run.playing=false
  }

  function finish(run,message='',resume=true) {
    if (current!==run) return
    current=null
    run.controller.abort()
    release(run,resume)
    for (const field of fields) field.button.disabled=false
    show(run,message)
  }

  function visible(run) {
    const input=run.field.input
    return !document.hidden && input.getClientRects().length && !document.querySelector('dialog[open]:not(:has(#'+input.id+'))')
  }

  async function transcribe(run) {
    if (current!==run) return
    const {input}=run.field
    const clip=new Blob(run.parts,{type:'audio/webm'})
    if (!clip.size || clip.size>2000000) return finish(run,'Try a shorter recording.')
    try {
      const encoded=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onerror=reject
        reader.onload=()=>resolve(reader.result)
        reader.readAsDataURL(clip)
      })
      if (current!==run) return
      if (!visible(run)) return finish(run)
      const result=await request('/transcribe',{clip:encoded},run.controller.signal)
      if (current!==run) return
      if (input.value!==run.value || !visible(run)) return finish(run)
      const words=result?.text?.trim()
      if (!words) return finish(run,'No speech detected. Try again.')
      const phrase=insertion(run.value,run.at,words)
      if (run.value.length+phrase.length>input.maxLength) return finish(run,'Too long to insert. Try a shorter phrase.')
      finish(run)
      input.setRangeText(phrase,run.at,run.at,'end')
      input.dispatchEvent(new Event('input',{bubbles:true}))
    } catch {
      finish(run,'Could not transcribe. Try again or type.')
    }
  }

  function stop(run) {
    if (current!==run || run.recorder?.state!=='recording') return
    if (!visible(run)) return finish(run)
    run.submitting=true
    release(run,true)
    run.field.button.disabled=true
    show(run,'Transcribing with OpenAI…',true)
    run.timer=setTimeout(()=>finish(run,'Dictation timed out. Try again.'),40000)
  }

  async function start(field) {
    const {input,button}=field
    if (input.disabled || document.hidden) return
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder?.isTypeSupported?.(mime)) {
      return show({field},'Dictation unavailable here. You can type instead.')
    }
    const run=current={field,value:input.value,at:input.selectionEnd,parts:[],controller:new AbortController(),
      playing:!audio.paused && !audio.ended,src:audio.src}
    for (const other of fields) {
      other.button.disabled=true
      other.status.replaceChildren()
    }
    show(run,'Opening mic for OpenAI dictation…',true)
    if (run.playing) {
      hold?.()
      audio.pause()
    }
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
      if (current!==run) return stream.getTracks().forEach(track=>track.stop())
      run.stream=stream
      const recorder=run.recorder=new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:64000})
      recorder.ondataavailable=e=>{ if (current===run) run.parts.push(e.data) }
      recorder.onerror=()=>finish(run,'Recording interrupted. Try again.')
      recorder.onstop=()=>run.submitting ? transcribe(run) : finish(run,'Recording interrupted. Try again.')
      recorder.start()
      button.disabled=false
      show(run,'Recording · Tap stop to send to OpenAI',true)
      run.timer=setTimeout(()=>stop(run),30000)
    } catch (error) {
      finish(run,error.name==='NotAllowedError'?'Microphone permission denied. You can type instead.':'Microphone unavailable. Try again.')
    }
  }

  for (const field of fields) {
    field.button.addEventListener('click',()=>current ? stop(current) : start(field))
    field.input.addEventListener('input',()=>{
      if (current?.field===field) finish(current)
      field.status.replaceChildren()
    })
  }
  function reset(resume=false) {
    if (current) finish(current,'',resume)
    for (const field of fields) field.status.replaceChildren()
  }
  const guard=new MutationObserver(()=>{
    if (current && !visible(current)) reset(!document.hidden)
  })
  for (const node of document.querySelectorAll('dialog,#listen,#buildBody')) {
    guard.observe(node,{attributes:true,attributeFilter:['open','hidden']})
  }
  audio.addEventListener('play',()=>{ if (current && !current.submitting) reset() })
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) reset() })
  window.addEventListener('pagehide',()=>reset())
  return {reset,busy:()=>Boolean(current)}
}
