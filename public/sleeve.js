// Numeric geometry only. No song text, photos or external resources.
export function sleeve(id) {
  let seed=1
  for (const c of id) seed=Math.imul(seed^c.charCodeAt(0),16777619)
  const pick=n=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)%n
  const hue=pick(360), accent=(hue+100+pick(160))%360
  const sun=60+pick(136), horizon=80+pick(55)
  const hills=Array.from({length:7},(_,i)=>{
    const y=horizon+i*18
    return `<path fill="hsl(${hue+i*7},55%,${55-i*7}%)" d="M0 ${y+pick(40)} Q60 ${y-70+pick(90)} 128 ${y} T256 ${y-24+pick(50)} V256 H0Z"/>`
  })
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="hsl(${hue},62%,23%)"/>
      <stop offset=".55" stop-color="hsl(${accent},88%,73%)"/>
    </linearGradient>
    <rect width="256" height="256" fill="url(#sky)"/>
    <circle cx="${sun}" cy="${horizon-28}" r="${32+pick(25)}" fill="#fff3cf"/>
    ${hills.join('')}
  </svg>`
  return 'data:image/svg+xml,'+encodeURIComponent(svg)
}

// Retry only the existing private read. Never ask the provider for new art.
// The owner predicate also prevents a late response painting another track.
export function loadCover(image,id,owns,ready,failed) {
  let retries=0
  function retry() {
    if (!owns()) return
    const delay=[600,1800,4500][retries++]
    if (!delay || document.hidden) return failed()
    setTimeout(()=>{
      if (!owns()) return
      if (document.hidden) return failed()
      load()
    },delay)
  }
  function load() {
    image.src='/songs/'+id+'/cover'+(retries ? '?retry='+retries : '')
    if (ready) image.decode().then(()=>{
      if (owns()) ready()
    },retry)
    else image.onerror=retry
  }
  load()
}
