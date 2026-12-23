import { accounting } from './billing.js'
import { library, sharedPage, titleFor, validId } from './library.js'
import { audioLimit, compose, ProviderError, balance } from './music.js'
import { creative } from './creative.js'
import { createServer } from 'node:http'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'

const refinementError = 'Could not refine this request. No music was submitted. Edit the description or turn refinement off.'
const assets = new Map(['index.html', 'style.css', 'app.js'].map(name => [
  name === 'index.html' ? '/' : '/' + name,
  [name.endsWith('js') ? 'text/javascript' : 'text/' + name.split('.')[1], readFileSync(new URL('./public/' + name, import.meta.url))]
]))

export function station(env = process.env, request = fetch) {
  const { RADIO_PASSWORD: password = '', ELEVENLABS_API_KEY: key } = env
  const configured = Boolean(password.length >= 16 && key?.trim())
  const root = env.RAILWAY_ENVIRONMENT_ID ? '/data' : (env.RADIO_DATA_DIR || 'private/radio')
  const store = library(root)
  const readLibrary = accounting(store,key,request)
  const ai = env.OPENAI_API_KEY?.trim() ? creative(env.OPENAI_API_KEY, request) : null
  const failures = new Map()
  let activeJob, preview, suggestions = [], suggesting = false

  function jobResult(requestId) {
    if (!validId(requestId)) return [400,{error:'Invalid request ID.'}]
    if (activeJob === requestId) return [202,{requestId}]
    const song = store.get(requestId)
    if (song) return [200,song]
    return failures.get(requestId) || [409,{error:'Status unknown. Check the library and credits before retrying.'}]
  }

  async function generate({requestId,seconds,refine},prompt,sessionId,refinedPrompt) {
    try {
      if (revoked.has(sessionId)) return
      if (!refinedPrompt && (refine === true || (ai && refine !== false))) {
        try { refinedPrompt = await ai.refine(prompt,seconds) }
        catch {
          failures.set(requestId,[422,{failed:true,error:refinementError}])
          return
        }
      }
      if (revoked.has(sessionId)) return
      const description = refinedPrompt || prompt
      let submittedAt
      const result = await compose(description,seconds,key,(url, options) => {
        if (revoked.has(sessionId)) throw new Error()
        submittedAt = Date.now()
        return request(url,options)
      })
      const {cost} = result
      const song = {id:requestId, title:titleFor(requestId), createdAt:new Date().toISOString(),
        prompt, refinedPrompt, seconds, submittedAt, cost, estimated:false,
        costPending:cost === null, public:false, rating:null, cover:false}
      try {
        await store.record(song,result.audio)
      } catch {
        failures.set(requestId,[507,{failed:true,error:'Could not save the recording. Check storage and credits before retrying.'}])
        return
      }
      if (ai && !revoked.has(sessionId)) {
        // The audio is already playable. Art failures leave the station artwork in place.
        store.illustrate(requestId,()=>ai.cover(description)).catch(()=>{})
      }
    } catch (error) {
      const details = error instanceof ProviderError
        ? {error:error.message,code:error.code}
        : {error:'Generation interrupted. Check your credits before trying again.'}
      failures.set(requestId,[502,{failed:true,...details}])
    } finally {
      if (failures.size > 100) failures.delete(failures.keys().next().value)
      activeJob = null
    }
  }

  // Both credentials bind the cookie to this station across redeploys.
  const signingKey = configured ? createHmac('sha256', key).update(password).digest() : null
  const revoked = new Set()
  let attempts = [], jobs = []
  return createServer({ requestTimeout: 10000 }, async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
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
    const setCookie = value => res.setHeader('Set-Cookie',
      name + '=' + value + '; Path=/; HttpOnly; SameSite=Strict' +
      (secure ? '; Secure' : '') + (value ? '' : '; Max-Age=0'))
    const sign = id => createHmac('sha256', signingKey).update(origin + '/' + id).digest('hex')
    function session() {
      if (!configured) return null
      const cookie = req.headers.cookie?.split(/;\s*/).find(item => item.startsWith(name + '='))
      const match = cookie?.slice(name.length + 1).match(/^([a-f0-9]{32})\.([a-f0-9]{64})$/)
      if (!match || revoked.has(match[1])) return null
      return timingSafeEqual(Buffer.from(match[2]), Buffer.from(sign(match[1]))) ? match[1] : null
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const path = req.url.split('?')[0]
      if (path === '/session') {
        const id = session()
        return send(200, { session:id, configured, openai:Boolean(id && ai) })
      }
      if (path === '/health') {
        const health = {revision:env.RAILWAY_GIT_COMMIT_SHA || 'local',configured}
        if (env.RAILWAY_ENVIRONMENT_ID) health.storage = store.available()
        return send(200,health)
      }
      const asset = assets.get(path)
      if (asset) return send(200, asset[1], asset[0] + '; charset=utf-8')
      try {
        const link = /^\/s\/([^/]+)$/.exec(path)
        const media = /^\/songs\/([^/]+)\/(audio|cover)$/.exec(path)
        if (media || link) {
          const song = store.get((media || link)[1])
          if (!song || (!song.public && (link || !session()))) return fail(404,'Not found')
          if (link) return send(200,sharedPage(song),'text/html; charset=utf-8')
          if (media[2] === 'cover' && !song.cover) return fail(404,'Not found')
          return store.stream(req,res,song,media[2])
        }
        if (!session()) return fail(404,'Not found')
        if (path === '/library') {
          const songs = await readLibrary()
          if (!session()) return fail(401,'Station locked.')
          return send(200,{songs})
        }
        if (path === '/credits') {
          const account = await balance(key,request)
          return send(200,{remaining:account ? Math.max(0,account.limit-account.used) : null})
        }
        if (path.startsWith('/jobs/')) return send(...jobResult(path.slice(6)))
      } catch { return fail(503,'Library unavailable.') }
      return fail(404,'Not found')
    }
    if (req.method !== 'POST' || !['/unlock', '/lock', '/song', '/share', '/rate', '/suggest', '/refine'].includes(req.url)) return fail(404, 'Not found')
    if (req.headers.origin !== origin) return fail(403, 'Same-origin requests only.')
    if (req.url === '/lock') {
      const id = session()
      if (id) revoked.add(id)
      if (preview?.session === id) preview = null
      setCookie('')
      return send(200, { session: null })
    }
    if (!configured) return fail(503, 'Station setup incomplete. Check Railway variables.')
    if (req.headers['content-type'] !== 'application/json') return fail(415, 'Expected JSON')
    let body
    try {
      let length = 0
      const chunks = []
      for await (const part of req) {
        length += part.length
        if (length > 8192) return fail(413, 'Request too long')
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
      setCookie(id + '.' + sign(id))
      return send(200, { session: id })
    }
    // The public ID binds queued work to the original unlock. Only the cookie authorizes it.
    const id = session()
    if (!id || req.headers['x-radio-session'] !== id) return fail(401, 'Unlock again to continue.')
    if (req.url === '/share' || req.url === '/rate') {
      const share = req.url === '/share'
      if (share ? typeof body?.public !== 'boolean' : !['like','dislike',null].includes(body?.rating)) {
        return fail(400,'Invalid library update.')
      }
      try {
        const song = store.update(body.id,share ? {public:body.public} : {rating:body.rating})
        return song ? send(200,song) : fail(404,'Not found')
      } catch { return fail(507,'Could not save this change. Check the library.') }
    }
    if (req.url === '/suggest') {
      if (!ai) return fail(503,'OpenAI is not configured.')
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
        ])].map(({prompt,rating})=>({prompt,rating}))
        return send(200,{prompt:await ai.suggest(sample)})
      } catch { return fail(502,'Suggestion unavailable. Enter your own request.') }
      finally { suggesting = false }
    }
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
    if (!prompt || prompt.length > 500) return fail(400, 'Enter 1–500 characters.')
    const {requestId,seconds} = body
    if (req.url !== '/refine' && !validId(requestId)) return fail(400,'Invalid request ID.')
    if (!Number.isInteger(seconds) || seconds < 3 || seconds > 600) return fail(400,'Choose 3–600 seconds.')
    // Optional owner review. Bind the approved brief to the exact input and unlock.
    if (req.url === '/refine') {
      if (!ai) return fail(503,refinementError)
      suggestions = suggestions.filter(time => time > now - 3600000)
      if (suggesting || suggestions.length >= 12) return fail(429,'Creative limit reached. Try later.')
      suggesting = true
      suggestions.push(now)
      try {
        const brief = await ai.refine(prompt,seconds)
        if (revoked.has(id)) return fail(401,'Station locked.')
        const token = randomBytes(16).toString('hex')
        preview = {token,brief,prompt,seconds,session:id,expires:Date.now()+300000}
        return send(200,{brief,token})
      } catch { return fail(422,refinementError) }
      finally { suggesting = false }
    }
    if (activeJob) return activeJob === requestId ? send(202,{requestId}) : fail(409,'Station is composing. Try again later.')
    let approved = null
    if (body.preview !== undefined) {
      if (!preview || preview.token !== body.preview || preview.session !== id || preview.expires <= now ||
          preview.prompt !== prompt || preview.seconds !== seconds || body.refine !== true) {
        return fail(409,'Check the library and review the request again before submitting.')
      }
      approved = preview.brief
    }
    jobs = jobs.filter(time => time > now - 3600000)
    if (jobs.length >= 12) return fail(429, 'Station limit reached. Try again in an hour.')
    try {
      if (!store.reserve(requestId,audioLimit(seconds))) {
        return fail(409,'Already submitted. Check the library before retrying.')
      }
    } catch {
      return send(507,{failed:true,error:'Library storage unavailable. Nothing submitted.'})
    }
    if (approved) preview = null
    jobs.push(now)
    activeJob = requestId
    let timer
    await Promise.race([generate(body,prompt,id,approved),new Promise(resolve=>{ timer = setTimeout(resolve,4000) })])
    clearTimeout(timer)
    try { return send(...jobResult(requestId)) }
    catch { return fail(503,'Library unavailable. Check credits before retrying.') }
  })
}

if (import.meta.main) station().listen(Number(process.env.PORT || 3000), '0.0.0.0')
