import {vocalIntent,lyricBlock} from './choices.js'
function needsVoice(text) {
  return lyricBlock(text) || ['lyrics','texture'].includes(vocalIntent(text)) || /[“”]/.test(text)
}
const options = {
  groove:['Bouncy','Driving','Loose'],
  bass:['Light','Balanced','Heavy'],
  voice:['Instrumental','Chopped','Sung','Rap'],
  pace:['Slow','Medium','Fast'],
  energy:['Calm','Steady','Intense']
}
const capital = text => text[0].toUpperCase()+text.slice(1)
export function describe(choices={}) {
  const {bass,pace,energy,voice,style,mood,instruments,groove,texture} = choices
  return [bass && capital(bass)+' bass',pace && capital(pace)+' pace',energy && capital(energy)+' energy',
    voice && capital(voice),style,mood,instruments,groove,texture].filter(Boolean).join(' · ')
}

export function builder() {
  const $ = id => document.getElementById(id)
  const fields = {texture:$('texture'),style:$('style'), mood:$('moodText'), instruments:$('instruments')}
  let editing={}, selected, version=0
  function showPhoto(photo) {
    selected=photo
    $('preview').hidden=$('removePhoto').hidden=!photo
    $('attach').setAttribute('aria-label',photo ? 'Replace photo' : 'Add photo')
    if (photo) $('preview').src=photo
    else $('preview').removeAttribute('src')
    $('photoStatus').textContent=photo ? 'OpenAI uses this photo for the music. It becomes your private cover.' : ''
    $('add').removeAttribute('data-preparing')
  }
  $('attach').onclick=()=>$('photoInput').click()
  $('removePhoto').onclick=()=>{ version++; showPhoto() }
  $('sheet').addEventListener('dismissbuild',()=>{
    version++
    showPhoto(selected)
    $('photoInput').value=''
  })
  $('photoInput').onchange=async event=>{
    const file=event.target.files[0]
    event.target.value=''
    if (!file) return
    const ticket=++version
    $('add').dataset.preparing='true'
    $('photoStatus').textContent='Preparing photo…'
    try {
      if (file.size>12*1024*1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error()
      const image=await createImageBitmap(file,{imageOrientation:'from-image'})
      try {
        if (ticket!==version) return
        const canvas=document.createElement('canvas')
        const scale=Math.min(1,1024/Math.max(image.width,image.height))
        canvas.width=Math.max(1,Math.round(image.width*scale))
        canvas.height=Math.max(1,Math.round(image.height*scale))
        const ctx=canvas.getContext('2d')
        ctx.fillStyle='#fff'
        ctx.fillRect(0,0,canvas.width,canvas.height)
        ctx.drawImage(image,0,0,canvas.width,canvas.height)
        const photo=canvas.toDataURL('image/jpeg',.82)
        if (!photo.startsWith('data:image/jpeg;base64,') || photo.length>1048576) throw Error()
        showPhoto(photo)
      } finally { image.close() }
    } catch {
      if (ticket!==version) return
      $('photoStatus').textContent='Photo unchanged. Choose a JPG, PNG or WebP up to 12 MB.'
      $('add').removeAttribute('data-preparing')
    }
  }
  let manual=new Set(), generated=new Set(), chosen, undo, palette=[]
  const snapshot=()=>({editing:{...editing},manual:new Set(manual),generated:new Set(generated),chosen})
  function restore(prior) {
    manual=prior.manual
    chosen=prior.chosen
    generated=prior.generated
    load(prior.editing)
  }
  function remember() {
    $('buildBody').dispatchEvent(new Event('soundedit'))
    undo=snapshot()
  }
  function update() {
    $('undoSound').hidden=!undo
    $('resetChoices').disabled=!Object.keys(editing).length
    for (const node of $('starters').children) node.setAttribute('aria-pressed',chosen===node.value)

    for (const button of document.querySelectorAll('#options button,#extras button')) {
      button.setAttribute('aria-pressed',editing[button.name]===button.value)
    }
    const summary=$('soundChoices').querySelector('summary')
    summary.textContent=editing.pace && editing.energy ? capital(editing.pace)+' · '+capital(editing.energy) : 'More sound'
    summary.setAttribute('aria-label','More sound choices · '+summary.textContent)
    $('readback').textContent = describe({...editing,bass:null,voice:null,groove:null})
  }
  function load(choices) {
    editing = {...choices}
    for (const [key,input] of Object.entries(fields)) input.value = editing[key] || ''
    update()
  }
  for (const [key,labels] of Object.entries(options)) {
    const group = document.createElement('fieldset')
    const legend = document.createElement('legend')
    legend.textContent = key==='voice' ? 'Vocals' : capital(key)
    group.append(legend)
    for (const label of labels) {
      const button = document.createElement('button')
      button.textContent = label==='Instrumental'?'None':label
      if (label==='Instrumental') button.setAttribute('aria-label','None (instrumental)')
      button.name = key
      button.value = label.toLowerCase()
      button.onclick = () => {
        remember()
        generated.delete(key)
        manual.add(key)
        if (editing[key]===button.value) delete editing[key]
        else editing[key] = button.value
        update()
      }
      group.append(button)
    }
    $(['pace','energy'].includes(key)?'extras':'options').append(group)
  }
  for (const [key,input] of Object.entries(fields)) {
    input.oninput = () => {
      $('buildBody').dispatchEvent(new Event('soundedit'))
      manual.add(key)
      undo=null
      if (input.value.trim()) editing[key] = input.value.trim()
      else delete editing[key]
      update()
    }
  }
  $('resetChoices').onclick=()=>{remember();manual=new Set();generated.clear();chosen=null;load()}
  $('undoSound').onclick=()=>{
    if (!undo) return
    const prior=undo
    undo=null
    $('buildBody').dispatchEvent(new Event('soundedit'))
    restore(prior)
  }
  update()
  return {
    fixed(){ return Object.fromEntries(Object.entries(editing).filter(([field])=>!generated.has(field))) },
    suggest(choices){
      const prior=snapshot(), lastUndo=undo
      const fixed=this.fixed()
      generated=new Set(Object.keys(choices).filter(field=>!Object.hasOwn(fixed,field)))
      undo=null
      load(choices)
      return ()=>{undo=lastUndo;restore(prior)}
    },
    reconcile(text){
      if (!chosen || manual.has('voice')) return
      // A preset cannot silence words the listener types or dictates later.
      if (needsVoice(text) && editing.voice==='instrumental') {
        delete editing.voice
        update()
      }
    },
    clearPalette(){
      palette=[]
      $('starters').replaceChildren()
    },
    palette(next) {
      if (!next?.length || chosen || !$('buildBody').hidden && palette.length) return
      palette=next
      $('starters').replaceChildren(...palette.map(({name,...preset})=>{
        const node=document.createElement('button')
        node.textContent=name
        node.value=name
        node.onclick=()=>{
          remember()
          generated.clear()
          chosen=chosen===name ? null : name
          const values=chosen ? {...preset} : {}
          for (const key of manual) {
            if (editing[key]) values[key]=editing[key]
            else delete values[key]
          }
          if (values.voice==='instrumental' && !manual.has('voice') && needsVoice($('description').value)) delete values.voice
          load(values)
        }
        return node
      }))
      update()
    },
    get:()=>Object.keys(editing).length ? {...editing} : undefined,
    photo:()=>selected,
    set(choices,photo){ version++; generated.clear(); manual=new Set(Object.keys(choices||{}));chosen=undo=null; load(choices); showPhoto(photo) },
    reset(){
      this.set()
      $('description').value=''
      $('soundChoices').open=false
      $('buildError').textContent=''
    }
  }
}
