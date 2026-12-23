export class ProviderError extends Error {}

async function musicClient(key, request) {
  // Avoid loading the generated SDK tree on the path to Railway readiness.
  const { ElevenLabsClient } = await import('@elevenlabs/elevenlabs-js')
  return new ElevenLabsClient({
    apiKey: key,
    maxRetries: 0,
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

export function audioLimit(seconds) {
  return Math.max(4_000_000, seconds * 42_000 + 500_000)
}

export async function compose(prompt, seconds, key, request) {
  const client = await musicClient(key,request)
  const timeoutInSeconds = Math.max(150, 90 + seconds * 2)
  let stream, cost = null
  try {
    const {data,rawResponse} = await client.music.compose({
      prompt, modelId: 'music_v2_5', musicLengthMs: seconds * 1000
    }, {
      // Keep the deadline active after response headers arrive.
      timeoutInSeconds, abortSignal: AbortSignal.timeout(timeoutInSeconds * 1000)
    }).withRawResponse()
    stream = data
    const header = rawResponse.headers.get('character-cost')
    if (/^\d+$/.test(header) && Number.isSafeInteger(Number(header))) cost = Number(header)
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
    if (size > audioLimit(seconds)) throw new Error()
    chunks.push(part)
  }
  if (!size) throw new Error()
  return {audio:Buffer.concat(chunks),cost}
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
