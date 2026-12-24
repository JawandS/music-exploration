import {readChoices,resolveText,groups,soundSchema,disagreements} from './public/choices.js'
import {validate} from './recipe.js'
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'

function check(ok) {
  if (!ok) throw Error('Check your sound choices again.')
}
const record=value=>value && typeof value==='object' && !Array.isArray(value)
const origins=['preset','idea','manual','text']

export function selection({choices:value,sources={},changes={},overrides=[]},prompt) {
  check(Array.isArray(overrides) && new Set(overrides).size===overrides.length && record(sources) && record(changes))
  const choices=readChoices(value,prompt,overrides)
  for (const [field,origin] of Object.entries(sources)) {
    check(choices && Object.hasOwn(choices,field) && origins.includes(origin))
  }
  for (const [key,item] of Object.entries(changes)) {
    check(groups.includes(key) && record(item) && Object.keys(item).length===3 &&
      origins.includes(item.source) && soundSchema[key].enum.includes(item.from) &&
      item.resolution===(overrides.includes(key)?'control':'text'))
  }
  if (overrides.length) {
    const conflicts=disagreements(choices,prompt)
    for (const field of overrides) check(conflicts.some(c=>c.field===field) && sources[field]==='manual')
  }
  const effective=resolveText(prompt,choices,overrides)
  if (overrides.length) readChoices(choices,effective)
  return {choices,decision:{sources,changes,overrides,effective}}
}

// Only the SDK body and the audio format belong in the copyable request.
// This write precedes dispatch. A crash before the journal's music marker
// leaves an unpublished file which a still-prepared job can safely replace.
export function snapshot(root,id,details,url,body) {
  const format=new URL(url).searchParams.get('output_format')
  const music={query:format?{output_format:format}:{},body:JSON.parse(body)}
  const path=join(root,id,'generation.json')
  writeFileSync(path+'.tmp',JSON.stringify({...details,music}),{mode:0o600,flush:true})
  renameSync(path+'.tmp',path)
}

export function settings(root,store,song) {
  const path=join(root,song.id,'generation.json')
  if (existsSync(path)) return JSON.parse(readFileSync(path,'utf8'))
  let recipe
  try { recipe=validate(store.recipe(song.id)) } catch { /* No frozen plan. */ }
  return {legacy:true,choices:recipe?.choices ?? song.choices,seconds:song.seconds,
    mode:recipe?.mode,instrumental:recipe?.instrumental,prompt:song.prompt,brief:song.refinedPrompt,
    ...(recipe && {music:{query:{output_format:recipe.format},body:recipe.payload},parent:recipe.parent,edits:recipe.changes})}
}
