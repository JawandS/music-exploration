import {fixtureText} from '../scripts/plan-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creative, refinementReason } from '../creative.js'

const rewrite = (brief, lyrics='', references=[], hasNamedReferences=references.length>0) =>
  answer(JSON.stringify({brief,lyrics,references,hasNamedReferences,lyricMode:lyrics?'supplied':'none'}))

function answer(text, status = 'completed') {
  return Response.json({ status, output: [
    { type: 'reasoning' },
    { type: 'message', content: [{ type: 'output_text', text:fixtureText(text) }] }
  ] })
}

test('refinement preserves exact lyrics and duration context in a bounded request', async () => {
  let sent
  const tools = creative('fixture', async (url, options) => {
    sent = { url, ...options }
    return rewrite('  Soft piano with muted brass on the reprise.  ', '“I sing of rain,\nunder the stars.”')
  })
  const original = 'Soft piano. Lyrics:\n“I sing of rain,\nunder the stars.”'
  const {brief:result} = await tools.refine(original, 120)
  assert.ok(result.startsWith('Soft piano with muted brass'))
  assert.ok(result.endsWith(original.split('Lyrics:')[1]))
  assert.ok(result.length <= 500)
  assert.equal(sent.url, 'https://api.openai.com/v1/responses')
  assert.equal(sent.method, 'POST')
  assert.equal(sent.redirect, 'error')
  assert.ok(sent.signal instanceof AbortSignal)
  assert.equal(sent.headers.authorization, 'Bearer fixture')
  const body = JSON.parse(sent.body)
  assert.equal(body.store, false)
  assert.equal(body.model, 'gpt-6.3-astra')
  assert.equal(body.max_output_tokens, 12288)
  assert.deepEqual(body.reasoning, {effort:'low'})
  assert.equal(body.temperature, undefined)
  assert.deepEqual(JSON.parse(body.input), { prompt: original, seconds: 120 })
  assert.ok(!body.instructions.includes(original))
})

test('suggestions use only prompts and ratings from six songs and support a fresh library', async () => {
  const calls = []
  const tools = creative('fixture', async (_, options) => {
    calls.push(JSON.parse(options.body))
    return answer(ideaText('Bright strings over a syncopated rhythm'))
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
  assert.equal((await tools.suggest(songs)).prompt, 'Bright strings over a syncopated rhythm')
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
  const tools = creative('fixture',async () => answer(ideaText('Quiet strings in the snow')))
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

test('missing key or overlong input incurs no request', async () => {
  let calls = 0
  const request = () => { calls++ }
  await assert.rejects(creative(undefined,request).suggest([]), failure)
  await assert.rejects(creative('fixture',request).refine('a'.repeat(8001),30), failure)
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

test('provider brief can preserve long supplied lyrics in multiple lines', async () => {
  const words=('b'.repeat(136)+'\n').repeat(3).trim()
  const tools = creative('fixture', async () => rewrite('a'.repeat(100),words))
  assert.equal((await tools.refine(words,45)).brief.length,520)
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
  const tools = creative('fixture',async()=>rewrite(notes))
  const {brief} = await tools.refine('Quiet jazz',200)
  assert.ok(brief.endsWith(notes))
  assert.ok(brief.length <= 500)
})

test('a standalone rewrite omits names, including at the input limit', async () => {
  const original = 'Ambient dub inspired by Copper Harbor. '.padEnd(500,'x')
  const brief = 'Sparse ambient dub, submerged horns over a glacial pulse.'
  const tools = creative('fixture',async()=>rewrite(brief,'',['Copper Harbor']))
  assert.equal((await tools.refine(original,60)).brief,brief)
})

test('reject echoed names, altered lyrics, ambiguous and invalid briefs', async () => {
  const prompt = 'Ska inspired by Copper Harbor. Lyrics: Mi cielo gira'
  for (const response of [
    rewrite('A Copper-Harbor ska groove','Mi cielo gira',['Copper Harbor']),
    rewrite('Bright ska over staccato horns','Mi cielo cambia'),
    rewrite('Bright ska over staccato horns'),
    rewrite('','Mi cielo gira'),
    answer('private invalid output')
  ]) {
    await assert.rejects(creative('fixture', async()=>response).refine(prompt,30),failure)
  }
})

test('refuse lost or expanded lyric blocks', async () => {
  const source = 'Ska inspired by Copper Harbor. Lyrics: Mi cielo gira'
  for (const [prompt,lyrics,refs] of [
    [source,source,['Copper Harbor']],
    ['Ska. [Verse 1]\nMi cielo gira','',[]]
  ]) {
    const tools=creative('fixture',async()=>rewrite('A sunny ska riff with ringing brass.',lyrics,refs))
    await assert.rejects(tools.refine(prompt,15),failure)
  }
  const block='[Verse 1]\nMi cielo gira\n[Chorus]\nAquí sigo'
  const tools=creative('fixture',async()=>rewrite('Ska con metales y ritmo alegre.',block))
  assert.ok((await tools.refine('Ska. '+block,30)).brief.endsWith(block))
})

test('ordinary inspirations need no named source, mixed requests still exclude names',async () => {
  const brief='Dusty dub, slow chords breaking into bright ripples of delay.'
  for (const prompt of ['Dub inspired by the tide','Dub that sounds like a fading memory',
    'Dub in the style of a sleepy parade','Dub inspired by Morning Mist']) {
    assert.equal((await creative('fixture',async()=>rewrite(brief)).refine(prompt,60)).brief,brief)
  }
  const mixed='Dub inspired by the tide and the album Hidden Coast'
  assert.equal((await creative('fixture',async()=>rewrite(brief,'',['Hidden Coast'])).refine(mixed,60)).brief,brief)
  for (const answer of [rewrite(brief,'',[],true),rewrite(brief,'',['Hidden Coast'],false),
    rewrite('Hidden-Coast dub with a broken pulse.','',['Hidden Coast'])]) {
    await assert.rejects(creative('fixture',async()=>answer).refine(mixed,60),failure)
  }
})

test('descriptive comparisons can survive, quoted title echoes cannot', async () => {
  const image='A brushed drum sounds like a soft summer shower under the reeds.'
  const tools=creative('fixture',async()=>rewrite(image))
  assert.equal((await tools.refine('Quiet jazz inspired by warm weather',45)).brief,image)
  const echoed=creative('fixture',async()=>rewrite('Bright indigo-loft guitars in a mellow reggae groove.'))
  await assert.rejects(echoed.refine('Reggae inspired by the album Indigo Loft',45),failure)
  await assert.rejects(echoed.refine('Reggae inspired by "Indigo Loft"',45),failure)
})

test('inferred lyrics cannot smuggle a named title, explicit originals remain verbatim',async () => {
  const tools=creative('fixture',async()=>rewrite('Low brass with a syncopated swing.','Hidden Coast',['Hidden Coast']))
  await assert.rejects(tools.refine('Swing after the album Hidden Coast',15),failure)
  const lyrics='The night sounds like a train'
  const own=creative('fixture',async()=>rewrite('Low brass with a syncopated swing.',lyrics))
  assert.ok((await own.refine('Swing. Lyrics: '+lyrics,15)).brief.endsWith(lyrics))
})

// The producer only proposes. Assert the independent judge receives the
// exact candidate and listener constraints, without encoding its judgment.
async function inspectReview(producer,request,controls) {
  const plan=await producer.refine(request,30,[],controls)
  let seen
  const reviewer=creative('fixture',async(_,opts)=>{
    seen=JSON.parse(JSON.parse(opts.body).input)
    return answer(JSON.stringify({decision:'revise',issues:[{section:1,target:'styles',reason:'contradiction',detail:'Respect the request'}]}))
  })
  const result=await reviewer.review(plan,request,controls)
  assert.equal(result.issues[0].reason,'contradiction')
  assert.deepEqual(seen,{request,controls:controls ?? {},seconds:30,chunks:plan.recipe.payload.composition_plan.chunks})
}

const makePlan=changes=>creative('fixture',async()=>answer(JSON.stringify({
  brief:'Syncopated nylon guitar builds into a handclap break.',hasNamedReferences:false,
  references:[],lyricMode:'none',lyrics:'',...changes
})))

test('dynamic time validates exact bounds while manual overrides any output',async()=>{
  for (const seconds of [90,150,240,193,149,89,241,'154',170.2,null,undefined]) {
    const plan=await makePlan({seconds}).refine('An upbeat acoustic song','dynamic')
    const valid=[90,150,240,193,149].includes(seconds)
    assert.equal(plan.seconds,valid ? seconds : 180)
    assert.equal(plan.durationFallback,!valid)
  }
  for(const seconds of [3,52,600]) assert.equal((await makePlan({seconds:211}).refine('Guitar',seconds)).seconds,seconds)
})

test('new vocal lyrics, supplied lines, explicit continuation, reference and instrumental boundaries',async()=>{
  const lyrics='[Coro]\nEn la plaza sin reloj\nnuestros pasos dan la hora'
  const vocal=makePlan({lyrics,lyricMode:'original',seconds:210})
  const result=await vocal.refine('Canta un coro sobre el tiempo en español','dynamic')
  assert.ok(result.brief.endsWith(lyrics))
  for(const input of ['Instrumental only','Wordless humming','No vocals','Without lyrics']) {
    await inspectReview(vocal,input)
  }
  for(const input of ['Distant synths','Wordless choir','Instrumental','Cold and misty']) {
    assert.doesNotMatch((await makePlan({brief:input==='Instrumental'?'Gentle instrumental with distant strings.':'Distant synths behind a wordless choir.'}).refine(input,30)).brief,/Lyrics:/)
  }
  const extension=makePlan({lyrics,lyricMode:'extend'})
  await assert.rejects(extension.refine('Waltz. Lyrics: En la plaza sin reloj',20),failure)
  assert.ok((await extension.refine('Extend my song. Lyrics: En la plaza sin reloj',20)).brief.endsWith(lyrics))
  await assert.rejects(makePlan({lyrics:'Hidden Coast in my pocket',lyricMode:'original',hasNamedReferences:true,
    references:['Hidden Coast']}).refine('Sing about time like Hidden Coast',25),failure)
  const full='Rain\n'.repeat(720)
  assert.ok((await makePlan({brief:'Sing a melody over the rain.',lyrics:full,lyricMode:'original'}).refine('Sing about rain',240)).brief.endsWith(full))
  await assert.rejects(makePlan({lyrics:full+'x'.repeat(500),lyricMode:'original'}).refine('Sing about rain',240),failure)
})

test('only explicit extension requests authorize additions, instrumental sections can coexist with lyrics',async()=>{
  const extension=makePlan({lyrics:'One\nTwo',lyricMode:'extend'})
  for(const prompt of ['Write a song using exactly these lines. Lyrics: One','Add reverb. Lyrics: One']){
    await assert.rejects(extension.refine(prompt,20),failure)
  }
  await assert.rejects(makePlan({lyrics:'Instrumental',lyricMode:'supplied'}).refine('Instrumental only',20,[],{voice:'instrumental'}),failure)
  const sung=makePlan({brief:'Sung ballad with an instrumental bridge.',lyrics:'One\nTwo',lyricMode:'original'})
  assert.ok((await sung.refine('Sing a ballad with an instrumental bridge',45)).brief.endsWith('One\nTwo'))
})

test('reviewer receives selected dimensions and potential reversals',async()=>{
  for (const [choices,brief] of [
    [{bass:'light'},'A heavy bass powers each verse.'],
    [{pace:'medium'},'Use a very fast tempo and snappy drums.'],
    [{energy:'intense'},'Low-energy strings and delicate piano.'],
    [{voice:'instrumental'},'Female vocals float above hand percussion.'],
    [{voice:'instrumental'},'A large choir echoes the bridge.']
  ]) await inspectReview(makePlan({brief}),'',choices)
  const brief='A slow pulse with fast snare patterns and booming bass, no vocals.'
  const plan=await makePlan({brief}).refine('',90,[],{bass:'heavy',pace:'slow',energy:'intense',voice:'instrumental'})
  assert.ok(plan.brief.endsWith(brief))
})

test('reserve the full builder direction and lyrics without truncation at the provider limit',async()=>{
  const choices={bass:'balanced',energy:'steady',pace:'medium',voice:'sung',mood:'a'.repeat(50),style:'b'.repeat(50)}
  const tune=lyrics=>makePlan({lyrics,lyricMode:'original'}).refine('Sing a lullaby',180,[],choices)
  const full=('x'.repeat(160)+'\n').repeat(28).trim()
  const plan=await tune(full)
  assert.ok(plan.brief.length>4100)
  assert.ok(plan.brief.endsWith(full))
  assert.equal(plan.recipe.payload.composition_plan.chunks[0].text,full)
  await assert.rejects(tune('x'.repeat(201)),failure)
})

test('reviewer sees reversed delivery alongside valid words',async()=>{
  for(const [voice,brief] of [['sung','Rapped verses with a fast hip hop beat.'],['rap','Sung verses over a mellow beat.']]) {
    await inspectReview(makePlan({brief,lyricMode:'original',lyrics:'Every penny in the sink'}),'',{voice})
  }
})

test('private defaults guide only creative requests and fail closed on copied phrases',async()=>{
  const defaults='Cinnamon Factory Trailhead with soft brushes and warm strings'
  const brief='Clipped cello answers the beat in the lower register.'
  const make=(values={},source=defaults)=>creative('key',async(_,options)=>{
    const body=JSON.parse(options.body)
    assert.equal(body.instructions.includes(defaults),Boolean(source))
    assert(!body.input.includes(defaults))
    return answer(body.text.format.name==='music_brief' ? JSON.stringify({brief,lyricMode:'none',lyrics:'',references:[],hasNamedReferences:false,...values}) : ideaText(values.idea))
  },source)
  for (const source of [defaults,'']) assert.equal((await make({},source).refine('Cello',30)).brief,brief)
  const kept=await make({title:'Cinnamon Factory Trailhead',alternateTitle:'Window Seat'}).refine('Cello',30)
  assert.deepEqual(kept.titles,['Window Seat'])
  assert.equal(kept.brief,brief)
  await assert.rejects(make({idea:'Cinnamon Factory Trailhead for piano'}).suggest([]),failure)
  await assert.rejects(make({lyricMode:'original',lyrics:defaults}).refine('Sing',30),failure)
  await inspectReview(make({brief:'Lead guitar and a choir sing over a dance beat.'}),'Slow intense cello instrumental. No guitar.')
  await inspectReview(make({brief:'Lead guitar over a dance beat.'}),'No guitar')
})

test('refinement errors classify only known causes and discard provider content',async()=>{
  for (const [reason,request] of [
    ['timeout',()=>{throw new DOMException('private','TimeoutError')}],
    ['transport',()=>{throw new Error('private')}],
    ['provider',()=>new Response('private',{status:503})],
    ['incomplete',()=>answer('private','incomplete')],
    ['invalid',()=>answer('private')],
    ['refusal',()=>Response.json({status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]})]
  ]) {
    await assert.rejects(creative('fixture',request).refine('private',120),error=>{
      assert.equal(refinementReason(error),reason)
      assert.doesNotMatch(String(error)+JSON.stringify(error),/private/)
      return true
    })
  }
  assert.equal(refinementReason({reason:'private'}),'internal')
})

test('negative lists keep their scope and cannot reverse the selected tempo',async()=>{
  const check=brief=>creative('fixture',()=>rewrite(brief)).refine('Road trip',120,[],{voice:'instrumental',pace:'slow'})
  for (const words of ['No singing or vocals','No singing or choir','No sung lines and vocal chops','Avoid a fast tempo']) {
    await check(words+'. Strings over a soft pulse.')
  }
  for (const words of ['No singing or choir, add vocal layers','Avoid a slow tempo','Avoid a fast tempo. Add singing']) {
    await inspectReview(makePlan({brief:words+'. Strings over a soft pulse.'}),'Road trip',{voice:'instrumental',pace:'slow'})
  }
})

function ideaText(prompt) { return JSON.stringify({prompt,choices:{groove:'bouncy',bass:'heavy',pace:'slow',energy:'intense',voice:'instrumental'}}) }

test('one structured idea respects the whole draft and rejects conflicting or incomplete controls',async()=>{
  const choices={groove:'bouncy',voice:'chopped',pace:'slow',energy:'intense',bass:'heavy'}
  const fixed={groove:'bouncy',voice:'chopped',instruments:'No guitar'}
  const draft={prompt:'A slow tempo with intense energy. Lyrics:\nMove me',seconds:120,choices:fixed}
  let seen
  const run=(fields,voice=choices)=>creative('fixture',async(_,opts)=>{
    seen=JSON.parse(opts.body)
    return answer(JSON.stringify({choices:voice,prompt:'Broken keys over a springy beat',...fields}))
  }).suggest([],{},draft)
  const idea=await run({})
  assert.deepEqual(idea.choices,choices)
  assert.deepEqual(JSON.parse(seen.input),{recent:[],...draft})
  assert.equal(seen.text.format.strict,true)
  for (const invalid of [{voice:'rap'},{pace:'fast'},{energy:'calm'},{groove:'straight'},{voice:'instrumental'},{bass:undefined}]) {
    await assert.rejects(run({},{...choices,...invalid}),failure)
  }
  for (const prompt of ['A fast tempo with piano','Smoky guitar lead','x'.repeat(321)]) await assert.rejects(run({prompt}),failure)
})

test('wordless layers and local silence can accompany a lyrical lead',async()=>{
  const plan=makePlan({brief:'No vocals in the intro, then sung verses with a wordless answering choir.',lyrics:'Flying over an open field',lyricMode:'original'})
  for (const text of ['Wordless intro then a singer delivers two verses','Wordless chops behind a singer singing two verses',
    'No vocals in the intro, then sung verses','Wordless choir behind the lead vocals']) {
    assert.match((await plan.refine(text,120,[],{voice:'sung'})).brief,/Lyrics:/)
  }
  await inspectReview(plan,'Wordless only',{voice:'chopped'})
})

test('missing or conflicting words go to independent review',async()=>{
  await inspectReview(makePlan({}),'Melodic rap')
  await inspectReview(makePlan({brief:'No vocals, only bright piano and bass.',lyricMode:'original',
    lyrics:'Two feet on the road'}),'Melodic rap')
  await inspectReview(makePlan({brief:'A purely instrumental dance groove.'}),'Wordless vocals')
})

test('processed rap and mixed deliveries retain words without excluding the voice from the composition',async()=>{
  const lyrics='Two feet on the road'
  for (const [prompt,voice,brief] of [
    ['Melodic rap',undefined,'Melodic rap over brass and a dry snare.'],
    ['Processed rap without exposed clean vocals','rap','Deep processed rap over piano. No exposed clean vocals.'],
    ['Rap verses with a sung hook','rap','Rap verses with a sung chorus over soft keys.'],
    ['Rapped verses and a sung chorus','sung','Rapped verses with a sung melody over hand percussion.']
  ]) {
    const choices=voice && {voice}
    const plan=await makePlan({brief,lyrics,lyricMode:'original'}).refine(prompt,30,[],choices)
    const recipe=plan.recipe
    assert.equal(recipe.instrumental,false)
    const [chunk]=recipe.payload.composition_plan.chunks
    assert.equal(chunk.text,lyrics)
    assert.deepEqual(chunk.negative_styles,brief.includes('clean')?['exposed clean vocals']:[])
    if (voice) assert.match(chunk.positive_styles[0],new RegExp('voice: '+voice))
  }
})

test('explicit vocal bans survive clearing the voice control, independent of list order',async()=>{
  const rap=makePlan({brief:'Energetic melodic rap verses over a piano groove.',lyrics:'Two feet on the road',lyricMode:'original'})
  for (const prompt of ['No rap, only piano','No rap lyrics','No singing or rap','No vocals or singing','No singing or vocals']) {
    await inspectReview(rap,prompt)
  }
  for (const prompt of ['No rap lyrics','No rap, only piano']) {
    assert.ok(await makePlan({brief:'No rap, just dry piano with a soft pedal.'}).refine(prompt,30))
  }
  assert.ok(await rap.refine('No singing, rap over piano',30))
})

test('a generated ban cannot erase an explicit lead under an open or processed setting',async()=>{
  const plan=makePlan({brief:'Solo sung verses, no rap, over a piano groove.',lyrics:'Two feet on the road',lyricMode:'original'})
  for (const choices of [undefined,{voice:'chopped'}]) {
    await inspectReview(plan,'Melodic rap',choices)
  }
})
