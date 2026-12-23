import test from 'node:test'
import assert from 'node:assert/strict'
import { creative } from '../creative.js'

function answer(text, status = 'completed') {
  return Response.json({ status, output: [
    { type: 'reasoning' },
    { type: 'message', content: [{ type: 'output_text', text }] }
  ] })
}

test('refinement preserves exact lyrics and duration context in a bounded request', async () => {
  let sent
  const tools = creative('fixture', async (url, options) => {
    sent = { url, ...options }
    return answer('  Bring in muted brass on the reprise.  ')
  })
  const original = 'Soft piano. Lyrics:\n“I sing of rain,\nunder the stars.”'
  const result = await tools.refine(original, 120)
  assert.ok(result.startsWith(original))
  assert.ok(result.endsWith('Bring in muted brass on the reprise.'))
  assert.ok(result.length <= 500)
  assert.equal(sent.url, 'https://api.openai.com/v1/responses')
  assert.equal(sent.method, 'POST')
  assert.equal(sent.redirect, 'error')
  assert.ok(sent.signal instanceof AbortSignal)
  assert.equal(sent.headers.authorization, 'Bearer fixture')
  const body = JSON.parse(sent.body)
  assert.equal(body.store, false)
  assert.equal(body.model, 'gpt-6.3-astra')
  assert.equal(body.max_output_tokens, 2048)
  assert.deepEqual(body.reasoning, {effort:'low'})
  assert.equal(body.temperature, undefined)
  assert.deepEqual(JSON.parse(body.input), { prompt: original, seconds: 120 })
  assert.ok(!body.instructions.includes(original))
})

test('suggestions use only prompts and ratings from six songs and support a fresh library', async () => {
  const calls = []
  const tools = creative('fixture', async (_, options) => {
    calls.push(JSON.parse(options.body))
    return answer('Bright strings over a syncopated rhythm')
  })
  const songs = [
    { prompt:'Fog', rating:'like', cost:27, id:'private' },
    { prompt:'Brass', rating:'dislike' },
    { prompt:'Cold', rating:null },
    { prompt:'Keys' },
    { prompt:'Woodwinds', rating:'unexpected' },
    { prompt:'Harpsichord', rating:'like' },
    { prompt:'Old', rating:'dislike' }
  ]
  assert.equal(await tools.suggest(songs), 'Bright strings over a syncopated rhythm')
  assert.deepEqual(JSON.parse(calls[0].input), {recent:[
    {prompt:'Fog', rating:'like'}, {prompt:'Brass', rating:'dislike'},
    {prompt:'Cold', rating:null}, {prompt:'Keys', rating:null},
    {prompt:'Woodwinds', rating:null}, {prompt:'Harpsichord', rating:'like'}
  ]})
  assert.match(calls[0].instructions, /Favor .*liked songs/)
  assert.match(calls[0].instructions, /Avoid .*disliked songs/)
  assert.match(calls[0].instructions, /Never quote prior prompts/)
  await tools.suggest([])
  assert.deepEqual(JSON.parse(calls[1].input), {recent:[]})
  assert.match(calls[1].instructions, /Start from scratch/)
})

test('suggestions reject verbatim copies of prior prompts', async () => {
  const tools = creative('fixture',async () => answer('Quiet strings in the snow'))
  await assert.rejects(tools.suggest([{prompt:'quiet strings in the snow',rating:'like'}]), failure)
})

test('one high-quality square JPEG cover, no follow-up download', async () => {
  const jpeg = Buffer.from('ffd8ffe000104a464946ffd9','hex')
  const calls = []
  const tools = creative('fixture', async (url, options) => {
    calls.push({url, ...options})
    return Response.json({ data: [{ b64_json: jpeg.toString('base64') }] })
  })
  assert.deepEqual(await tools.cover('Quiet horns'), jpeg)
  assert.equal(calls.length,1)
  assert.equal(calls[0].url, 'https://api.openai.com/v1/images/generations')
  const body = JSON.parse(calls[0].body)
  assert.equal(body.n,1)
  assert.equal(body.output_format,'jpeg')
  assert.equal(body.size,'1024x1024')
  assert.equal(body.model,'gpt-image-2.6-sunburst')
  assert.equal(body.quality,'high')
  assert.match(body.prompt,/Quiet horns/)
})

const failure = {message:'OpenAI creative tools unavailable.'}

test('missing key or insufficient prompt room incurs no request', async () => {
  let calls = 0
  const request = () => { calls++ }
  await assert.rejects(creative(undefined,request).suggest([]), failure)
  await assert.rejects(creative('fixture',request).refine('a'.repeat(500),30), failure)
  assert.equal(calls,0)
})

test('no retries or private errors on rate limits, failures, refusals or invalid output', async () => {
  for (const respond of [
    () => new Response('private details',{status:429}),
    () => { throw new Error('private details') },
    () => answer('Partial', 'incomplete'),
    () => answer('a'.repeat(501)),
    () => Response.json({ status:'completed', output:[{type:'message',content:[{type:'refusal'}]}] }),
    () => new Response('private malformed response')
  ]) {
    let calls = 0
    const tools = creative('fixture', async () => { calls++; return respond() })
    await assert.rejects(tools.refine('Piano',30), failure)
    assert.equal(calls,1)
  }
  const tools = creative('fixture',async () => Response.json({data:[{b64_json:'invalid'}]}))
  await assert.rejects(tools.cover('Brass'), failure)
})

test('oversized responses cancel the stream, timeouts abort the provider request', async t => {
  let cancelled = false
  const oversized = creative('fixture',async () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(32001)) },
    cancel() { cancelled = true }
  })))
  await assert.rejects(oversized.suggest([]),failure)
  assert.equal(cancelled,true)
  const deadline = t.mock.method(AbortSignal,'timeout',() => AbortSignal.abort())
  const stalled = creative('fixture',async (_, {signal}) => signal.throwIfAborted())
  await assert.rejects(stalled.suggest([]),failure)
  await assert.rejects(stalled.cover('Brass'),failure)
  assert.deepEqual(deadline.mock.calls.map(call => call.arguments[0]),[30000,240000])
})

test('preserve the original instead of truncating when production notes will not fit', async () => {
  const tools = creative('fixture', async () => answer('a'.repeat(100)))
  await assert.rejects(tools.refine('b'.repeat(410), 45), failure)
})

test('decoded JPEG bytes must fit the library reservation', async () => {
  const jpeg = Buffer.alloc(4000001)
  jpeg.writeUIntBE(0xffd8ff,0,3)
  jpeg.writeUInt16BE(0xffd9,jpeg.length-2)
  const tools = creative('fixture', async () => Response.json({data:[{b64_json:jpeg.toString('base64')}]}))
  await assert.rejects(tools.cover('Cello'),failure)
})

test('sparse prompts leave room for several musical decisions in one request', async () => {
  const notes = 'Open with a brushed snare and low bass pulse. Layer tightly voiced horns over the second refrain. Let the brass fade into a quiet piano figure before the final verse returns to the original bass line.'
  const tools = creative('fixture',async()=>answer(notes))
  const brief = await tools.refine('Quiet jazz',200)
  assert.ok(brief.endsWith(notes))
  assert.ok(brief.length <= 500)
})
