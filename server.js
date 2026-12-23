import { createServer } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'

const assets = new Map(['index.html', 'style.css', 'app.js'].map(name => [
  name === 'index.html' ? '/' : '/' + name,
  [name.endsWith('js') ? 'text/javascript' : 'text/' + name.split('.')[1], readFileSync(new URL('./public/' + name, import.meta.url))]
]))

class ProviderError extends Error {}

async function compose(prompt, key, signal, request) {
  const result = await request('https://api.elevenlabs.io/v1/music', {
    method: 'POST', redirect: 'error', signal,
    headers: { 'content-type': 'application/json', 'xi-api-key': key },
    body: JSON.stringify({ prompt, model_id: 'music_v1', music_length_ms: 30000 })
  })
  if (!result.ok || !result.headers.get('content-type')?.startsWith('audio/')) {
    await result.body?.cancel()
    const messages = {
      401: 'Check your ElevenLabs key and paid plan.',
      403: 'Check Music access on your ElevenLabs key.',
      400: 'Try another description without artist names or existing lyrics.',
      422: 'Try a shorter description.',
      429: 'ElevenLabs is busy or out of credits. Try later.'
    }
    throw new ProviderError(messages[result.status] || 'The music service is unavailable.')
  }
  let size = 0
  const chunks = []
  for await (const part of result.body) {
    size += part.length
    if (size > 4000000) throw new Error()
    chunks.push(part)
  }
  if (!size) throw new Error()
  return Buffer.concat(chunks)
}

export function station(env = process.env, request = fetch) {
  const { RADIO_PASSWORD: password = '', ELEVENLABS_API_KEY: key } = env
  const configured = Boolean(password.length >= 16 && key?.trim())
  let token
  let expires = 0, busy = false, attempts = [], jobs = []
  return createServer({ requestTimeout: 10000 }, async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    const send = (status, data, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type })
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data))
    }
    const fail = (status, error) => send(status, { error })
    if (req.method === 'GET') {
      if (req.url === '/health') return send(200, { revision: env.RAILWAY_GIT_COMMIT_SHA || 'local', configured })
      const asset = assets.get(req.url.split('?')[0])
      if (asset) return send(200, asset[1], asset[0] + '; charset=utf-8')
    }
    if (req.method !== 'POST' || !['/unlock', '/song'].includes(req.url)) return fail(404, 'Not found')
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
      token = randomBytes(32).toString('hex')
      expires = now + 4 * 3600000
      return send(200, { token })
    }
    if (now >= expires || req.headers.authorization !== 'Bearer ' + token) return fail(401, 'Unlock again to continue.')
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
    if (!prompt || prompt.length > 500) return fail(400, 'Enter 1–500 characters.')
    if (busy) return fail(409, 'Station is composing. Try again later.')
    jobs = jobs.filter(time => time > now - 3600000)
    if (jobs.length >= 12) return fail(429, 'Station limit reached. Try again in an hour.')
    jobs.push(now)
    busy = true
    try {
      const song = await compose(prompt, key, AbortSignal.timeout(150000), request)
      send(200, song, 'audio/mpeg')
    } catch (error) {
      fail(502, error instanceof ProviderError ? error.message : 'Generation interrupted. Check your credits before trying again.')
    } finally { busy = false }
  })
}

if (import.meta.main) station().listen(Number(process.env.PORT || 3000), '0.0.0.0')
