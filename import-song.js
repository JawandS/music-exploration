import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,renameSync,rmSync,statfsSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {isDeepStrictEqual as same} from 'node:util'
import jpeg from 'jpeg-js'
import {validId,validTitle,titleTaken} from './library.js'
import {completeMp3} from './progressive.js'
import {performanceWords} from './performance.js'
import {selection} from './generation.js'
import {readChoices} from './public/choices.js'
import {traits,periods} from './public/profile.js'
import {validate} from './recipe.js'

const MiB=1024*1024
export const limits={'song.json':MiB,'generation.json':MiB,'recipe.json':MiB,'provider-id':128,
  'cover.jpg':4*MiB,'photo.jpg':4*MiB,'audio.mp3':16*MiB}
export const maxImport=23*MiB+2048
export const checksum=bytes=>createHash('sha256').update(bytes).digest('hex')
const check=ok=>{if (!ok) throw Error('Invalid recording bundle')}
const parse=data=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))
const record=o=>o && typeof o==='object' && !Array.isArray(o)
function fields(o,allowed) {
  check(record(o) && Object.keys(o).every(k=>allowed.split(' ').includes(k)))
}

// Public playback serves the original bytes. Accept the station encoder's
// minimal software tag, never an arbitrary local ID3 tag or JPEG comments.
function checkAudio(audio,seconds) {
  check(completeMp3(audio,seconds))
  if (audio.toString('ascii',0,3)!=='ID3') return
  check(audio.subarray(0,6).equals(Buffer.from('494433040000','hex')))
  const end=10+audio[9]
  check(!audio[6] && !audio[7] && !audio[8] && end<=128)
  check(audio.toString('latin1',10,14)==='TSSE' && !audio[18] && !audio[19] && audio[20]===3)
  const size=audio.readUInt32BE(14)
  check(size>1 && 20+size<=end && /^Lavf[0-9.]+\x00*$/.test(audio.toString('latin1',21,20+size)))
  check(audio.subarray(20+size,end).every(x=>x===0))
}
function checkImage(image) {
  check(image.readUInt16BE(0)===0xffd8 && image.readUInt16BE(image.length-2)===0xffd9)
  // Keep the generated cover's C2PA manifest. Reject camera metadata,
  // comments, appended data and unrecognized application segments.
  for (let i=2;i<image.length;) {
    i=image.indexOf(255,i)
    check(i!==-1)
    const marker=image[i+1]
    if (marker===217) {check(i===image.length-2);break}
    if (marker===255) {i++;continue}
    if (marker===0 || (marker>=208 && marker<=215)) {i+=2;continue}
    const size=image.readUInt16BE(i+2)
    check(size>=2 && i+2+size<=image.length && marker!==254)
    if (marker>=224 && marker<=239) {
      const field=image.subarray(i+4,i+2+size)
      check((marker===224 && size===16 && field.toString('latin1',0,5)==='JFIF\0') ||
        (marker===235 && field.toString('latin1',0,2)==='JP' && field.includes('jumb') && field.includes('c2pa')))
    }
    i+=size+2
  }
  jpeg.decode(image,{maxResolutionInMP:2,maxMemoryUsageInMB:64,tolerantDecoding:false})
}

const string=v=>typeof v==='string'
function provenance(song,audit) {
  const {prompt,refinedPrompt,seconds,choices}=song
  check(song.submittedPrompt===undefined || (string(song.submittedPrompt) && song.submittedPrompt===refinedPrompt))
  check(['reusable','enhance','estimated','durationFallback','coverFailed','photoCover','costPending','refineFailed']
    .every(k=>song[k]===undefined || typeof song[k]==='boolean'))
  check(['explicitTitle','instrumental','legacyDefaults','fallback'].every(k=>audit[k]===undefined || typeof audit[k]==='boolean'))
  check(audit.slot===undefined || periods.includes(audit.slot))
  check(audit.version===undefined || (string(audit.version) && /^\d+\.\d+\.\d+$/.test(audit.version)))
  check(audit.mode===undefined || audit.mode==='dynamic' || audit.mode===seconds)
  if (audit.hints!==undefined) {
    fields(audit.hints,'terms avoid match '+Object.keys(traits).join(' '))
    for (const v of Object.values(audit.hints)) check(string(v) || (Array.isArray(v) && v.every(string)))
  }
  if (choices) check(same(readChoices(choices),choices))
  if (audit.decision!==undefined) {
    fields(audit.decision,'sources changes overrides effective')
    check(same(selection({...audit.decision,choices},prompt).decision,audit.decision))
  }
  if (audit.path==='direct') {
    check(song.enhance===false && refinedPrompt===null && !audit.photo && !choices && !audit.decision && !audit.parent && prompt.trim() && prompt.length<=4100)
  } else if (audit.path==='reuse') {
    check(validId(audit.parent) && refinedPrompt===null && !audit.photo && !audit.decision)
  } else check(song.enhance!==false && string(refinedPrompt) && refinedPrompt.trim() && !audit.parent)
  if (audit.edits!==undefined) {
    check(Array.isArray(audit.edits) && audit.edits.length<=2)
    for (const edit of audit.edits) {
      fields(edit,'fresh tweak index from value')
      check(same(edit,{fresh:true}) || (Number.isInteger(edit.index) && [edit.tweak,edit.from,edit.value].every(string)))
    }
  }
  check(Array.isArray(audit.attempts) && audit.attempts.length<=8)
  for (const attempt of audit.attempts) {
    fields(attempt,'stage outcome parameters diagnostic elapsedMs issues')
    fields(attempt.parameters,'model store reasoning max_output_tokens')
    fields(attempt.parameters.reasoning,'effort')
    check([attempt.stage,attempt.outcome,attempt.parameters.model,attempt.parameters.reasoning.effort].every(string))
    check(attempt.parameters.store===false && Number.isInteger(attempt.parameters.max_output_tokens))
    if (attempt.diagnostic) fields(attempt.diagnostic,'rule section phase')
    if (attempt.issues) {
      check(Array.isArray(attempt.issues))
      for (const issue of attempt.issues) fields(issue,'reason section target')
    }
  }
}

// A bounded manifest and fixed sequence of bytes, never client file paths
// or an archive. Validate the same bytes on both sides of the transfer.
export function pack(files) {
  const manifest=Object.entries(files).map(([name,data])=>({name,size:data.length,sha256:checksum(data)}))
  return Buffer.concat([Buffer.from(JSON.stringify(manifest)+'\n'),...Object.values(files)])
}

export function unpack(bytes) {
  const end=bytes.indexOf(10)
  check(end>0 && end<2048 && bytes.length<=maxImport)
  const manifest=parse(bytes.subarray(0,end))
  check(Array.isArray(manifest) && manifest.length<=6)
  const files=Object.create(null)
  let offset=end+1
  for (const item of manifest) {
    fields(item,'name size sha256')
    const {name,size,sha256}=item
    check(typeof name==='string' && Object.hasOwn(limits,name) && !files[name])
    check(Number.isSafeInteger(size) && size>0 && size<=limits[name])
    const data=bytes.subarray(offset,offset+size)
    check(data.length===size && checksum(data)===sha256)
    files[name]=data
    offset+=size
  }
  check(offset===bytes.length && files['song.json'] && files['generation.json'] && files['audio.mp3'])
  const song=parse(files['song.json']),audit=parse(files['generation.json'])
  fields(song,'id title reusable lyrics createdAt choices submittedPrompt prompt refinedPrompt refineFailed enhance durationFallback seconds submittedAt cost estimated costPending public rating cover photoCover coverFailed costCandidate costChecks costCheckAt')
  fields(audit,'version path prompt brief title explicitTitle photo choices decision mode seconds fallback instrumental parent edits slot hints legacyDefaults attempts music')
  const {id,title,seconds,prompt,refinedPrompt,lyrics}=song
  check(validId(id) && validTitle(title) && title===title.trim() && Number.isFinite(Date.parse(song.createdAt)))
  check(typeof prompt==='string' && prompt.length<=8000 && (refinedPrompt===null || typeof refinedPrompt==='string'))
  check(typeof song.public==='boolean' && typeof song.cover==='boolean' && [null,'like','dislike'].includes(song.rating))
  check(song.cost===null || Number.isSafeInteger(song.cost) && song.cost>=0)
  check(Number.isInteger(seconds) && seconds>=3 && seconds<=600)
  checkAudio(files['audio.mp3'],seconds)
  if (lyrics!==undefined) check(Array.isArray(lyrics) && same(performanceWords(lyrics,seconds),lyrics))
  if (files['provider-id']) check(/^[a-zA-Z0-9_-]{1,128}$/.test(files['provider-id'].toString()))
  check(audit.title===title && audit.prompt===prompt && audit.seconds===seconds && audit.brief===refinedPrompt)
  check(audit.photo===Boolean(song.photoCover) && same(audit.choices,song.choices))
  provenance(song,audit)
  fields(audit.music,'body query')
  const {body,query}=audit.music
  check(same(query,{output_format:'mp3_48000_192'}) && body.model_id==='music_v2_5' && body.with_timestamps===true)
  if (audit.path==='direct') {
    fields(body,'model_id with_timestamps prompt music_length_ms')
    check(!song.reusable && !files['recipe.json'] && body.prompt===prompt && body.music_length_ms===seconds*1000)
  } else {
    check(['enhanced','preview','reuse'].includes(audit.path) && song.reusable===true && files['recipe.json'])
    const recipe=validate(parse(files['recipe.json']))
    fields(recipe,'version format seconds mode choices instrumental parent changes payload')
    fields(body,'model_id seed composition_plan with_timestamps')
    fields(body.composition_plan,'chunks')
    for (const chunk of body.composition_plan.chunks) fields(chunk,'text duration_ms positive_styles negative_styles context_adherence')
    check((recipe.parent ?? null)===(audit.parent ?? null) && same(recipe.changes ?? [],audit.edits ?? []))
    check((recipe.mode===undefined || recipe.mode==='dynamic' || Number.isInteger(recipe.mode)) && typeof recipe.instrumental==='boolean')
    check(recipe.seconds===seconds && same(recipe.payload,body) && same(recipe.choices,song.choices))
  }
  const photo=files['photo.jpg'],art=files['cover.jpg']
  check(song.cover===Boolean(photo || art) && (!art || !song.photoCover) && (!photo || song.photoCover===true))
  const image=photo || art
  if (image) checkImage(image)
  return {song,files,digest:checksum(bytes)}
}

// Single station writer. No async gap between collision checks and rename.
// A replay returns current visibility, never resetting later owner changes.
export function importSong(bundle,visible,root,store,ledger,claimed) {
  const {files,song,digest}=bundle
  const {id,title}=song
  const target=join(root,id)
  if (existsSync(target)) {
    const marker=join(target,'.import')
    const current=store.get(id)
    if (current && existsSync(marker) && readFileSync(marker,'utf8')===digest) {
      return [200,{id,digest,public:current.public}]
    }
    return [409,{error:'Recording ID already reserved.'}]
  }
  if (ledger.find(id) || titleTaken(title,claimed())) return [409,{error:'Recording ID or title already in use.'}]
  const {bavail,bsize}=statfsSync(root)
  const size=Object.values(files).reduce((n,data)=>n+data.length,0)
  if (bavail*bsize<size+16_000_000) throw Error('Insufficient space')
  const staging=mkdtempSync(join(root,'.import-'))
  try {
    const write=(name,data)=>writeFileSync(join(staging,name),data,{mode:0o600,flag:'wx',flush:true})
    for (const [name,data] of Object.entries(files)) if (name!=='song.json') write(name,data)
    write('.import',digest)
    write('song.json',JSON.stringify({...song,public:visible,costPending:false}))
    renameSync(staging,target)
  } catch (error) {
    rmSync(staging,{recursive:true,force:true})
    throw error
  }
  return [201,{id,digest,public:visible}]
}
