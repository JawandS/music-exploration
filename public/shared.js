import {playerArt} from './art.js'

const art=playerArt(document.querySelector('audio'),null,document.querySelector('main img'))
document.addEventListener('visibilitychange',()=>document.hidden ? art.suspend() : art.resume())
