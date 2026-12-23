const install = document.getElementById('install')
const standalone = matchMedia('(display-mode: standalone)')
let offer
function clearOffer() {
  offer=null
  install.hidden=true
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault()
  if (standalone.matches) return
  offer=event
  install.hidden=false
})
window.addEventListener('appinstalled',clearOffer)
standalone.addEventListener('change',clearOffer)
install.onclick=async()=>{
  const prompt=offer
  clearOffer()
  if (prompt) {
    try { await prompt.prompt() }
    catch { /* Installation remains available through the browser menu. */ }
  }
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{})
}
