// Upload one completed Jinx recording. Never follow links or send a folder
// recursively. The host is fixed so a bundle cannot redirect credentials.
import {closeSync,constants,fstatSync,lstatSync,openSync,readdirSync,readFileSync} from 'node:fs'
import {join,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {checksum,limits,pack,unpack} from '../import-song.js'

export function localBundle(folder) {
  if (!lstatSync(folder).isDirectory()) throw Error()
  const files={}
  for (const name of readdirSync(folder).sort()) {
    if (!Object.hasOwn(limits,name)) throw Error()
    const fd=openSync(join(folder,name),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    try {
      const stat=fstatSync(fd)
      if (!stat.isFile() || stat.nlink!==1 || stat.size>limits[name]) throw Error()
      files[name]=readFileSync(fd)
    } finally { closeSync(fd) }
  }
  const bytes=pack(files)
  const bundle=unpack(bytes)
  if (basename(folder)!==bundle.song.id) throw Error()
  return {bytes,...bundle}
}

const host='https://radio.jawand.dev'
export async function transfer(bundle,password,visible=false,request=fetch) {
  if (!password || typeof visible!=='boolean') throw Error()
  const {bytes,song:{id},digest,files}=bundle
  const headers={origin:host,'content-type':'application/json'}
  const call=(path,body,extra={})=>request(host+path,{method:body?'POST':'GET',body,
    redirect:'error',headers:{...headers,...extra},signal:AbortSignal.timeout(60000)})
  const login=await call('/unlock',JSON.stringify({password,remember:false}))
  if (!login.ok) throw Error()
  headers.cookie=login.headers.get('set-cookie').split(';')[0]
  headers['x-radio-session']=(await login.json()).session
  try {
    const result=await call('/import',bytes,{'content-type':'application/octet-stream',
      'x-jinx-visibility':visible?'public':'private'})
    if (!result.ok) return {status:result.status}
    const receipt=await result.json()
    if (receipt.id!==id || receipt.digest!==digest || typeof receipt.public!=='boolean') throw Error()
    const audio=await call('/songs/'+id+'/audio')
    if (!audio.ok || checksum(Buffer.from(await audio.arrayBuffer()))!==checksum(files['audio.mp3'])) throw Error()
    return {status:result.status,public:receipt.public,id}
  } finally {
    if (!(await call('/lock','{}')).ok) throw Error()
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  let started=false
  try {
    const [action,folder,flag,...rest]=process.argv.slice(2)
    if (!['check','upload'].includes(action) || !folder || rest.length ||
        (flag!==undefined && (action!=='upload' || flag!=='--public'))) {
      console.error('Usage: node scripts/import-song.mjs check DIR | upload DIR [--public]')
      process.exitCode=1
    } else {
      const bundle=localBundle(folder)
      if (action==='check') console.log('Valid Jinx bundle.',bundle.song.seconds,'seconds. No upload.')
      else {
        if (!process.env.RADIO_PASSWORD) throw Error()
        started=true
        const result=await transfer(bundle,process.env.RADIO_PASSWORD,flag==='--public')
        if (![200,201].includes(result.status)) {
          console.error('Import declined. HTTP',result.status,'Check access, station version, existing songs and active jobs.')
          process.exitCode=1
        } else console.log(result.status===201?'Imported.':'Already imported. Visibility unchanged.',
          result.public?host+'/s/'+result.id:'Private. Open Recent to listen.')
      }
    }
  } catch {
    console.error(started?'Import unconfirmed. Retry the identical bundle to check it.':'Check the recording directory and configuration.')
    process.exitCode=1
  }
}
