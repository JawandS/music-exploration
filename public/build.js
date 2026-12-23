const options = {
  bass:['Light','Balanced','Heavy'],
  pace:['Slow','Medium','Fast'],
  energy:['Calm','Steady','Intense'],
  voice:['Instrumental','Sung','Rap']
}
const capital = text => text[0].toUpperCase()+text.slice(1)
export function describe(choices={}) {
  const {bass,pace,energy,voice,style,mood,instruments} = choices
  return [bass && capital(bass)+' bass',pace && capital(pace)+' pace',energy && capital(energy)+' energy',
    voice && capital(voice),style,mood,instruments].filter(Boolean).join(' · ')
}

export function builder() {
  const $ = id => document.getElementById(id)
  const fields = {style:$('style'), mood:$('moodText'), instruments:$('instruments')}
  let editing={}, selected, version=0
  function showPhoto(photo) {
    selected=photo
    $('preview').hidden=$('removePhoto').hidden=!photo
    $('attach').lastElementChild.textContent=photo ? 'Replace photo' : 'Add photo'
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
  function update() {
    for (const button of $('options').querySelectorAll('button')) {
      button.setAttribute('aria-pressed',editing[button.name]===button.value)
    }
    $('readback').textContent = describe(editing)
  }
  function load(choices) {
    editing = {...choices}
    for (const [key,input] of Object.entries(fields)) input.value = editing[key] || ''
    update()
  }
  for (const [key,labels] of Object.entries(options)) {
    const group = document.createElement('fieldset')
    const legend = document.createElement('legend')
    legend.textContent = capital(key)
    group.append(legend)
    for (const label of labels) {
      const button = document.createElement('button')
      button.textContent = label
      button.name = key
      button.value = label.toLowerCase()
      button.onclick = () => {
        if (editing[key]===button.value) delete editing[key]
        else editing[key] = button.value
        update()
      }
      group.append(button)
    }
    $('options').append(group)
  }
  for (const [key,input] of Object.entries(fields)) {
    input.oninput = () => {
      if (input.value.trim()) editing[key] = input.value.trim()
      else delete editing[key]
      update()
    }
  }
  $('resetChoices').onclick=()=>load()
  return {
    get:()=>Object.keys(editing).length ? {...editing} : undefined,
    photo:()=>selected,
    set(choices,photo){ version++; load(choices); showPhoto(photo) },
    reset(){
      this.set()
      $('description').value=''
      $('soundChoices').open=false
      $('buildError').textContent=''
    }
  }
}
