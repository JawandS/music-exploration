import { icon } from './ui.js'
import { steer } from './mix.js'
import { describe } from './build.js'

const $=id=>document.getElementById(id)
const status=text=>{
  $('radioStatus').textContent=text
  $('checkRadio').hidden=true
}

// A run belongs to one explicit Play or steering gesture. Every async result
// must still belong to that run and its current playback turn.
export function radioPlayer({audio,current,queue,catalog,mix,request,compose,render,advance,busy}) {
  let run
  const playback=()=>current() && !audio.paused && !audio.ended && !audio.error && !audio.seeking &&
    audio.readyState>=3 ? {id:current().id,position:audio.currentTime} : undefined
  const rank=s=>mix.rank(catalog,queue,current(),s.intent)
  const command=(s,action,data)=>request('/radio',{action,radioId:s.id,...data})

  function retire(s) {
    if (!s?.id) return
    command(s,'stop').catch(()=>{})
    s.id=null
  }

  function action(label) {
    const button=$('startRadio')
    button.setAttribute('aria-label',label)
    if (label==='Update radio') icon(button,'arrow')
    else button.textContent=label
  }

  function stop() {
    retire(run)
    run=null
    mix.stop(queue)
    $('tuning').hidden=true
    $('nowMood').textContent=''
    action('Start radio')
    $('prompt').placeholder='Your mood…'
    status('')
  }

  function enqueue(song) {
    queue.push({...song,auto:true,ready:true})
  }

  function refill() {
    const s=run
    if (!s) return
    for (let i=queue.length-1;i>=0;i--) {
      const item=queue[i]
      if (item.auto && (item.id===current()?.id || item.rating==='dislike')) queue.splice(i,1)
    }
    if (s.turn || queue.length) return
    const ranked=rank(s)
    const next=ranked.matches.find(song=>!s.id || !ranked.recent.includes(song.id))
    if (next) enqueue(next)
    else if (!current() && s.advanced && s.id) {
      action('Resume')
      status('No more matches.')
    }
    else if (!current() && !s.id) status(s.failed ? 'Radio unavailable. Try a different mood.' : 'No saved match. Try another mood.')
  }

  function fallback(s) {
    if (s!==run || !s.id || s.submitted) return
    retire(s)
    s.turn=null
    s.failed=true
    s.intent.original=false
    status('Radio unavailable. Saved songs only.')
    refill()
    render()
  }

  async function plan(s,sample) {
    if (s!==run || !s.id || s.paused || s.turn || queue.length || busy()) return
    const {candidates,recent}=rank(s)
    const turn=s.turn=crypto.randomUUID()
    const live=()=>s===run && s.turn===turn && !s.paused
    const {choices}=s.intent
    s.planned=sample?.id
    status('Tuning…')
    try {
      const answer=await command(s,'plan',{...s.intent,candidates,recent,turn,playback:sample})
      if (!live() || !answer) return
      if (queue.length || busy() || (sample ? playback()?.id!==sample.id : current() || document.hidden)) {
        s.turn=null
        status(current() || queue.length ? '' : 'Update to continue.')
        return
      }
      if (answer.pick) {
        if (!rank(s).candidates.includes(answer.pick)) throw Error()
        complete(s,catalog.get(answer.pick).song)
      } else {
        if (!answer.prompt) throw Error()
        s.submitted={radioId:s.id,requestId:turn,prompt:answer.prompt,choices,seconds:s.seconds}
        await collect(s,false)
      }
    } catch {
      if (live()) fallback(s)
    }
  }

  // Pausing revokes permission for further spending. A submitted request
  // still owns its status reads until Stop, a new mood or sign-out.
  async function collect(s,checkOnly) {
    const track=s.submitted
    const owned=()=>run===s && s.submitted===track && s.turn===track.requestId
    status(checkOnly ? 'Checking status…' : 'Composing…')
    try {
      const song=await compose(track,owned,checkOnly)
      if (owned() && song) complete(s,song)
    } catch (error) {
      if (!owned()) return
      if (!error.status) {
        status('Connection lost.')
        $('checkRadio').hidden=false
      } else {
        s.submitted=s.turn=null
        fallback(s)
      }
    }
  }

  $('checkRadio').onclick=()=>{
    if (run?.submitted && !$('checkRadio').hidden) collect(run,true)
  }

  function complete(s,song) {
    const autoplay=!s.paused && !document.hidden
    s.intent.original=false
    action('Update radio')
    s.turn=s.submitted=null
    status('')
    if (song.rating!=='dislike' && song.id!==current()?.id && !queue.some(item=>item.id===song.id)) enqueue(song)
    if (!current() && queue[0]?.ready) advance(queue.shift(),false,autoplay)
    else render()
  }

  function start(input,choices,allowPaid,seconds='dynamic') {
    if (!input.trim() && !choices && (run?.turn || run?.starting)) return
    if (run && current() && !input.trim() && !choices) {
      status('Enter a new mood to update radio.')
      return
    }
    const resume=run && !current() && !input.trim() && !choices
    const intent=resume ? run.intent : steer(run?.intent,input,choices)
    stop()
    const paid=allowPaid && !$('savedOnly').checked
    if (!paid) intent.original=false
    const s=run={intent,seconds,id:paid ? crypto.randomUUID() : null}
    $('tuning').hidden=false
    $('nowMood').textContent=[intent.mood,describe(intent.choices)].filter(Boolean).join(' · ') || 'For you'
    action('Update radio')
    $('prompt').placeholder='Change the mood…'
    const sample=playback()
    const initialGap=!current() && !queue.length
    if (s.id) {
      s.starting=true
      status('Starting…')
      s.ready=command(s,'start',{playback:sample})
      s.ready.then(ok=>{
        s.starting=false
        if (!ok || run!==s || !s.id || s.paused) return
        if (!s.turn) status('')
        if (initialGap && !current() && !queue.length && !document.hidden && !s.advanced) plan(s)
        else if (sample) progress(true)
      }).catch(()=>fallback(s))
    }
    refill()
    if (!current() && queue[0]?.ready) advance()
    else render()
  }

  function pause() {
    const s=run
    if (!s?.id || s.paused) return
    s.paused=true
    s.starting=false
    s.sample=null
    if (!s.submitted) {
      s.turn=null
      if (!current()) action('Resume')
      status(current() ? '' : 'Tap Resume to continue.')
    }
    const pause=command(s,'pause')
    s.ready=pause.catch(()=>{ if (!s.submitted) fallback(s) })
  }

  function progress(begin=false) {
    const s=run
    const sample=playback()
    if (!s?.id || !sample) return
    if (s.paused) {
      if (!begin) return
      s.paused=false
      action('Update radio')
      if (!s.submitted) status('')
      s.ready=s.ready.then(()=>s===run && s.id && command(s,'resume'))
      s.ready.catch(()=>fallback(s))
    }
    if (!begin && !s.sample) return
    const changed=s.sample?.id!==sample.id
    if (!changed && sample.position-s.sample.position<3) return
    const elapsed=performance.now()-(s.at || 0)
    s.at=performance.now()
    s.sample=sample
    s.ready=s.ready.then(ok=>{
      if (!ok || s!==run || !s.id || s.paused || s.sample!==sample || playback()?.id!==sample.id) return ok
      if (!changed && elapsed>=2500 && elapsed<15000 && !s.turn && !queue.length && !busy() && s.planned!==sample.id) {
        plan(s,sample)
        return ok
      }
      return command(s,'progress',{playback:sample})
    }).catch(()=>fallback(s))
  }

  function change(next) {
    const s=run
    if (!s?.id) return
    s.advanced=true
    s.sample=null
    s.planned=null
    // A track transition ends the old playback permission immediately, even
    // if no successor is ready. A submitted recording can still be saved.
    if (s.turn) {
      pause()
      if (!s.submitted) status('')
    }
  }

  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && run?.id && !playback()) pause()
  })
  $('stopRadio').onclick=()=>{
    stop()
    audio.pause()
    render()
  }
  try { $('savedOnly').checked=localStorage.getItem('savedOnly')==='true' } catch {}
  function updateCue() {
    $('cue').textContent=$('savedOnly').checked ? 'Saved songs only' : 'New songs use credits'
  }
  $('savedOnly').onchange=()=>{
    try { localStorage.setItem('savedOnly',String($('savedOnly').checked)) } catch {}
    updateCue()
    if (run && $('savedOnly').checked) {
      retire(run)
      if (!run.submitted) {
        run.turn=null
        status('')
      }
      run.intent.original=false
      refill()
      render()
    }
  }
  updateCue()
  return {get active(){ return Boolean(run) },get pending(){ return run?.submitted },start,stop,pause,progress,change,refill,hold(){ if (run) run.planned=current()?.id }}
}
