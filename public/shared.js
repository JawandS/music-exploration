import {repeatOne} from './ui.js'
import {lyricsReader} from './lyrics.js'
import {playerArt} from './art.js'

repeatOne(document.querySelector('audio'))
const art=playerArt(document.querySelector('audio'),null,document.querySelector('main img'))
document.addEventListener('visibilitychange',()=>document.hidden ? art.suspend() : art.resume())

const button=document.querySelector('#lyrics')
if(button) {
  const reader=lyricsReader(document.querySelector('audio'),location.pathname+'/lyrics')
  reader.update({title:document.querySelector('h1').textContent,supported:button.dataset.supported==='true'})
  button.hidden=false
}
