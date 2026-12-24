// The private record lives only in this disclosure. Its parent is removed on
// lock, navigation and track change. Ignore any read finishing after removal.
const labels={voice:'Vocals',manual:'Your choice',idea:'New idea',preset:'Starter',text:'Description',
  enhanced:'Enhanced',direct:'Direct brief',reuse:'Reused arrangement',preview:'Approved preview'}
const label=value=>Object.hasOwn(labels,value)?labels[value]:value?value[0].toUpperCase()+value.slice(1):'Unknown'
function add(parent,tag,text) {
  const el=document.createElement(tag)
  if (text!==undefined) el.textContent=text
  parent.append(el)
  return el
}
function fold(parent,name) {
  const el=add(parent,'details')
  add(el,'summary',name)
  return el
}
function row(parent,key,value) {
  const item=add(parent,'div')
  add(item,'dt',key)
  add(item,'dd',value ?? 'Unavailable')
  return item
}
function list(parent) {return add(parent,'dl')}
function controls(parent,data) {
  const {choices={},decision={},legacy}=data
  const {sources={},changes={}}=decision
  const rows=list(parent)
  for (const field of new Set(['voice',...Object.keys(choices),...Object.keys(changes)])) {
    const change=changes[field]
    const value=choices[field]
    const source=sources[field] ? label(sources[field]) : data.parent?'Reused arrangement':'Source unknown'
    const current=value ? (['style','mood','texture','instruments'].includes(field)?value:label(value))+' · '+source : legacy?'Unavailable':'No control set'
    const line=row(rows,label(field),current)
    if (change) add(line,'small',label(change.from)+' ('+label(change.source)+') · '+
      (change.resolution==='control'?'Kept control over text':change.source==='manual'?'Chose description':'Updated from description'))
  }
  row(rows,'Length',(data.mode==='dynamic'?'Dynamic → ':Number.isInteger(data.mode)?data.mode+' s → ':'')+
    data.seconds+' s'+(data.fallback?' (fallback)':''))
}
function process(parent,data) {
  const pane=fold(parent,'How it was made')
  const rows=list(pane)
  row(rows,'Method',data.path?label(data.path):undefined)
  row(rows,'Jinx',data.version)
  if (data.slot) row(rows,'Listening period',label(data.slot))
  row(rows,'Input photo',data.photo===undefined?undefined:data.photo?'Used':'None')
  if (data.title) row(rows,'Title',data.title+(data.explicitTitle?' · Supplied':''))
  if (data.parent) row(rows,'Source ID',data.parent)
  for (const edit of data.edits || []) {
    if (edit.fresh) row(rows,'Variation','New seed')
    if (edit.tweak) row(rows,'Change',edit.tweak+' · '+edit.from+' → '+edit.value)
  }
  if (data.prompt) row(rows,'Request',data.prompt)
  if (data.decision?.effective!==undefined && data.decision.effective!==data.prompt)
    row(rows,'After resolving choices',data.decision.effective || 'Controls only')
  if (data.brief) row(rows,'Expanded brief',data.brief)
  for (const [i,a] of (data.attempts || []).entries()) {
    const p=a.parameters
    row(rows,(i+1)+'. '+label(a.stage),label(a.outcome)+' · '+p.model+' · '+p.reasoning.effort+' reasoning · '+p.max_output_tokens+' token limit · store '+p.store)
  }
  if (data.hints) {
    const hints=Object.entries(data.hints).filter(([,v])=>String(v)).map(([k,v])=>label(k)+' · '+[v].flat().join(', '))
    if (data.legacyDefaults) hints.push('Private defaults enabled')
    row(rows,'Taste hints sent',hints.join('\n') || 'None')
  }
}
function request(parent,data) {
  if (!data.music) return add(parent,'p','Music request unavailable.')
  const pane=fold(parent,data.legacy?'Saved arrangement':'Music request')
  const {body,query}=data.music
  const rows=list(pane)
  row(rows,'Model',body.model_id)
  row(rows,'Format',query.output_format)
  row(rows,'Seed',body.seed ?? 'Not supplied')
  row(rows,'Timestamps',body.with_timestamps?'Requested':'Not requested')
  row(rows,'Instrumental',data.instrumental===undefined?'Not specified':data.instrumental?'Yes':'No')
  if (body.prompt) row(rows,'Direct brief',body.prompt)
  add(pane,'p','These instructions describe the request. Performances can vary.')
  const copy=add(pane,'button',data.legacy?'Copy arrangement JSON':'Copy request JSON')
  const status=add(pane,'small')
  status.setAttribute('role','status')
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(JSON.stringify(data.music,null,2))
      status.textContent='Copied'
    } catch { status.textContent='Copy failed. Check clipboard access and try again.' }
  }
  for (const [i,part] of (body.composition_plan?.chunks || []).entries()) {
    const section=list(fold(pane,'Section '+(i+1)+' · '+part.duration_ms/1000+' s'))
    row(section,'Lyrics',part.text || 'None')
    row(section,'Positive styles',part.positive_styles.join('\n'))
    row(section,'Negative styles',part.negative_styles.join('\n') || 'None')
    row(section,'Adherence',part.context_adherence)
  }
}
export function generation(parent,id,read) {
  const pane=fold(parent,'Generation settings')
  pane.className='generation'
  const body=add(pane,'div')
  let ticket=0
  pane.ontoggle=async()=>{
    const current=++ticket
    body.replaceChildren()
    if (!pane.open) return
    body.setAttribute('aria-busy','true')
    body.textContent='Loading…'
    try {
      const data=await read('/songs/'+id+'/generation')
      if (!data || !pane.isConnected || ticket!==current) return
      body.replaceChildren()
      controls(body,data)
      if (data.legacy) add(body,'p','Older recording. Some settings were not saved.')
      process(body,data)
      request(body,data)
    } catch {
      if (ticket===current) body.textContent='Settings unavailable. Reopen to retry.'
    } finally { if (ticket===current) body.removeAttribute('aria-busy') }
  }
}
