import { sdkPlan } from './recipe.js'
import { readPerformance } from './performance.js'
import { completeMp3 } from './progressive.js'
const modelAccess = 'Check access to the Music 2.5 model in ElevenLabs.'
const quota = 'Check your ElevenLabs credit balance and key spending limit.'
const busy = 'ElevenLabs is busy. Wait before making another request.'
const reasons = new Map(Object.entries({
  bad_prompt: 'ElevenLabs rejected the description. Edit it to describe the sound without names or quoted material.',
  bad_composition_plan: 'ElevenLabs rejected the arrangement. Edit the musical description and use original material.',
  invalid_text: 'Check the description for unsupported characters.',
  max_character_limit_exceeded: 'Shorten your description and review the lyrics.',
  invalid_parameters: 'ElevenLabs rejected a request setting. Check the description and duration.',
  invalid_music_length: 'Try a different song duration.',
  audio_too_long: 'Choose a shorter duration.',
  audio_too_short: 'Choose a longer duration.',
  unsupported_model: modelAccess, model_access_denied: modelAccess, model_not_found: modelAccess,
  invalid_output_format: 'ElevenLabs rejected the audio format. Check the station configuration.',
  invalid_api_key: 'Check your ElevenLabs key.',
  insufficient_permissions: 'Enable Music access on the ElevenLabs key.',
  missing_permissions: 'Enable Music access on the ElevenLabs key.',
  subscription_required: 'Check the ElevenLabs subscription for Music access.',
  quota_exceeded: quota, insufficient_credits: quota,
  rate_limit_exceeded: busy, concurrent_limit_exceeded: busy, system_busy: busy
}))

// Never pass provider prose, suggestions or arbitrary field values to the SDK or browser.
async function rejection(response) {
  const chunks = []
  let size = 0
  try {
    for await (const part of response.body) {
      size += part.length
      if (size > 16384) return null
      chunks.push(part)
    }
    const body = JSON.parse(Buffer.concat(chunks).toString())
    const detail = body?.detail ?? body?.error ?? body
    const code = [detail?.code,detail?.status,detail?.type,detail?.data?.code,detail]
      .find(value => reasons.has(value))
    if (!reasons.has(code)) return null
    const param = code === 'invalid_parameters' ? detail.param : null
    const message = param === 'music_length_ms' ? 'ElevenLabs rejected this duration. Choose another length.'
      : param === 'model_id' ? modelAccess
      : param === 'prompt' ? reasons.get('bad_prompt') : reasons.get(code)
    return {code,message}
  } catch { return null }
}

export class ProviderError extends Error {
  constructor(status,reason) {
    const messages = {
      400: 'ElevenLabs declined this request (400). The reason is unknown. Review the request before trying again.',
      401: 'Check your ElevenLabs key and paid plan.',
      403: 'Check Music access on your ElevenLabs key.',
      422: 'ElevenLabs could not validate the request. Check the description and duration.',
      429: busy
    }
    super(reason?.message || messages[status] || 'The music service is unavailable. Check credits before retrying.')
    this.code = reason?.code
  }
}

async function musicClient(key, request, transport) {
  // Avoid loading the generated SDK tree on the path to Railway readiness.
  const { ElevenLabsClient } = await import('@elevenlabs/elevenlabs-js')
  return new ElevenLabsClient({
    apiKey: key,
    maxRetries: 0,
    logging: { silent: true },
    async fetch(url, options) {
      const response = await request(url, { ...options, redirect: 'error' })
      if (response.ok && response.headers.get('content-type')?.startsWith('audio/')) { transport.audio=response.body; return response }
      if (response.ok && /^text\/event-stream(?:;|$)/i.test(response.headers.get('content-type'))) {
        // The SDK exposes headers but omits the raw body. Retain the original
        // stream at the fetch boundary, before its JSON-line deserializer.
        transport.events=response.body
        return response
      }

      if (response.ok) await response.body?.cancel()
      else transport.reason = await rejection(response)
      return new Response(null, { status: response.ok ? 502 : response.status })
    }
  })
}

export function audioLimit(seconds) {
  return Math.max(4_000_000, seconds * 42_000 + 500_000)
}

export async function compose(prompt, seconds, key, request, feed, detailed=false, recipe, onId) {
  const transport = {}
  const client = await musicClient(key,request,transport)
  const timeoutInSeconds = Math.max(150, 90 + seconds * 2)
  let stream, events, songId, cost = null
  try {
    const {data,rawResponse} = await client.music[detailed ? 'composeDetailedStream' : 'stream']({
      outputFormat:'mp3_48000_192', ...(detailed && {withTimestamps:true}),
      modelId:'music_v2_5', ...(recipe ? sdkPlan(recipe) : {prompt,musicLengthMs:seconds*1000})
    }, {
      // Keep the deadline active after response headers arrive.
      timeoutInSeconds, abortSignal: AbortSignal.timeout(timeoutInSeconds * 1000)
    }).withRawResponse()
    const id=rawResponse.headers.get('song-id')
    if (/^[a-zA-Z0-9_-]{1,128}$/.test(id || '')) songId=id
    events = transport.events
    stream = events || (detailed ? transport.audio : data)
    const header = rawResponse.headers.get('character-cost')
    if (/^\d+$/.test(header) && Number.isSafeInteger(Number(header))) cost = Number(header)
  } catch (error) {
    throw new ProviderError(error.statusCode,transport.reason)
  }
  if (songId) onId?.(songId)
  let size = 0
  const chunks = []
  const push=part=>{
    size += part.length
    if (size > audioLimit(seconds)) throw new Error()
    chunks.push(part)
    feed?.push(part)
  }
  let lyrics
  if (events) lyrics=await readPerformance(stream,audioLimit(seconds),seconds,push)
  else for await (const part of stream) push(part)
  if (!size) throw new Error()
  const audio=Buffer.concat(chunks)
  if (!completeMp3(audio,seconds)) throw new Error('Incomplete recording')
  return {audio,cost,lyrics,...(songId && {songId})}
}

export async function balance(key,request) {
  try {
    const response = await request('https://api.elevenlabs.io/v1/user/subscription',{
      method:'GET',headers:{'xi-api-key':key},redirect:'error',signal:AbortSignal.timeout(3500)
    })
    if (!response.ok) {
      await response.body?.cancel()
      return null
    }
    const {character_count:used,character_limit:limit} = await response.json()
    if ([used,limit].every(n=>Number.isSafeInteger(n) && n>=0)) return {used,limit}
  } catch {}
  return null
}
