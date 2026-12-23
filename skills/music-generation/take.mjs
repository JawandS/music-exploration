// One named experiment. Exclusive reservation before any paid call.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import {ownerAPI,checkedTitle,checkPause} from '../orchestrator/song.mjs'
import {review} from './review.mjs'

export async function take(api,file,input,inspect=review,wait=sleep) {
  let result,id
  if(input!==undefined){
    if(!input || typeof input!=='object' || Array.isArray(input)) throw Error('Expected song JSON')
    if(Object.hasOwn(input,'requestId')) throw Error('Existing request ID. Use status instead.')
    if(input.enhance!==undefined && typeof input.enhance!=='boolean') throw Error('Invalid enhancement flag')
    const title=checkedTitle(input.title)
    const session=await api.check()
    if(!session.explicitTitle) throw Error('Station title support unavailable')
    if(!session.configured || !(input.enhance===false?session.directBrief:session.refinement)) throw Error('Requested generation mode unavailable')
    id=crypto.randomUUID()
    const job={...input,title,requestId:id}
    writeFileSync(file,JSON.stringify(job),{flag:'wx',mode:0o600})
    result=await api.generate(job)
  } else {
    id=JSON.parse(readFileSync(file,'utf8')).requestId
    result=await api.status(id)
  }
  for(let i=0;i<72 && result.state==='pending';i++){
    await wait(2500)
    result=await api.status(id)
  }
  if(result.state!=='saved' || result.private) return result
  return {...result,review:await inspect(id,result.seconds)}
}

if(import.meta.main){
  try {
    const [action,name]=process.argv.slice(2)
    if(!['generate','status'].includes(action)||!name||!/^[a-z0-9-]{1,64}$/.test(name)) throw Error('Use generate or status with a unique lowercase take name')
    if(action==='generate') checkPause()
    const dir=new URL('../../private/takes/',import.meta.url)
    mkdirSync(dir,{mode:0o700,recursive:true})
    const input=action==='generate'?JSON.parse(readFileSync(0,'utf8')):undefined
    const result=await take(await ownerAPI(process.env.RADIO_PASSWORD),new URL(name+'.json',dir),input)
    console.log(JSON.stringify(result))
    if(result.state!=='saved') process.exitCode=1
  }catch(error){
    console.error(error.code==='EEXIST'?'Name reserved. Use status with the same name.':error instanceof SyntaxError?'Invalid JSON':error.message)
    process.exitCode=1
  }
}
