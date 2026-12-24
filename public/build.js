import {disagreements,clearText,maxDescription} from './choices.js'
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

export function builder(syncCreate) {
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
  // Keep the original control values separate from what the listener sees
  // so a text edit can be evaluated again, including after Undo or retry.
  const description=$('description')
  const groups={}
  let sources={}, decisions={}, chosen, undo, palette=[], idea='', current
  const snapshot=()=>({editing:{...editing},sources:{...sources},decisions:{...decisions},chosen,words:original().trim()})
  function original() {
    return idea ? description.value.replace(idea,'').replace(/^\n/,'') : description.value
  }
  function restore(prior) {
    sources={...prior.sources}
    decisions=original().trim()===prior.words ? {...prior.decisions} : {}
    chosen=prior.chosen
    load(prior.editing)
  }
  function remember() {
    $('buildBody').dispatchEvent(new Event('soundedit'))
    undo={...snapshot(),idea,description:description.value}
  }
  function selection() {
    const choices={...editing}, origins={}, overrides=[], changes={}, pending=[]
    for (const key of Object.keys(choices)) origins[key]=sources[key]
    // Do not parse or rewrite an oversized paste while it is being edited.
    const conflicts=description.value.length>maxDescription ? [] : disagreements(editing,original())
    for (const {field,value} of conflicts) {
      const source=sources[field]
      const resolution=source==='manual' ? decisions[field] : 'text'
      if (!resolution) {
        pending.push({field,value})
        continue
      }
      changes[field]={from:editing[field],source,resolution}
      if (resolution==='control') overrides.push(field)
      else if (value) {
        choices[field]=value
        origins[field]='text'
      } else {
        delete choices[field]
        delete origins[field]
      }
    }
    return {choices,sources:origins,overrides,changes,pending}
  }
  const label=key=>key==='voice'?'Vocals':capital(key)
  function ask({field,value}) {
    const row=document.createElement('div')
    row.className='decision'
    row.setAttribute('role','group')
    row.setAttribute('aria-label',label(field)+' conflict')
    for (const [action,text] of [['text',value?'Use '+value:'Use description'],['control','Keep '+editing[field]]]) {
      const button=document.createElement('button')
      button.textContent=text
      button.onclick=()=>{
        remember()
        decisions[field]=action
        update()
        const group=groups[field]
        const focus=group.querySelector('[aria-pressed=true]') || group.querySelector('button')
        focus.focus({preventScroll:true})
      }
      row.append(button)
    }
    groups[field].after(row)
  }
  function update() {
    current=selection()
    const {choices,pending}=current
    // A generated cue must neither veto a later tap nor mask a confirmed
    // override by making the combined text look like a mixed request.
    if (idea && description.value.length<=maxDescription) {
      const clashes=disagreements(choices,idea).map(c=>c.field)
      clashes.push(...current.overrides)
      for (const key of Object.keys(current.changes)) if (!choices[key]) clashes.push(key)
      if (clashes.length) {
        const start=description.value.indexOf(idea)
        const end=start+idea.length
        idea=clearText(idea,clashes).trim()
        const skip=!idea && description.value[end]==='\n' ? 1 : 0
        description.setRangeText(idea,start,end+skip,'preserve')
      }
    }
    syncCreate()
    $('undoSound').hidden=!undo
    $('resetChoices').disabled=!Object.keys(editing).length
    for (const node of $('starters').children) node.setAttribute('aria-pressed',chosen===node.value)
    for (const button of document.querySelectorAll('#options fieldset button,#extras fieldset button')) {
      button.setAttribute('aria-pressed',choices[button.name]===button.value)
    }
    for (const row of document.querySelectorAll('#buildBody .decision')) row.remove()
    for (const item of pending) ask(item)
    const field=pending[0]?.field
    const cue=field ? label(field)+(field==='voice'?' differ':' differs')+' from your description.' : 'Generation uses credits'
    if ($('costCue').textContent!==cue) $('costCue').textContent=cue
    const action=field?'Review':'Generate'
    if ($('add').textContent!==action) $('add').textContent=action
    const summary=$('soundChoices').querySelector('summary')
    summary.textContent=choices.pace && choices.energy ? capital(choices.pace)+' · '+capital(choices.energy) : 'More sound'
    summary.setAttribute('aria-label','More sound choices · '+summary.textContent)
    $('readback').textContent = describe({...choices,bass:null,voice:null,groove:null})
  }
  function load(choices) {
    editing = {...choices}
    for (const [key,input] of Object.entries(fields)) input.value = editing[key] || ''
    update()
  }
  for (const [key,labels] of Object.entries(options)) {
    const group = document.createElement('fieldset')
    const legend = document.createElement('legend')
    groups[key]=group
    legend.textContent = label(key)
    group.append(legend)
    for (const label of labels) {
      const button = document.createElement('button')
      button.textContent = label==='Instrumental'?'None':label
      if (label==='Instrumental') button.setAttribute('aria-label','None (instrumental)')
      button.name = key
      button.value = label.toLowerCase()
      button.onclick = () => {
        remember()
        sources[key]='manual'
        delete decisions[key]
        if (current.choices[key]===button.value) delete editing[key]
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
      sources[key]='manual'
      undo=null
      if (input.value.trim()) editing[key] = input.value.trim()
      else delete editing[key]
      update()
    }
  }
  $('resetChoices').onclick=()=>{remember();sources={};decisions={};chosen=null;load()}
  $('undoSound').onclick=()=>{
    if (!undo) return
    const prior=undo
    undo=null
    $('buildBody').dispatchEvent(new Event('soundedit'))
    if (prior.description!==undefined) {
      description.value=prior.description
      idea=prior.idea
    }
    restore(prior)
  }
  update()
  return {
    original,
    review(){
      if (!current.pending.length) return false
      const group=groups[current.pending[0].field]
      if ($('extras').contains(group)) $('soundChoices').open=true
      const row=group.nextElementSibling
      row.querySelector('button').focus({preventScroll:true})
      row.scrollIntoView({block:'center'})
      return true
    },
    request(fixed=false){
      const {choices,sources,overrides,changes}=current
      const keys=Object.keys(choices).filter(field=>!fixed || sources[field]!=='idea')
      const select=values=>Object.fromEntries(keys.map(key=>[key,values[key]]))
      return {choices:keys.length?select(choices):undefined,sources:select(sources),overrides,changes}
    },
    draft(){return {sound:snapshot(),idea}},
    suggest(reply,result){
      const prior=snapshot(),lastUndo=undo,previous=idea,before=description.value
      const choices={...editing}
      for (const [key,value] of Object.entries(reply.choices)) {
        if (current.choices[key] && current.sources[key]!=='idea') continue
        sources[key]='idea'
        delete decisions[key]
        choices[key]=value
      }
      idea=reply.prompt
      description.value=result
      undo=null
      load(choices)
      return ()=>{idea=previous;description.value=before;undo=lastUndo;restore(prior)}
    },
    reconcile(){
      if (!description.value.includes(idea)) idea=''
      if (undo) {
        delete undo.description
        undo.decisions={}
      }
      decisions={}
      update()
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
          chosen=chosen===name ? null : name
          const values=chosen ? {...preset} : {}
          const next=Object.fromEntries(Object.keys(values).map(key=>[key,'preset']))
          for (const [key,source] of Object.entries(sources)) {
            if (source!=='manual') continue
            next[key]=source
            if (editing[key]) values[key]=editing[key]
            else delete values[key]
          }
          sources=next
          load(values)
        }
        return node
      }))
      update()
    },
    photo:()=>selected,
    set(track){
      version++
      undo=null
      description.value=track.prompt
      idea=track.idea || ''
      restore(track.sound || {editing:track.choices,sources:Object.fromEntries(Object.keys(track.choices||{}).map(key=>[key,'preset']))})
      showPhoto(track.photo)
    },
    reset(){
      this.set({prompt:''})
      $('soundChoices').open=false
      $('buildError').textContent=''
    }
  }
}
