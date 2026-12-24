// Private owner API client. Only the explicit generate command can submit music.
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import {existsSync,readFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {readChoices,maxDescription} from '../../public/choices.js'
import {period} from '../../public/taste.js'

const origin='https://radio.jawand.dev'
const validId=id=>typeof id==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3})-[a-f0-9]{12}$/.test(id)
function requireValue(ok,message) {
  if (!ok) throw new Error(message)
}

export function checkPause() {
  const common=execFileSync('git',['rev-parse','--path-format=absolute','--git-common-dir'],
    {cwd:new URL('.',import.meta.url),encoding:'utf8'}).trim()
  requireValue(!existsSync(resolve(common,'../private/generation-paused')),'Music generation paused')
}

export function checkedTitle(value) {
  const title=typeof value==='string'?value.trim():''
  requireValue(title.length>0 && title.length<=72 && !/[\p{C}\p{Zl}\p{Zp}<>@/]/u.test(title)
    && !/^(?:recording\s*\d+|untitled)$/i.test(title),'Provide a distinct public-safe song title')
  return title
}

export async function ownerAPI(password,beforeSpend=checkPause) {
  requireValue(password?.length>=16,'Missing station credentials')
  const headers={Origin:origin,'Content-Type':'application/json'}
  async function call(path,body) {
    try {
      const response=await fetch(origin+path,{
        method:body?'POST':'GET',headers,body:JSON.stringify(body),
        redirect:'error',signal:AbortSignal.timeout(path==='/refine'?90000:15000)
      })
      const data=await response.json()
      return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]}
    } catch {throw new Error('Station response unavailable')}
  }
  const login=await call('/unlock',{password,remember:false})
  requireValue(login.status===200 && login.cookie && login.data.session,'Station login failed')
  headers.Cookie=login.cookie
  headers['x-radio-session']=login.data.session

  function summary(requestId,{status,data}) {
    if (status===200 && data.id===requestId) return {
      requestId,state:'saved',title:data.title,seconds:data.seconds,private:data.public!==true,
      ...(data.public===true && {url:origin+'/s/'+requestId}),
      cover:data.coverState,credits:data.cost??null,estimated:data.estimated===true,refined:!!data.refinedPrompt
    }
    if (status===202 && data.requestId===requestId) return {requestId,state:'pending'}
    return {requestId,state:data.failed?'failed':'unknown',status}
  }
  async function status(id) {
    requireValue(validId(id),'Expected a request UUID')
    return summary(id,await call('/jobs/'+id))
  }
  async function check() {
    const {data,status}=await call('/session')
    requireValue(status===200 && data.session===login.data.session,'Session check failed')
    return {configured:data.configured,refinement:data.openai,directBrief:data.directBrief===true,explicitTitle:data.explicitTitle===true}
  }
  async function generate(job) {
    const {requestId,prompt='',seconds='dynamic',choices,slot=period(),public:visibility,requiredCues=[],enhance=true}=job
    requireValue(typeof enhance==='boolean','Invalid enhancement flag')
    if(!enhance) {
      requireValue(!['choices','photo','preview','resolvedSeconds'].some(key=>Object.hasOwn(job,key)),
        'Invalid direct brief options')
      requireValue(Number.isInteger(seconds),'Direct briefs require fixed seconds')
    }
    requireValue(validId(requestId),'Provide a stable request UUID')
    requireValue(typeof prompt==='string' && prompt.length<=(enhance?maxDescription:4100),'Invalid prompt')
    const sound=readChoices(choices,prompt)
    requireValue(prompt.trim() || sound,'Invalid empty song request')
    requireValue(seconds==='dynamic'||(Number.isInteger(seconds)&&seconds>=3&&seconds<=600),'Invalid duration')
    requireValue(['morning','afternoon','evening','night'].includes(slot),'Invalid time period')
    requireValue(visibility===undefined || typeof visibility==='boolean','Invalid visibility')
    const normalize=value=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
    requireValue(Array.isArray(requiredCues) && requiredCues.every(group=>
      Array.isArray(group) && group.length && group.every(term=>typeof term==='string' && normalize(term))),
      'Invalid cue groups')
    const prior=await status(requestId)
    if (prior.state!=='unknown' || prior.status!==409) return prior
    const title=checkedTitle(job.title)
    const support=await check()
    requireValue(support.explicitTitle,'Title support unavailable. No music submitted.')
    const input={title,prompt:prompt.trim(),seconds,choices:sound,slot,public:visibility}
    let brief=input.prompt,submission
    if(enhance){
      beforeSpend()
      const plan=await call('/refine',input)
      const {token,seconds:resolvedSeconds,durationFallback}=plan.data
      brief=plan.data.brief
      requireValue(plan.status===200 && token && typeof brief==='string' && brief.trim() && !durationFallback &&
        Number.isInteger(resolvedSeconds) && (seconds==='dynamic'?resolvedSeconds>=90 && resolvedSeconds<=240:seconds===resolvedSeconds),
        'Refinement failed. No music submitted.')
      submission={...input,requestId,preview:token,resolvedSeconds}
    } else {
      requireValue(support.directBrief,'Direct brief unavailable. No music submitted.')
      submission={requestId,title,prompt:brief,seconds,slot,public:visibility,enhance:false}
    }
    const direction=' '+normalize(brief.split(/^\s*lyrics\s*:/im,1)[0])+' '
    requiredCues.forEach((group,index)=>requireValue(
      group.some(term=>direction.includes(' '+normalize(term)+' ')),
      'Missing cue group '+(index+1)+'. No music submitted.'))
    beforeSpend()
    // Server binds preview to this session and exact inputs, and reserves the UUID on disk.
    try {
      return summary(requestId,await call('/song',submission))
    } catch {
      return {requestId,state:'unknown'}
    }
  }
  return {check,status,generate}
}

if (import.meta.main) {
  const [command,id]=process.argv.slice(2)
  try {
    requireValue(['check','status','generate'].includes(command),'Use check, status UUID, or generate with JSON on stdin')
    if(command==='generate') checkPause()
    const input=command==='generate'?JSON.parse(readFileSync(0,'utf8')):null
    const api=await ownerAPI(process.env.RADIO_PASSWORD)
    let result=command==='check'?await api.check():command==='status'?await api.status(id):await api.generate(input)
    const deadline=Date.now()+180000
    while (result.state==='pending' && Date.now()<deadline) {
      await delay(2500)
      result=await api.status(result.requestId)
    }
    console.log(JSON.stringify(result))
    if (result.state && result.state!=='saved') process.exitCode=1
  } catch (error) {
    console.error(error instanceof SyntaxError || error instanceof TypeError?'Invalid input or station response':error.message)
    process.exitCode=1
  }
}
