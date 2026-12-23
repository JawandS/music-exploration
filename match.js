import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,statfsSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {validId} from './library.js'
import {balance,compose} from './music.js'

// These are finished, original production briefs. Keep the rhythm, key,
// dynamics and arrangement stable within each pair. Only the hooks vary.
const sounds=[
  ['pronounced pitch correction','Make each pitch step snap audibly into tune, with a metallic edge to the sustained vowels.',
    'Shake the grit from my shoes\nLittle sparks punch through the blue'],
  ['smoother processed vocals','Smoothly pitch-correct the sustained vowels with rounded transitions and a dark, doubled texture.',
    'Fold the mist into my sleeves\nLittle moons caught in the leaves'],
  ['sliding syncopated bass','Lead with syncopated sub bass sliding up a fourth on offbeats. Keep the synth muted.',
    'Bend the road beneath my feet\nLet it spring back on the beat'],
  ['a clipped synth riff','Lead with a clipped three-note synth riff answering the snare on offbeats. Keep the sub steady.',
    'Cut a notch into the night\nWatch the corners fill with light']
]
function favorite(index) {
  const pair=index<2
  const prompt=(pair?'Dark phonk, 96 BPM in F minor. Deep pulsing bass, dry rim hits and detuned keys. ':
    'Dark electro rap, 104 BPM in D minor. Hard pitch correction, tight kick and crisp snare. ')+
    'Deep, fluid melodic rap with two even phrases and held line endings. '+sounds[index][1]+
    ' Drop straight into the heavy beat and processed hook. Keep the groove evolving without vocal stutters, bright pop or exposed clean vocals.'
  return {prompt,choices:{style:pair?'Dark phonk':'Electro rap',groove:'bouncy',voice:'rap',bass:'heavy',pace:'medium',energy:'intense'}}
}
const brief=index=>favorite(index).prompt+' Keep a punchy, even level. Vary the hook over a shifting drum fill and land a clean ending.\n\nLyrics:\n'+sounds[index][2]

function pair(picks) {
  if (!picks.length) return [0,1]
  if (picks.length===1) return [2,3]
  if (picks.length===2 && !picks.includes(null)) return [picks[0],2+picks[1]]
  return null
}
function result(picks) {
  if (pair(picks)) return {favorite:null,summary:''}
  const winners=picks.slice(0,2).flatMap((side,i)=>side===null ? [] : [i*2+side])
  const best=winners[picks.length===2 ? 0 : picks[2]]
  if (best===undefined) return {favorite:null,summary:winners.length ?
    'You picked two clips, with no favorite in the final.' : 'Neither pair had a sound you wanted more of.'}
  return {favorite:favorite(best),summary:'You chose the clip built around '+sounds[best][0]+'.'}
}

const uncertain='A clip may have been charged. Check credits before starting another set.'
// Observed price for one minute, used only for preflight. Report actual
// per-clip headers, never an inferred charge from the account balance.
const estimatedSet=825
const hour=3600000
const recent=times=>times.filter(at=>at>Date.now()-hour)

export function soundMatch({root,key,request,taste,shutdown,capacity}) {
  const dir=join(root,'.match')
  const state=join(dir,'round.json')
  const file=(id,i)=>join(dir,id+'-'+i+'.mp3')
  let round,running=false

  function commit(next) {
    writeFileSync(state+'.tmp',JSON.stringify(next),{mode:0o600,flush:true})
    renameSync(state+'.tmp',state)
    round=next
  }
  function patch(change) { commit({...round,...change}) }
  function clean() {
    for (const name of readdirSync(dir)) {
      if (name==='clip.tmp' || (name.endsWith('.mp3') && !name.startsWith(round.id+'-'))) unlinkSync(join(dir,name))
    }
  }
  function load() {
    if (round!==undefined) return
    if (!existsSync(state)) { round=null;return }
    const saved=JSON.parse(readFileSync(state,'utf8'))
    const recovering=saved.status==='working' || saved.pending!=null
    // A crash between dispatch and the final receipt must never resubmit.
    // A renamed file proves that the entire MP3 had passed validation.
    if (saved.pending!=null) {
      if (!existsSync(file(saved.id,saved.pending))) {
        saved.status='failed'
        saved.blocked=true
        saved.error=uncertain
      } else saved.clips[saved.pending]={cost:null}
      saved.pending=null
    }
    if (saved.status==='working') saved.status='stopped'
    if (saved.clips.every(Boolean)) saved.status='ready'
    if (recovering) commit(saved)
    else round=saved
    clean()
  }
  function read() {
    load()
    if (!round) return {round:null}
    const {id,revision,status,clips,picks,error,blocked}=round
    return {round:{id,revision,status,clips,picks,error,blocked,finishing:running && status==='stopped',...result(picks)}}
  }
  function failed(error,blocked=false) {
    patch({status:'failed',error,blocked,pending:null})
  }
  async function work(session) {
    running=true
    const live=()=>round.status==='working' && session() && !shutdown?.aborted
    try {
      while (live()) {
        const i=round.clips.indexOf(null)
        if (i<0) break
        const remaining=4-i
        const account=await balance(key,request)
        if (!live()) break
        if (account && account.limit-account.used<Math.ceil(remaining*estimatedSet/4)) {
          return failed('Check your ElevenLabs credits before continuing.')
        }
        const {bavail,bsize}=statfsSync(dir)
        if (bavail*bsize<16_000_000+remaining*400000) return failed('Free storage before continuing.')
        let rejected=false
        try {
          // Use the same checked 48 kHz stream as full songs. Do not expose
          // partial clips or push quiz audio into the normal player.
          const {audio,cost}=await compose(brief(i),15,key,async(url,options)=>{
            const attempts=recent(round.attempts)
            if (!live() || round.pending!=null || attempts.length+remaining>12 || !capacity(remaining)) {
              return new Response(null,{status:503})
            }
            patch({pending:i,attempts:[...attempts,Date.now()]})
            // The SDK clears its long timeout on a Response. A transport
            // error has no evidence of refusal and must remain uncertain.
            let response
            try { response=await request(url,options) }
            catch { return new Response(null,{status:502}) }
            rejected=[400,401,402,403,422,429].includes(response.status)
            return response
          },{push(){}})
          const target=file(round.id,i)
          writeFileSync(join(dir,'clip.tmp'),audio,{mode:0o600,flush:true})
          renameSync(join(dir,'clip.tmp'),target)
          const clips=round.clips.with(i,{cost})
          patch({clips,pending:null,status:i===3?'ready':round.status})
        } catch {
          if (round.pending!=null && !rejected) return failed(uncertain,true)
          if (live()) return failed(rejected?'Music request declined. Check access and credits.':'Could not submit. Check station limits.')
          if (round.pending!=null) patch({pending:null})
          break
        }
      }
      if (round.status==='working') patch({status:'stopped'})
    } catch {
      // If persistence itself failed, leave the durable intent in place.
      round=undefined
    } finally { running=false }
  }

  function command(body,session,busy) {
    load()
    const {action,id,revision,previous,pick,slot}=body || {}
    if (!validId(id)) return null
    if (action==='start' || action==='resume') {
      if (action==='start' && id===round?.id) return read()
      if (busy || running || !session() || shutdown?.aborted) return null
      if (action==='start') {
        if (previous!==(round?.id ?? null) || round?.ids.includes(id)) return null
        mkdirSync(dir,{recursive:true,mode:0o700})
        const ids=[...(round?.ids || []),id].slice(-64)
        commit({id,ids,revision:0,clips:Array(4).fill(null),picks:[],attempts:recent(round?.attempts || []),status:'working'})
        clean()
      } else {
        if (id!==round?.id || revision!==round.revision || round.blocked ||
          !['stopped','failed'].includes(round.status)) return null
        patch({status:'working',revision:revision+1,error:undefined})
      }
      void work(session)
      return read()
    }
    if (id!==round?.id || revision!==round.revision) return null
    if (action==='stop' && round.status==='working') {
      patch({status:'stopped',revision:revision+1})
      return read()
    }
    const undo=action==='undo'
    if (undo ? !round.picks.length : action!=='pick' || ![0,1,null].includes(pick)) return null
    const prior=undo ? round.picks.slice(0,-1) : round.picks
    const options=pair(prior)
    if (!options || options.some(i=>!round.clips[i])) return null
    const old=round
    patch({revision:revision+1,picks:undo?prior:[...prior,pick]})
    try {
      const signal={id,index:prior.length}
      if (undo) taste.match({...signal,undo:true})
      else if (pick!==null) taste.match({...signal,winner:options[pick],loser:options[1-pick],slot})
    } catch (error) {
      commit(old)
      throw error
    }
    return read()
  }

  function stream(req,res,id,index) {
    load()
    if (round?.id!==id || !round.clips[index]) return false
    const audio=readFileSync(file(id,index))
    const size=audio.length, range=req.headers.range
    let start=0,end=size-1
    res.setHeader('Accept-Ranges','bytes')
    if (range) {
      const bytes=/^bytes=(\d*)-(\d*)$/.exec(range)
      if (bytes) {
        start=bytes[1]?Number(bytes[1]):Math.max(0,size-Number(bytes[2]))
        if (bytes[1] && bytes[2]) end=Math.min(end,Number(bytes[2]))
      }
      if (!bytes || start>end) {
        res.writeHead(416,{'Content-Range':'bytes */'+size})
        res.end()
        return true
      }
      res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`)
    }
    res.writeHead(range?206:200,{'Content-Type':'audio/mpeg','Content-Length':end-start+1})
    res.end(req.method==='HEAD'?undefined:audio.subarray(start,end+1))
    return true
  }
  return {read,command,stream,get busy(){return running}}
}
