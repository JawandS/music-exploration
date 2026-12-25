import {importSong,maxImport,unpack} from './import-song.js'
import {settings,snapshot,selection} from './generation.js'
import {journal} from './jobs.js'
import { isDeepStrictEqual } from 'node:util'
import { repeatRecipe,validate } from './recipe.js'
import { performanceWords } from './performance.js'
import { soundMatch } from './match.js'
import {explain} from './profile.js'
import {indexSong} from './public/catalog.js'
import {preferences,hints,palette} from './taste.js'
import pkg from './package.json' with {type:'json'}
import { progressive } from './progressive.js'
import { dictation } from './dictation.js'
import { cleanPhoto } from './photo.js'
import { direction, lyricBlock, maxDescription } from './public/choices.js'
import { accounting } from './billing.js'
import { publicStats } from './stats.js'
import { library, sharedPage, takeTitle, titleFor, titleTaken, validTitle, validId } from './library.js'
import { audioLimit, compose, ProviderError, balance } from './music.js'
import { appliedHints, textSettings, creative, reviewRejected, diagnostic, refinementReason, repairDelay, rejectedTitle } from './creative.js'
import { createServer } from 'node:http'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'

const photoError = 'Could not interpret the photo. Replace or remove it and try again. No music was submitted.'
function rejection(reason) {
  const error=reason==='review-unavailable' ? 'Song review unavailable. Try again later. No music submitted.'
    : reason==='review-refused' ? 'Song review declined this request. Edit the draft and try again. No music submitted.'
    : reason==='review-rejected' ? 'The arrangement still missed part of your request. No music submitted.'
    : reason==='input' ? 'Check the order of sections and the total duration. No music submitted.'
    : reason==='arrangement' ? 'Could not build a consistent arrangement. No music submitted.'
    : reason==='title' ? 'Could not name this song. No music submitted.'
    : reason==='unconfigured' ? 'Enhancement unavailable. No music submitted.'
    : 'Could not enhance this song. No music submitted.'
  return [reason==='unconfigured'?503:422,{failed:true,refineFailed:true,reason,error}]
}
const assets = new Map(['index.html', 'style.css','generation.js','generation.css','shared.js','stats.js','lyrics.js','sound-match.js', 'app.js','art.js','sleeve.js','catalog.js','profile.js','ui.js','build.js','mix.js','taste.js','learning.js','choices.js','dictate.js','dictate.css','install.js','sw.js'].map(name => [
  name === 'index.html' ? '/' : '/' + name,
  [name.endsWith('js') ? 'text/javascript' : 'text/' + name.split('.')[1], readFileSync(new URL('./public/' + name, import.meta.url))]
]))

for (const name of ['manifest.webmanifest','icon-192.png','icon-512.png','maskable.png','apple-touch-icon.png']) {
  assets.set('/'+name,[name.endsWith('.png') ? 'image/png' : 'application/manifest+json',
    readFileSync(new URL('./public/' + name, import.meta.url))])
}

// Opt-in timings for this authenticated request only, never persisted.
function timing(res,clock) {
  if (!clock?.refined) return
  const values=['refine;dur='+(clock.refined-clock.start)]
  if (clock.dispatched) values.push('setup;dur='+(clock.dispatched-clock.refined))
  if (clock.first) values.push('music;dur='+(clock.first-clock.dispatched))
  if (clock.buffered) values.push('buffer;dur='+(clock.buffered-clock.first))
  res.setHeader('Server-Timing',values.join(', '))
}

export function station(env = process.env, request = fetch, shutdown) {
  const { RADIO_PASSWORD: password = '', ELEVENLABS_API_KEY: key } = env
  // Stamp the document once. An open player keeps its own build until reload.
  const home=Buffer.from(assets.get('/')[1].toString().replace('<!--version-->',pkg.version))
  const configured = Boolean(password.length >= 16 && key?.trim())
  const root = env.RAILWAY_ENVIRONMENT_ID ? '/data' : (env.RADIO_DATA_DIR || 'private/radio')
  const store = library(root)
  const ledgerJobs=journal(root,store)
  const taste=preferences(root)
  const stats=publicStats(root)
  let ideas=0, drafts=0
  function musicalDefaults(songs,slot,turn,prompt,choices) {
    let summary={}
    try { summary=hints(songs,taste.read(),slot,indexSong({prompt:choices?.style || prompt}).tags.genre[0]) } catch {}
    return {...summary,turn}
  }
  const readLibrary = accounting(store,key,request)
  const ai = env.OPENAI_API_KEY?.trim() ? creative(env.OPENAI_API_KEY,request,env.MUSIC_PREFERENCES) : null
  const failures = new Map()
  let recordings=[], listens=[], microphone
  let activeJob, measured, feed, progress, preview, reviewingTitle, suggestions = [], suggesting = false, processingPhoto = false

  function jobResult(requestId) {
    if (!validId(requestId)) return [400,{error:'Invalid request ID.'}]
    if (activeJob === requestId) return [202,{...progress,...(feed?.available && {playable:true})}]
    const entry=ledgerJobs.find(requestId)
    if (entry && !entry.finished && !failures.has(requestId)) return [202,{requestId,queued:true,title:entry.input.requestedTitle,seconds:entry.input.seconds}]
    const song = store.get(requestId)
    if (song) return [200,song]
    return failures.get(requestId) || entry?.failure || [409,{reason:'status_unknown',error:'Status unknown. Check Recent in Add to queue and credits before retrying.'}]
  }

  function failureFlags() {
    return {failed:true,refineFailed:progress.refineFailed,...(progress.durationFallback && {durationFallback:true})}
  }

  function claimedTitles(excludePreview=false) {
    // Recheck after refinement. A pending review and an in-flight recording
    // may have claimed a title while the provider was deciding.
    const taken=store.list()
    for (const row of ledgerJobs.pending()) {
      const title=row.prepared?.title || row.input.plan?.title || row.input.requestedTitle
      if (title && row.id!==activeJob) taken.push({title})
    }
    if (reviewingTitle) taken.unshift({title:reviewingTitle})
    if (!excludePreview && preview?.expires>Date.now()) taken.unshift(preview.plan)
    if (activeJob && progress.title) taken.unshift(progress)
    return taken
  }

  async function prepare(prompt,mode,choices,photo,slot,requestedTitle,live,originalPrompt=prompt) {
    const songs=store.list()
    const recent=songs.slice(0,12).map(song=>song.title)
    const guidance=musicalDefaults(songs,slot,++drafts,prompt,choices)
    const attempts=[]
    const input=[originalPrompt,direction(choices)].filter(Boolean).join(' ')
    let plan,correction,firstDurations
    // One shared repair, never a full retry followed by a naming retry.
    for (let attempt=0;attempt<2;attempt++) {
      if (!live()) throw Error('Cancelled')
      const start=Date.now()
      const stageName=plan ? 'title' : 'refinement'
      const parameters=textSettings(plan?'song_titles':'music_brief')
      let stage=stageName
      try {
        if (plan) plan.titles=await ai.rename(plan.brief,recent)
        else plan=await ai.refine(prompt,mode,recent,choices,photo,guidance,correction)
        stage='title'
        const title=requestedTitle || titleFor(input,plan,claimedTitles())
        if (!title) throw rejectedTitle()
        attempts.push({stage:stageName,parameters,outcome:'accepted',elapsedMs:Date.now()-start})
        if (!live()) throw Error('Cancelled')
        const durations=plan.recipe.payload.composition_plan.chunks.map(c=>c.duration_ms)
        if (firstDurations && !isDeepStrictEqual(firstDurations,durations)) throw reviewRejected()
        const began=Date.now()
        stage='review'
        const revision=await ai.review(plan,prompt,choices)
        attempts.push({stage,parameters:textSettings('music_review'),elapsedMs:Date.now()-began,
          outcome:revision?'revise':'approved',...(revision && {issues:revision.issues.map(({section,target,reason})=>({section,target,reason}))})})
        if (revision) {
          if (attempt || !revision.previous) throw reviewRejected()
          firstDurations=durations
          plan=undefined
          correction=revision
          continue
        }
        return {brief:plan.brief,recipe:plan.recipe,title,seconds:plan.seconds,durationFallback:plan.durationFallback,
          audit:{attempts,slot,hints:appliedHints(guidance,choices,prompt),legacyDefaults:!guidance.structured && Boolean(env.MUSIC_PREFERENCES)}}
      } catch (error) {
        const reason=refinementReason(error)
        const detail=diagnostic(error)
        correction=detail ? reason+' ('+detail.rule+(detail.section?' in section '+detail.section:'')+'). Follow the supplied roadmap exactly, retaining each required role, exclusion and timing. Check shared directions against local exceptions before' : reason
        const elapsedMs=Math.max(0,Math.min(120000,Date.now()-start))
        attempts.push({stage:stageName,parameters,outcome:reason,elapsedMs,...(detail && {diagnostic:detail})})
        console.warn('Refinement failed',{stage,reason,...detail,elapsedMs})
        const delay=repairDelay(error)
        if (attempt || delay===null || !live()) throw error
        if (delay) await new Promise(resolve=>setTimeout(resolve,delay))
      }
    }
  }

  async function generate({requestId,seconds:mode,slot,public:visibility,enhance,requestedTitle,prompt,choices,decision,sessionId,plan:approvedPlan,photo,reuse,original,expiry},prepared) {
    let plan=approvedPlan
    const live = () => !shutdown?.aborted && !draining && !revoked.has(sessionId) && expiry>Date.now() && !ledgerJobs.find(requestId)?.cancelled
    // Only the provider boundary can establish that music was never sent.
    let stage='permission', submittedAt
    const clock=measured?.clock
    const interrupted = () => failures.set(requestId,[409,{failed:true,reason:'cancelled',stage,
      error:'Request cancelled. No music submitted.'}])
    try {
      if (!live()) return interrupted()
      // Load local SDK code alongside refinement. No provider work is
      // scheduled until the request has passed the checks below.
      if (enhance && ai && !plan) import('@elevenlabs/elevenlabs-js').catch(()=>{})
      stage='refinement'
      if (prepared) plan=prepared.plan
      else if (enhance && !reuse && !plan) {
        if (!ai) return failures.set(requestId,rejection('unconfigured'))
        // A crash anywhere in the two-attempt window is ambiguous. The
        // existing worker treats refining as terminal across restarts.
        ledgerJobs.replace(requestId,{stage:'refining'})
        try { plan=await prepare(decision?.effective ?? prompt,mode,choices,photo,slot,requestedTitle,live,prompt) }
        catch (error) {
          if (!live()) return interrupted()
          return failures.set(requestId,rejection(refinementReason(error)))
        }
      }
      if (!live()) return interrupted()
      if (clock) clock.refined=Date.now()
      const seconds=plan?.seconds ?? mode
      const title=prepared ? prepared.title : reuse ? takeTitle(store.get(reuse.id),claimedTitles()) : requestedTitle || plan?.title
      const refinedPrompt=plan?.brief ?? null
      // Old journals may contain an unenhanced prepared payload or a
      // numbered placeholder. Never dispatch it or silently change an approval.
      if (enhance && !reuse && (typeof refinedPrompt!=='string' || !refinedPrompt.trim() ||
          !Number.isInteger(seconds) || plan.title!==title || plan.audit?.attempts?.at(-1)?.outcome!=='approved' ||
          (prepared && !isDeepStrictEqual(plan.recipe,prepared.recipe)))) return failures.set(requestId,rejection('invalid'))
      if (!validTitle(title) || titleTaken(title,store.list())) return failures.set(requestId,rejection('title'))
      const refineFailed=false
      progress={requestId,title,seconds,refineFailed,durationFallback:Boolean(plan?.durationFallback)}
      const description=enhance && !reuse ? refinedPrompt : prompt
      let recipe
      if (enhance) {
        try {
          if (!prepared && reuse?.tweak) ledgerJobs.replace(requestId,{stage:'refining'})
          recipe=prepared ? prepared.recipe : reuse ? await repeatRecipe(original,reuse,ai) : validate(plan.recipe)
          if (!live()) return interrupted()
          if (!prepared) ledgerJobs.replace(requestId,{stage:'prepared',prepared:{recipe,title,plan}})
          const file=join(root,requestId,'recipe.json')
          if (!existsSync(file)) store.freeze(requestId,recipe)
          else if (!isDeepStrictEqual(JSON.parse(readFileSync(file)),JSON.parse(JSON.stringify(recipe)))) throw Error()
        } catch {
          failures.set(requestId,[422,{failed:true,error:'Could not prepare this arrangement. No music submitted.'}])
          return
        }
      }
      stage='dispatch'
      const result = await compose(description,seconds,key,(url, options) => {
        if (!live()) throw new Error()
        if (recipe && !isDeepStrictEqual(JSON.parse(options.body),recipe.payload)) throw new Error()
        const attempts=plan?.audit?.attempts ?? (reuse?.tweak ? [{stage:'edit',parameters:textSettings('style_change'),outcome:'accepted'}] : [])
        snapshot(root,requestId,{
          version:pkg.version,path:reuse?'reuse':!enhance?'direct':approvedPlan?'preview':'enhanced',
          prompt,brief:refinedPrompt,title,explicitTitle:Boolean(requestedTitle),photo:Boolean(photo),
          choices:choices ?? recipe?.choices,decision,mode:reuse?undefined:mode,seconds,
          fallback:plan?.durationFallback,instrumental:recipe?.instrumental,
          parent:recipe?.parent,edits:recipe?.changes,slot:plan?.audit?.slot,hints:plan?.audit?.hints,legacyDefaults:plan?.audit?.legacyDefaults,
          attempts
        },url,options.body)
        ledgerJobs.replace(requestId,{stage:'music'})
        stage='music'
        submittedAt = Date.now()
        if (clock) clock.dispatched=submittedAt
        return request(url,options)
      },feed,true,recipe,songId=>{
        try { store.providerId(requestId,songId) } catch { console.warn('Provider ID storage unavailable') }
      })
      const {cost,lyrics} = result
      const song = {id:requestId, title, ...(recipe && {reusable:true}), ...(!recipe?.instrumental && choices?.voice!=='instrumental' && lyrics && {lyrics}), createdAt:new Date().toISOString(),
        ...(choices && {choices,submittedPrompt:description}),...(reuse && recipe.choices && {choices:recipe.choices}),
        prompt, refinedPrompt, refineFailed, ...(!enhance && {enhance:false}),durationFallback:progress.durationFallback, seconds, submittedAt, cost, estimated:false,
        costPending:cost === null, public:visibility, rating:null, cover:false}
      try {
        // Only validated bytes reach the checkpoint. The digest also guards
        // against a crash halfway through writing the private staging file.
        ledgerJobs.replace(requestId,{stage:'saving',song,digest:digest(result.audio)})
        writeFileSync(join(root,requestId,'audio.mp3'),result.audio,{flag:'wx',mode:0o600,flush:true})
        publish(ledgerJobs.find(requestId))
      } catch {
        console.warn('Recording failed',{stage:'storage'})
        failures.set(requestId,[507,{...failureFlags(),error:'Could not save the recording. Check storage and credits before retrying.'}])
        return
      }
      if (!reuse && !photo && ai && live()) {
        // The audio is already playable. Art failures retain the local sleeve.
        const art = !enhance ? description.slice(0,lyricBlock(description)?.index).trim().slice(0,500) || 'An abstract sleeve for a vocal recording'
          : choices ? description.slice(0,lyricBlock(description)?.index).trim() : description.split('\n\nLyrics:')[0]
        store.illustrate(requestId,()=>ai.cover(choices && art.length>500 ? direction(choices) : art)).catch(()=>console.warn('Illustration unavailable'))
      }
    } catch (error) {
      if (submittedAt===undefined && !live()) return interrupted()
      const sent=submittedAt!==undefined
      const reason=!sent ? 'before_dispatch' : error instanceof ProviderError ? 'provider'
        : error?.message==='Incomplete recording' ? 'frames' : 'stream'
      console.warn('Recording failed',{stage,reason})
      const details = !sent ? {error:'Could not prepare the request. No music submitted.'}
        : error instanceof ProviderError
        ? {error:error.message,code:error.code}
        : {error:'Recording incomplete. Check credits before retrying.'}
      failures.set(requestId,[502,{...failureFlags(),...details}])
    } finally {
      if (failures.size > 100) failures.delete(failures.keys().next().value)
      try {
        const row=ledgerJobs.find(requestId)
        if (!(draining && ['queued','prepared'].includes(row.stage)) && (row.stage!=='saving' || store.get(requestId))) ledgerJobs.finish(requestId,failures.get(requestId))
      } catch { console.warn('Request journal needs recovery') }
      feed?.finish(!failures.has(requestId))
      feed=null
      activeJob = null
      pump()
    }
  }

  // Both credentials bind the cookie to this station across redeploys.
  const signingKey = configured ? createHmac('sha256', key).update(password).digest() : null
  const ownerStamp=id=>createHmac('sha256',signingKey).update('queue/'+id).digest('hex')
  const lifetime = 30*24*60*60
  const rememberedLifetime = 90*24*60*60
  const revoked = new Set()
  const ledger = join(root,'.locks.json')
  function persistLocks(locks) {
    const temp = ledger + '.tmp'
    writeFileSync(temp,JSON.stringify(locks),{mode:0o600,flush:true})
    renameSync(temp,ledger)
  }
  function locks() {
    if (!store.available()) throw new Error('Storage unavailable')
    if (existsSync(ledger)) return JSON.parse(readFileSync(ledger,'utf8'))
    // Bound the migration window for older signatures with no built-in expiry.
    const initial = {legacyUntil:Date.now()+lifetime*1000,blocked:{}}
    persistLocks(initial)
    return initial
  }
  let draining=false, importing=false, attempts = []
  const quiz=soundMatch({root,key,request,taste,shutdown,capacity(remaining){
    if (!ledgerJobs.capacity(remaining)) return false
    ledgerJobs.count()
    return true
  }})
  const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
  function publish({song,digest:expected,input:{photo}}) {
    const file=join(root,song.id,'audio.mp3')
    if (digest(readFileSync(file))!==expected) throw Object.assign(Error('Incomplete checkpoint'),{code:'INCOMPLETE'})
    const path=join(root,song.id,'photo.jpg')
    let written=false
    if (photo) {
      const bytes=Buffer.from(photo.split(',')[1],'base64')
      try {
        if (existsSync(path)) written=readFileSync(path).equals(bytes)
        else {
          writeFileSync(path,bytes,{flag:'wx',mode:0o600,flush:true})
          written=true
        }
      } catch { /* Keep paid audio even if the private photo failed. */ }
      song={...song,photoCover:true,cover:written}
    }
    try { store.publish(song) }
    catch (error) {
      if (written) unlinkSync(path)
      throw error
    }
  }

  function pump(clock=null) {
    if (draining || activeJob || shutdown?.aborted || !configured) return
    try {
      for (const row of ledgerJobs.pending()) {
        const {id,input,stage}=row
        if (failures.has(id)) continue
        if (store.get(id)) { ledgerJobs.finish(id); continue }
        if (stage==='saving') {
          try { publish(row); ledgerJobs.finish(id) }
          catch (error) {
            const failure=[507,{failed:true,error:'Save interrupted. Check storage and credits before retrying.'}]
            if (error.code==='INCOMPLETE' || (error.code==='ENOENT' && !existsSync(join(root,id,'audio.mp3')))) ledgerJobs.finish(id,failure)
            else failures.set(id,failure)
          }
          continue
        }
        if (stage==='music' || stage==='refining') {
          const error=stage==='music' ? 'Recording interrupted. Check credits before retrying.' : 'AI request interrupted. Check credits. No music submitted.'
          ledgerJobs.finish(id,[409,{failed:true,error}])
          continue
        }
        if (row.cancelled || input.ownerStamp!==ownerStamp(input.sessionId) || input.expiry<=Date.now() || locks().blocked[input.sessionId]) {
          ledgerJobs.finish(id,[409,{failed:true,error:'Request cancelled. No music submitted.'}])
          continue
        }
        if (!['queued','prepared'].includes(stage)) throw Error('Unknown job stage')
        progress={requestId:id,title:input.requestedTitle,refineFailed:false,seconds:input.seconds}
        activeJob=id
        measured=clock ? {requestId:id,owner:input.sessionId,clock} : null
        if (input.progressive) feed=progressive(input.sessionId,clock)
        return generate(input,row.prepared)
      }
    } catch { console.warn('Request queue unavailable') }
  }
  const server=createServer({ requestTimeout: 10000 }, async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const send = (status, data, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type })
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data,(field,value)=>field === 'costCandidate' ? undefined : value))
    }
    const fail = (status, error) => send(status, { error })
    const host = req.headers.host
    const local = /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/.test(host)
    const secure = !local || req.socket?.encrypted || req.headers['x-forwarded-proto'] === 'https'
    const origin = (secure ? 'https://' : 'http://') + host
    const name = secure ? '__Host-radio' : 'radio-local'
    const setCookie = (value,remember=false) => res.setHeader('Set-Cookie',
      name + '=' + value + '; Path=/; HttpOnly; SameSite=Strict' +
      (secure ? '; Secure' : '') + (!value ? '; Max-Age=0' : remember ? '; Max-Age='+rememberedLifetime : ''))
    const sign = id => createHmac('sha256', signingKey).update(origin + '/' + id).digest('hex')
    const cookie = req.headers.cookie?.split(/;\s*/).find(item => item.startsWith(name + '='))
    const match = cookie?.slice(name.length + 1).match(/^(([a-f0-9]{32})(?:\.(\d{13}))?)\.([a-f0-9]{64})$/)
    let current = null, expiry, state
    if (configured && match && !assets.has(req.url) && req.url !== '/health' &&
        (req.method === 'POST' || !req.url.startsWith('/s/')) &&
        timingSafeEqual(Buffer.from(match[4]),Buffer.from(sign(match[1])))) {
      try { state = locks() }
      catch { return req.url === '/song' ? send(507,{failed:true,error:'Storage unavailable. Nothing submitted.'}) : fail(503,'Cannot verify station access. Try again.') }
      expiry = Number(match[3]) || state.legacyUntil
      if (expiry > Date.now() && !state.blocked[match[2]]) current = match[2]
    }
    const session = () => current && expiry > Date.now() && !revoked.has(current) ? current : null

    if (req.method === 'GET' || req.method === 'HEAD') {
      const path = req.url.split('?')[0]
      if (path === '/session') {
        const id = session()
        return send(200, { session:id, configured, openai:Boolean(id && ai), ...(id && {directBrief:true,explicitTitle:true}) })
      }
      if (path === '/health') {
        const health = {revision:env.RAILWAY_GIT_COMMIT_SHA || 'local',configured}
        if (env.RAILWAY_ENVIRONMENT_ID) health.storage = store.available()
        return send(200,health)
      }
      if (path==='/') return send(200,home,'text/html; charset=utf-8')
      const asset = assets.get(path)
      if (asset) return send(200, asset[1], asset[0]==='image/png' ? asset[0] : asset[0] + '; charset=utf-8')
      try {
        const link = /^\/s\/([^/]+)(\/lyrics)?$/.exec(path)
        const media = /^\/songs\/([^/]+)\/(audio|cover)$/.exec(path)
        if (media || link) {
          if (media?.[2]==='audio' && media[1]===activeJob && feed?.available && session()===feed.owner) {
            if (!feed.attach(res)) fail(409,'Already streaming.')
            return
          }
          const song = store.get((media || link)[1])
          if (!song || (!song.public && (link || !session()))) return fail(404,'Not found')
          if (link?.[2]) {
            const words=performanceWords(song.lyrics,song.seconds) || song.lyricDraft
            return words ? send(200,words) : fail(404,'Not found')
          }
          if (link) return send(200,sharedPage(song),'text/html; charset=utf-8')
          if (media[2] === 'cover' && (!song.cover || (song.photoCover && !session()))) return fail(404,'Not found')
          return store.stream(req,res,song,media[2])
        }
        if (!session()) return req.headers['x-radio-session'] ? fail(401,'Station locked.') : fail(404,'Not found')
        const generation=/^\/songs\/([^/]+)\/generation$/.exec(path)
        if (generation) {
          const song=store.get(generation[1])
          return song ? send(200,settings(root,store,song)) : fail(404,'Not found')
        }
        const songStats=/^\/songs\/([^/]+)\/stats$/.exec(path)
        if (songStats) {
          const song=store.get(songStats[1])
          return song ? send(200,stats.summary(song)) : fail(404,'Not found')
        }
        if (path==='/stats') return send(200,stats.report(store.list()))
        if (path==='/taste') return send(200,taste.read())
        if (path==='/match') return send(200,quiz.read())
        const clip=/^\/match\/([^/]+)\/([0-3])$/.exec(path)
        if (clip && quiz.stream(req,res,clip[1],Number(clip[2]))) return
        if (path === '/library') {
          const songs = await readLibrary()
          if (!session()) return fail(401,'Station locked.')
          let learning
          try { learning=explain(taste.read(),songs,req.headers['x-radio-slot']) } catch {}
          return send(200,{songs,learning,...(learning && {
            palette:palette(songs,learning,env.MUSIC_PREFERENCES,ideas,req.headers['x-radio-slot']),
            starterBase:palette(songs,{songs:{},answers:{}},learning.profile?.migrated?'':env.MUSIC_PREFERENCES,ideas)
          })})
        }
        if (path === '/credits') {
          const account = await balance(key,request)
          return send(200,{remaining:account ? Math.max(0,account.limit-account.used) : null})
        }
        if (path==='/jobs') {
          const jobs=ledgerJobs.rows().filter(row=>!row.hidden).map(({id})=>{
            const [code,status]=jobResult(id)
            return {requestId:id,seconds:status.seconds,title:status.title,state:code===202?'pending':code===200?'ready':'failed'}
          })
          return send(200,{jobs,busy:!!activeJob || quiz.busy || ledgerJobs.pending().some(row=>!failures.has(row.id)) || store.list().some(song=>song.coverPending)})
        }
        if (path.startsWith('/jobs/')) {
          const clock=measured?.requestId===path.slice(6) && measured.owner===session() && measured.clock
          if (feed && activeJob===path.slice(6) && session()===feed.owner && !feed.available && req.url.endsWith('?wait')) {
            let timer
            await Promise.race([feed.ready,new Promise(resolve=>{timer=setTimeout(resolve,4000)})])
            clearTimeout(timer)
            if (!session()) return fail(401,'Station locked.')
          }
          timing(res,clock)
          return send(...jobResult(path.slice(6)))
        }
      } catch { return fail(503,'Library unavailable.') }
      return fail(404,'Not found')
    }
    const listen = req.method === 'POST' ? /^\/s\/([^/]+)\/listen$/.exec(req.url.split('?')[0]) : null
    if (req.method !== 'POST' || (!listen && !['/import', '/unlock', '/lock', '/jobs', '/match', '/transcribe', '/radio', '/song', '/share', '/rate', '/taste', '/suggest', '/refine'].includes(req.url))) return fail(404, 'Not found')
    if (req.headers.origin !== origin) return fail(403, 'Same-origin requests only.')
    if (listen) {
      if (!validId(listen[1])) return fail(404, 'Not found')
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail(415, 'Expected JSON')
      const owner = Boolean(session())
      const now = Date.now()
      if (!owner) {
        listens = listens.filter(time => time > now - 60000)
        if (listens.length >= 240) return fail(429, 'Too many playback updates.')
        listens.push(now)
      }
      let body
      try {
        let length = 0
        const chunks = []
        for await (const part of req) {
          length += part.length
          if (length > 1024) return fail(413, 'Request too long')
          chunks.push(part)
        }
        body = JSON.parse(Buffer.concat(chunks))
      } catch { return fail(400, 'Invalid request') }
      let song
      try { song = store.get(listen[1]) }
      catch { return fail(503, 'Library unavailable.') }
      if (!song || !song.public) return fail(404, 'Not found')
      if (owner) { res.writeHead(204, {}); return res.end() }
      try {
        if (!stats.record(song, body, now)) return fail(400, 'Invalid playback event.')
      } catch { return fail(503, 'Stats unavailable.') }
      res.writeHead(204, {})
      return res.end()
    }
    if (req.url === '/lock') {
      const id = session()
      if (id) {
        for (const key of Object.keys(state.blocked)) if (state.blocked[key] <= Date.now()) delete state.blocked[key]
        state.blocked[id] = expiry
        try { persistLocks(state) }
        catch { return fail(503,'Could not confirm the lock. Retry before leaving.') }
        revoked.add(id)
        if (feed?.owner===id) feed.finish(false)
        if (microphone?.owner===id) microphone.controller.abort()
      }
      if (preview?.session === id) preview = null
      setCookie('')
      return send(200, { session: null })
    }
    if (!configured) return fail(503, 'Station setup incomplete. Check Railway variables.')
    if (req.url==='/import') {
      const owner=session()
      if (!owner || req.headers['x-radio-session']!==owner) return fail(401,'Unlock to import.')
      if (req.headers['content-type']!=='application/octet-stream') return fail(415,'Expected a Jinx recording.')
      const visibility=req.headers['x-jinx-visibility'] ?? 'private'
      if (!['private','public'].includes(visibility)) return fail(400,'Check visibility.')
      if (importing || draining) return fail(409,'Station busy.')
      importing=true
      if (Number(req.headers['content-length'])>maxImport) { importing=false; return fail(413,'Recording too large.') }
      try {
        const parts=[]
        let size=0,bundle
        try {
          for await (const chunk of req) {
            size+=chunk.length
            if (size>maxImport) return fail(413,'Recording too large.')
            parts.push(chunk)
          }
          bundle=unpack(Buffer.concat(parts))
        } catch {return fail(400,'Invalid or incomplete recording.')}
        if (session()!==owner) return fail(401,'Session expired.')
        if (draining || ledgerJobs.pending().length) return fail(409,'Station busy.')
        return send(...importSong(bundle,visibility==='public',root,store,ledgerJobs,claimedTitles))
      } catch { return fail(507,'Could not store recording.') }
      finally { importing=false }
    }
    if (req.headers['content-type'] !== 'application/json') return fail(415, 'Expected JSON')
    const authorizedUpload = session() && req.headers['x-radio-session']===session()
    const maxBody = !authorizedUpload ? 8192 : req.url==='/transcribe' ? 2670000 :
      ['/refine','/song'].includes(req.url) ? 1120000 : req.url==='/suggest' ? 64000 : 8192
    let body
    try {
      let length = 0
      const chunks = []
      for await (const part of req) {
        length += part.length
        if (length > maxBody) return fail(413, 'Request too long')
        chunks.push(part)
      }
      body = JSON.parse(Buffer.concat(chunks))
    } catch { return fail(400, 'Invalid request') }

    const now = Date.now()
    if (req.url === '/unlock') {
      attempts = attempts.filter(time => time > now - 60000)
      if (attempts.length >= 10) return fail(429, 'Wait one minute before trying again.')
      const supplied = Buffer.from(typeof body?.password === 'string' ? body.password : '')
      const expected = Buffer.from(password)
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        attempts.push(now)
        return fail(401, 'Incorrect station password.')
      }
      const id = randomBytes(16).toString('hex')
      const payload = id + '.' + (now + (body.remember===false ? lifetime : rememberedLifetime)*1000)
      setCookie(payload + '.' + sign(payload),body.remember !== false)
      return send(200, { session: id })
    }
    // The public ID binds queued work to the original unlock. Only the cookie authorizes it.
    const id = session()
    if (!id || req.headers['x-radio-session'] !== id) return fail(401, 'Unlock again to continue.')
    if (req.url==='/jobs') {
      try {
        const entry=ledgerJobs.find(body?.requestId)
        if (!entry || !['remove','seen'].includes(body.action)) return fail(404,'Request unavailable.')
        const cancelled=body.action==='remove' && !entry.finished && !['music','saving'].includes(entry.stage)
        if (cancelled && entry.id!==activeJob) {
          ledgerJobs.finish(entry.id,[409,{failed:true,error:'Request cancelled. No music submitted.'}])
        }
        if (body.action==='remove' || entry.finished) ledgerJobs.replace(entry.id,{hidden:true,cancelled:cancelled || entry.cancelled})
        return send(200,{cancelled})
      } catch {return fail(503,'Could not update the request.')}
    }
    // Retired clients may still have queued planner commands or song grants.
    if (req.url==='/radio' || body?.radioId!==undefined) {
      return send(410,{failed:true,error:'Automatic radio is off. Reload to create one song.'})
    }
    if (req.url==='/match') {
      try {
        const result=quiz.command(body,session,activeJob)
        return result ? send(200,result) : fail(409,'Check the current round before continuing.')
      } catch { return fail(507,'Could not save Sound match. Check the current round.') }
    }
    if (req.url==='/transcribe') {
      if (!ai) return fail(503,'Dictation unavailable. Type your request.')
      recordings=recordings.filter(time=>time>now-3600000)
      if (microphone || recordings.length>=30) return fail(429,'Dictation busy. Try again later.')
      let clip
      try { clip=dictation(body?.clip) }
      catch { return fail(400,'Record a short WebM voice clip, up to 30 seconds and 2 MB.') }
      const controller=new AbortController()
      microphone={owner:id,controller}
      res.once?.('close',()=>{ if(!res.writableFinished) controller.abort() })
      recordings.push(now)
      try {
        const text=await ai.transcribe(clip,controller.signal)
        if (!session() || controller.signal.aborted) return fail(401,'Station locked.')
        return send(200,{text})
      } catch { return fail(422,'Could not hear a request. Try again or type it.') }
      finally { microphone=null }
    }
    if (req.url==='/taste') {
      try {
        const live=body?.id===activeJob && feed?.owner===id && feed.available
        const learning=taste.update(body,live ? {id:activeJob} : validId(body?.id) ? store.get(body.id) : null)
        if (learning===false) return fail(409,'Refresh preferences before saving.')
        return learning ? send(200,learning) : fail(400,'Invalid preference.')
      } catch { return fail(507,'Could not save preferences.') }
    }
    if (req.url === '/share' || req.url === '/rate') {
      const share = req.url === '/share'
      if (share ? typeof body?.public !== 'boolean' : !['like','dislike',null].includes(body?.rating)) {
        return fail(400,'Invalid library update.')
      }
      try {
        const song = store.update(body.id,share ? {public:body.public} : {rating:body.rating})
        return song ? send(200,song) : fail(404,'Not found')
      } catch { return fail(507,'Could not save this change. Check Recent in Add to queue.') }
    }
    if (req.url === '/suggest') {
      if (!ai) return fail(503,'OpenAI is not configured.')
      const {prompt='',seconds}=body || {}
      if (typeof prompt!=='string' || prompt.length>maxDescription || body?.photo!==undefined ||
          (seconds!==undefined && seconds!=='dynamic' && (!Number.isInteger(seconds) || seconds<3 || seconds>600))) return fail(400,'Check your draft.')
      let choices,decision
      try { ({choices,decision}=selection(body || {},prompt)) }
      catch (error) { return fail(400,error.message) }
      suggestions = suggestions.filter(time => time > now - 3600000)
      if (suggesting || suggestions.length >= 12) return fail(429,'Suggestion limit reached. Try later.')
      suggesting = true
      suggestions.push(now)
      try {
        const songs = store.list()
        const sample = [...new Set([
          ...songs.slice(0,2),
          ...songs.filter(song=>song.rating === 'like').slice(0,2),
          ...songs.filter(song=>song.rating === 'dislike').slice(0,2)
        ])].map(({prompt,rating,choices,refinedPrompt})=>({
          prompt:prompt || direction(choices) || refinedPrompt?.split('\n\nLyrics:')[0],rating
        }))
        return send(200,await ai.suggest(sample,musicalDefaults(songs,body?.slot,++ideas,decision.effective,choices),{prompt:decision.effective,seconds,choices}))
      } catch { return fail(502,'Suggestion unavailable. Enter your own request.') }
      finally { suggesting = false }
    }
    const {public:visibility=true,enhance=true,requestId,slot,reuse}=body ?? {}
    let {seconds}=body ?? {}
    let original
    if (reuse!==undefined) {
      if (req.url!=='/song' || !validId(reuse?.id) || typeof reuse.fresh!=='boolean' ||
          typeof reuse.tweak!=='string' || reuse.tweak.length>200 || /data:image|base64,/i.test(reuse.tweak) ||
          Object.keys(reuse).some(k=>!['id','fresh','tweak'].includes(k)) ||
          Object.keys(body).some(k=>!['requestId','reuse','progressive','public','queue'].includes(k))) return fail(400,'Check the reuse options.')
      reuse.tweak=reuse.tweak.trim()
      if (reuse.tweak && !ai) return fail(422,'Editing is unavailable. No music submitted.')
      try { original=validate(store.recipe(reuse.id)) }
      catch { return fail(422,'This arrangement is unavailable.') }
      seconds=original.seconds
    }
    if (typeof enhance!=='boolean') return fail(400,'Check the enhancement setting.')
    if (typeof visibility !== 'boolean') return fail(400,'Check song visibility.')
    if (body?.prompt !== undefined && typeof body.prompt !== 'string') return fail(400,'Check your song description.')
    if (enhance && body?.prompt?.length>maxDescription) return fail(400,'Keep your description to 8,000 characters.')
    const prompt = reuse ? reuse.tweak || 'Same arrangement' : body?.prompt?.trim() || ''
    let choices,decision
    if (slot!==undefined && !['morning','afternoon','evening','night'].includes(slot)) return fail(400,'Check the listening period.')
    if (body.progressive!==undefined && typeof body.progressive!=='boolean') return fail(400,'Check the streaming setting.')
    if (body.queue!==undefined && typeof body.queue!=='boolean') return fail(400,'Check the queue setting.')
    if (!enhance) {
      if (req.url!=='/song' || seconds==='dynamic' ||
          ['choices','photo','preview','resolvedSeconds','sources','changes','overrides'].some(field=>Object.hasOwn(body,field))) {
        return fail(400,'Use a finished text brief with a fixed duration and no preview or additional inputs.')
      }
      if (!prompt || prompt.length>4100) return fail(400,'Enter a finished brief of 1–4100 characters.')
    } else {
      try { if (!reuse) ({choices,decision}=selection(body,prompt)) }
      catch (error) { return fail(400,error.message) }
      if ((!prompt && !choices && body?.photo===undefined)) return fail(400,'Enter a description or choose a song trait.')
    }
    if (req.url !== '/refine' && !validId(requestId)) return fail(400,'Invalid request ID.')
    if (seconds!=='dynamic' && (!Number.isInteger(seconds) || seconds < 3 || seconds > 600)) return fail(400,'Choose 3–600 seconds.')
    const requestedTitle=typeof body.title==='string' ? body.title.trim() : undefined
    if ((!enhance || body.title!==undefined) && !validTitle(requestedTitle)) {
      return fail(400,'Choose a safe, distinctive title of 1–72 characters. Recording numbers are reserved.')
    }
    let photo,photoId
    if (body.photo!==undefined) {
      if (!ai) return send(422,{failed:true,error:photoError})
      if (processingPhoto) return fail(409,'A photo is already being processed.')
      processingPhoto=true
      try {
        photo=await cleanPhoto(body.photo)
        photoId=createHash('sha256').update(body.photo).digest('hex')
        delete body.photo
      } catch { return send(400,{failed:true,error:'Choose a valid JPEG up to 1024 pixels and 768 KiB.'}) }
      finally { processingPhoto=false }
      if (!session() || res.destroyed) return fail(401,'Station locked.')
    }
    // Check after asynchronous photo processing, immediately before taking a
    // claim. Only a matching preview may consume its own title.
    function checkTitle(excludePreview=false,name=requestedTitle) {
      if (!name) return true
      try {
        if (!titleTaken(name,claimedTitles(excludePreview))) return true
      } catch {
        send(507,{failed:true,error:'Library storage unavailable. Nothing submitted.'})
        return false
      }
      fail(409,'Title already in use. Choose another title.')
      return false
    }
    // Optional owner review. Bind the approved brief to the exact input and unlock.
    if (req.url === '/refine') {
      if (!checkTitle()) return
      if (!ai) return send(...rejection('unconfigured'))
      suggestions = suggestions.filter(time => time > now - 3600000)
      if (suggesting || suggestions.length >= 12) return fail(429,'Creative limit reached. Try later.')
      suggesting = true
      suggestions.push(now)
      try {
        reviewingTitle=requestedTitle
        const live=()=>session()===id && !draining && !shutdown?.aborted && !res.destroyed
        const plan = await prepare(decision.effective,seconds,choices,photo,slot,requestedTitle,live,prompt)
        if (!live()) return fail(401,'Station locked.')
        const token = randomBytes(16).toString('hex')
        const {audit,recipe,...display}=plan
        preview = {token,plan,decision,requestedTitle,prompt,seconds,choices,photoId,public:visibility,session:id,expires:Date.now()+300000}
        return send(200,{...display,token,music:{query:{output_format:recipe.format},body:recipe.payload}})
      } catch (error) {
        if (!session()) return fail(401,'Station locked.')
        return send(...rejection(refinementReason(error)))
      }
      finally { reviewingTitle=undefined; suggesting = false }
    }
    if (quiz.busy) return send(409,{reason:'busy',error:'Sound match is composing. Try again later.'})
    if (activeJob && (body.queue!==true || requestId===activeJob)) return activeJob === requestId ? send(202,progress) : send(409,{reason:'busy',error:'Station is composing. Try again later.'})
    if (enhance && !reuse && !ai) return send(...rejection('unconfigured'))
    let approved = null
    if (body.preview !== undefined) {
      if (!preview || preview.token !== body.preview || preview.session !== id || preview.expires <= Date.now() ||
          !isDeepStrictEqual(preview.decision,decision) || preview.requestedTitle!==requestedTitle || preview.public!==visibility || preview.photoId!==photoId || preview.prompt !== prompt || preview.seconds !== seconds || JSON.stringify(preview.choices)!==JSON.stringify(choices) ||
          (body.resolvedSeconds!==undefined && preview.plan.seconds!==body.resolvedSeconds)) {
        return fail(409,'Check Recent in Add to queue and review the request again before submitting.')
      }
      if (!validTitle(preview.plan.title)) return fail(409,'Review this request again.')
      approved = preview.plan
    }
    if (!checkTitle(Boolean(approved),approved?.title || requestedTitle)) return
    if (draining || shutdown?.aborted) return fail(503,'Station shutting down. Nothing submitted.')
    try {
      if (!ledgerJobs.capacity()) return fail(429,'Station limit reached. Try again in an hour.')
      const pending=ledgerJobs.pending()
      if (pending.length>=4) return fail(429,'Four requests pending. Wait for a recording to finish.')
      const bytes=audioLimit(seconds==='dynamic' ? 240 : seconds)
      if (!store.reserve(requestId,bytes+pending.reduce((total,row)=>total+row.input.bytes,0))) {
        return send(409,{reason:'status_unknown',error:'Already submitted. Check Recent in Add to queue before retrying.'})
      }
      ledgerJobs.accept({requestId,bytes,decision,seconds,slot,public:visibility,enhance,requestedTitle,prompt,choices,
        sessionId:id,ownerStamp:ownerStamp(id),expiry,plan:approved,photo,reuse,original,progressive:body.progressive===true})
    } catch {
      return send(507,{failed:true,error:'Library storage unavailable. Nothing submitted.'})
    }
    if (approved) preview=null
    const clock=req.headers['x-measure-music']==='1' ? {start:Date.now()} : null
    const running=pump(clock)
    if (body.queue===true || !running) return send(...jobResult(requestId))
    let timer
    await Promise.race([...(feed ? [feed.ready] : []),running,new Promise(resolve=>{ timer = setTimeout(resolve,4000) })])
    clearTimeout(timer)
    timing(res,clock)
    try { return send(...jobResult(requestId)) }
    catch { return fail(503,'Library unavailable. Check credits before retrying.') }
  })
  server.on('drainJobs',()=>{draining=true})
  server.once('listening',()=>pump())
  return server
}

if (import.meta.main) {
  const stop = new AbortController()
  const request = (url,options) => fetch(url,{...options,
    signal:options.signal ? AbortSignal.any([stop.signal,options.signal]) : stop.signal})
  const server = station(process.env,request,stop.signal)
  process.once('SIGTERM',()=>{
    // Let filesystem writes and response callbacks finish on the event loop.
    server.emit('drainJobs')
    server.close()
    setTimeout(()=>stop.abort(),3500).unref()
    setTimeout(()=>server.closeAllConnections(),3000).unref()
    console.info('Station received SIGTERM, draining connections.')
    process.once('beforeExit',code=>console.info('Station drained with exit code',code))
  })
  server.listen(Number(process.env.PORT || 3000), '0.0.0.0')
}
