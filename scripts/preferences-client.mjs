// Use only a private input file. Never pass preference values or secrets in argv.
import {readFileSync} from 'node:fs'
import {validEntry} from '../public/profile.js'
import {validId} from '../library.js'
import {pathToFileURL} from 'node:url'

export async function preferencesClient(action,input,revision,password,request=fetch) {
  const host='https://radio.jawand.dev'
  if(!password || !['preview','apply','read'].includes(action)) throw Error('Invalid command')
  if(action!=='read' && (!validId(input?.event) || !Array.isArray(input.entries) ||
      !input.entries.length || input.entries.length>32 || !input.entries.every(validEntry) ||
      Object.keys(input).some(k=>!['entries','event'].includes(k)))) throw Error('Invalid input')
  if(action==='apply' && !Number.isSafeInteger(revision)) throw Error('Preview revision required')
  const headers={origin:host,'content-type':'application/json'}
  const call=async(path,data)=>{
    const response=await request(host+path,{method:data?'POST':'GET',headers:{...headers},redirect:'error',
      signal:AbortSignal.timeout(12000),body:data && JSON.stringify(data)})
    if(!response.ok) throw Error('Request failed')
    return response
  }
  const login=await call('/unlock',{password,remember:false})
  headers.cookie=login.headers.get('set-cookie').split(';')[0]
  headers['x-radio-session']=(await login.json()).session
  try {
    const current=await (await call('/taste')).json()
    const result=action==='read'? current : await (await call('/taste',{...input,action,
      revision:action==='apply'?revision:current.revision})).json()
    if(action==='apply' && !(await (await call('/taste')).json()).profile?.events.includes(input.event)) throw Error('Not confirmed')
    return {revision:action==='preview'?current.revision:result.revision,paused:result.paused,entries:result.profile?.entries || []}
  } finally { await call('/lock',{}) }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const [action,file,revision]=process.argv.slice(2)
    const input=action==='read'?null:JSON.parse(readFileSync(file,'utf8'))
    const result=await preferencesClient(action,input,Number(revision),process.env.RADIO_PASSWORD)
    if(process.stdout.isTTY) console.log('Revision',result.revision,'entries',result.entries.length)
    else console.log(JSON.stringify(result))
  } catch {console.error('Preferences unconfirmed. Check input, access and current revision before applying.');process.exitCode=1}
}
