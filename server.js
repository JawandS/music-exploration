import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js'
import { createServer } from 'node:http'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'

const assets = new Map(['index.html', 'style.css', 'app.js'].map(name => [
  name === 'index.html' ? '/' : '/' + name,
  [name.endsWith('js') ? 'text/javascript' : 'text/' + name.split('.')[1], readFileSync(new URL('./public/' + name, import.meta.url))]
]))

class ProviderError extends Error {}

function musicClient(key, request) {
  return new ElevenLabsClient({
    apiKey: key,
    maxRetries: 0,
    timeoutInSeconds: 150,
    logging: { silent: true },
    async fetch(url, options) {
      const response = await request(url, { ...options, redirect: 'error' })
      if (response.ok && response.headers.get('content-type')?.startsWith('audio/')) return response

      // Discard provider details before the SDK can buffer or log an error body.
      await response.body?.cancel()
      return new Response(null, { status: response.ok ? 502 : response.status })
    }
  })
}

async function compose(prompt, client) {
  let stream
  try {
    stream = await client.music.compose({
      prompt, modelId: 'music_v2_5', musicLengthMs: 30000
    }, {
      // Keep the deadline active after response headers arrive.
      abortSignal: AbortSignal.timeout(150000)
    })
  } catch (error) {
    const messages = {
      401: 'Check your ElevenLabs key and paid plan.',
      403: 'Check Music access on your ElevenLabs key.',
      400: 'Try another description without artist names or existing lyrics.',
      422: 'Try a shorter description.',
      429: 'ElevenLabs is busy or out of credits. Try later.'
    }
    throw new ProviderError(messages[error.statusCode] || 'The music service is unavailable.')
  }
  let size = 0
  const chunks = []
  for await (const part of stream) {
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
  const client = configured ? musicClient(key, request) : null
  // Both credentials bind the cookie to this station across redeploys.
  const signingKey = configured ? createHmac('sha256', key).update(password).digest() : null
  const revoked = new Set()
  let busy = false, attempts = [], jobs = []
  return createServer({ requestTimeout: 10000 }, async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    const send = (status, data, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type })
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data))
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

    if (req.method === 'GET') {
      if (req.url === '/session') return send(200, { session: session() })
      if (req.url === '/health') return send(200, { revision: env.RAILWAY_GIT_COMMIT_SHA || 'local', configured })
      const asset = assets.get(req.url.split('?')[0])
      if (asset) return send(200, asset[1], asset[0] + '; charset=utf-8')
    }
    if (req.method !== 'POST' || !['/unlock', '/lock', '/song'].includes(req.url)) return fail(404, 'Not found')
    if (req.headers.origin !== origin) return fail(403, 'Same-origin requests only.')
    if (req.url === '/lock') {
      const id = session()
      if (id) revoked.add(id)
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
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
    if (!prompt || prompt.length > 500) return fail(400, 'Enter 1–500 characters.')
    if (busy) return fail(409, 'Station is composing. Try again later.')
    jobs = jobs.filter(time => time > now - 3600000)
    if (jobs.length >= 12) return fail(429, 'Station limit reached. Try again in an hour.')
    jobs.push(now)
    busy = true
    try {
      const song = await compose(prompt, client)
      send(200, song, 'audio/mpeg')
    } catch (error) {
      fail(502, error instanceof ProviderError ? error.message : 'Generation interrupted. Check your credits before trying again.')
    } finally { busy = false }
  })
}

if (import.meta.main) station().listen(Number(process.env.PORT || 3000), '0.0.0.0')
