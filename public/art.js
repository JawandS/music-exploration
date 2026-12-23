// The gallery owns only the sleeve. Playback and media controls use the track.
export function gallery() {
  const frame = document.querySelector('#art')
  const caption = document.querySelector('#artTitle')
  const toggle = document.querySelector('#pin')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const images = new Map(), failed = new Set()
  let songs = [], current, priority, timer, playing, epoch = 0, paused = false, suspended = false
  const hidden = () => document.hidden || suspended
  const rotating = () => !hidden() && !paused && !motion.matches && songs.length > 1

  function load(song) {
    if (images.has(song.id)) return images.get(song.id)
    const image = document.getElementById('saved-'+song.id)?.querySelector('img') || new Image()
    image.loading = 'eager'
    if (!image.src) image.src = '/songs/'+song.id+'/cover'
    const decoded = image.decode().then(()=>image,()=>{
      if (images.get(song.id)===decoded) failed.add(song.id)
      return null
    })
    images.set(song.id,decoded)
    if (images.size > 4) images.delete(images.keys().next().value)
    return decoded
  }

  function next() {
    const start = songs.indexOf(current)
    for (let i=1;i<=songs.length;i++) {
      const item = songs[(start+i)%songs.length]
      if (item !== current && !failed.has(item.id)) return item
    }
  }

  function schedule() {
    clearTimeout(timer)
    const item = next()
    toggle.hidden = motion.matches || songs.length<2 || !current
    toggle.setAttribute('aria-pressed',String(paused))
    toggle.setAttribute('aria-label',paused ? 'Resume artwork rotation' : 'Pause artwork rotation')
    toggle.textContent = paused ? '↻' : 'Ⅱ'
    frame.classList.toggle('still',!rotating())
    if (!rotating() || !item) return
    load(item)
    timer = setTimeout(()=>show(item),15000)
  }

  async function show(song) {
    clearTimeout(timer)
    const ticket = ++epoch
    if (hidden() || !song || song === current || failed.has(song.id)) return schedule()
    const image = await load(song)
    if (ticket !== epoch || hidden()) return
    if (!image) {
      failed.add(song.id)
      const alternative = next()
      if (!paused && alternative) return show(alternative)
      return schedule()
    }
    current = song
    const layer = document.createElement('canvas')
    layer.width = layer.height = 768
    layer.getContext('2d').drawImage(image,0,0,768,768)
    const previous = frame.lastElementChild
    frame.replaceChildren(...(previous ? [previous] : []),layer)
    frame.hidden = false
    caption.textContent = 'Art · ' + song.title
    if (previous && !motion.matches && !paused) {
      const fade = layer.animate([{opacity:0},{opacity:1}],{duration:2200,easing:'ease-in-out'})
      fade.onfinish = () => previous.remove()
    } else previous?.remove()
    schedule()
  }

  function update(active,library) {
    let fresh
    if (library) {
      const prior = new Map(songs.map(song=>[song.id,song]))
      songs = library.filter(song=>song.cover).map(({id,title})=>prior.get(id) || {id,title})
      fresh = songs.find(item=>!prior.has(item.id))
    }
    const target = songs.find(song=>song.id===active?.id)
    const changed = target && (priority !== target || playing !== active)
    playing = active
    priority = target
    if (hidden()) return
    if (changed) return show(target)
    if (fresh && !paused && (!motion.matches || !target)) return show(fresh)
    if (!current && songs.length) return show(target || next())
  }

  function suspend() {
    suspended = true
    epoch++
    clearTimeout(timer)
    frame.classList.add('still')
    for (const animation of frame.getAnimations({subtree:true})) animation.pause()
  }

  function resume() {
    suspended = false
    for (const id of failed) images.delete(id)
    failed.clear()
    if (rotating()) for (const animation of frame.getAnimations({subtree:true})) animation.play()
    if (priority && priority!==current && !paused) show(priority)
    else if (!current) show(next())
    else schedule()
  }

  function clear() {
    epoch++
    clearTimeout(timer)
    songs = []
    current = priority = playing = undefined
    paused = suspended = false
    images.clear()
    failed.clear()
    frame.replaceChildren()
    frame.hidden = toggle.hidden = true
    caption.textContent = ''
  }

  toggle.onclick = () => {
    epoch++
    paused = !paused
    for (const animation of frame.getAnimations({subtree:true})) {
      if (paused) animation.pause()
      else animation.play()
    }
    schedule()
  }
  motion.onchange = () => {
    epoch++
    if (motion.matches && priority) show(priority)
    else schedule()
  }
  return {update,clear,suspend,resume}
}
