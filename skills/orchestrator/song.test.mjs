import test from 'node:test'
import assert from 'node:assert/strict'
import {ownerAPI} from './song.mjs'

test('chat song uses the exact preview once and recovers a lost response by reading',async t=>{
  const requestId=crypto.randomUUID()
  const input={title:'Night Bus',prompt:'Quiet synths',requestId,choices:{bass:'heavy'},seconds:'dynamic',slot:'night'}
  let submitted=0, refuse=true, ready=false, shared=false
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'error')
    const {pathname,origin}=new URL(url)
    assert.equal(origin,'https://radio.jawand.dev')
    if (pathname==='/unlock') return Response.json({session:'fixture'},{headers:{'set-cookie':'token=fake; Secure'}})
    assert.equal(options.headers.Cookie,'token=fake')
    assert.equal(options.headers['x-radio-session'],'fixture')
    if (pathname==='/session') return Response.json({session:'fixture',explicitTitle:true})
    if (pathname==='/jobs/'+requestId) {
      if (ready) return Response.json({id:requestId,public:shared,seconds:123,refinedPrompt:'fixture'})
      return submitted?Response.json({requestId},{status:202}):Response.json({reason:'status_unknown'},{status:409})
    }
    if (pathname==='/refine') {
      assert.equal(JSON.parse(options.body).title,input.title)
      if (refuse) return Response.json({},{status:422})
      return Response.json({brief:'fixture',token:'approved',seconds:123})
    }
    assert.equal(pathname,'/song')
    assert.deepEqual(JSON.parse(options.body),{...input,preview:'approved',resolvedSeconds:123})
    submitted++
    throw Error('lost reply')
  })
  const api=await ownerAPI('fictional password',()=>{})
  await assert.rejects(api.generate(input),/No music submitted/)
  assert.equal(submitted,0)
  refuse=false
  assert.equal((await api.status(requestId)).url,undefined)
  assert.equal((await api.generate(input)).state,'unknown')
  assert.equal((await api.status(requestId)).state,'pending')
  ready=true
  assert.equal((await api.status(requestId)).private,true)
  assert.equal((await api.status(requestId)).url,undefined)
  shared=true
  assert.equal((await api.status(requestId)).url,'https://radio.jawand.dev/s/'+requestId)
  assert.equal((await api.generate(input)).state,'saved')
  assert.equal(submitted,1)
})

test('private cue checks run before spend and never reach the server',async t=>{
  let calls=0,paid=0,brief='Solo flute\n\nLyrics:\nDouble time'
  const input={title:'Night Bus',requestId:crypto.randomUUID(),prompt:'Quick verse',seconds:100,requiredCues:[['double time','rapid verse']]}
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls++
    const path=new URL(url).pathname
    if(path==='/unlock') return Response.json({session:'fixture'},{headers:{'set-cookie':'token=fake'}})
    if(path==='/session') return Response.json({session:'fixture',explicitTitle:true})
    if(path.startsWith('/jobs/')) return Response.json({},{status:409})
    if(path==='/song') paid++
    if(options.body.includes('requiredCues')) throw Error('private data')
    if(path==='/refine') return Response.json({brief,token:'valid',seconds:100})
    return Response.json({requestId:input.requestId},{status:202})
  })
  const api=await ownerAPI('fixture password',()=>{})
  await assert.rejects(api.generate({...input,requiredCues:[['']]}),/Invalid cue/)
  assert.equal(calls,1)
  await assert.rejects(api.generate(input),/Missing cue group 1/)
  assert.equal(paid,0)
  brief='Precise DOUBLE-TIME flow'
  assert.equal((await api.generate(input)).state,'pending')
  assert.equal(paid,1)
})

test('direct brief requires support, checks cues, preserves original and skips refinement',async t=>{
  const prompt='  English vocal\n\nLyrics:\n'+'line\n'.repeat(110)
  const input={title:'Night Bus',requestId:crypto.randomUUID(),prompt,seconds:100,enhance:false,slot:'night',public:false}
  let supported=false,submits=0,refines=0
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const path=new URL(url).pathname
    if(path==='/unlock')return Response.json({session:'s'},{headers:{'set-cookie':'token=fake'}})
    if(path==='/session')return Response.json({session:'s',configured:true,openai:false,directBrief:supported,explicitTitle:supported})
    if(path.startsWith('/jobs/'))return Response.json({},{status:409})
    if(path==='/refine')refines++
    assert.equal(path,'/song')
    submits++
    assert.deepEqual(JSON.parse(options.body),{...input,prompt:prompt.trim()})
    return Response.json({requestId:input.requestId},{status:202})
  })
  const api=await ownerAPI('fixture password',()=>{})
  for(const wrong of [{enhance:'false'},{seconds:'dynamic'},{choices:{}},{photo:'x'},{preview:'x'},{resolvedSeconds:90},{prompt:' '},{prompt:'x'.repeat(4101)}]){
    await assert.rejects(api.generate({...input,...wrong}),/Invalid|fixed/)
  }
  await assert.rejects(api.generate(input),/unavailable/)
  supported=true
  await assert.rejects(api.generate({...input,requiredCues:[['line']]}),/Missing cue/)
  assert.equal(submits,0)
  assert.equal((await api.generate({...input,requiredCues:[['English']]})).state,'pending')
  assert.equal(submits,1)
  assert.equal(refines,0)
})

test('missing and generic titles fail before either provider, old server cannot drop the title',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async url=>{
    const path=new URL(url).pathname
    calls.push(path)
    if(path==='/unlock')return Response.json({session:'s'},{headers:{'set-cookie':'token=fake'}})
    if(path.startsWith('/jobs/'))return Response.json({},{status:409})
    return Response.json({session:'s',directBrief:true})
  })
  const api=await ownerAPI('fixture password',()=>{})
  for(const enhance of [true,false]){
    const job={prompt:'Heavy groove',requestId:crypto.randomUUID(),seconds:80,enhance}
    for(const title of [undefined,' ','Recording 41','Untitled','x'.repeat(73)])
      await assert.rejects(api.generate({...job,title}),/song title/)
    await assert.rejects(api.generate({...job,title:'Low Water'}),/Title support unavailable/)
  }
  assert.ok(calls.every(p=>p==='/unlock'||p==='/session'||p.startsWith('/jobs/')))
})

test('pause during refinement prevents submission',async t=>{
  let paused=false,paid=0
  t.mock.method(globalThis,'fetch',async url=>{
    const path=new URL(url).pathname
    if(path==='/unlock')return Response.json({session:'s'},{headers:{'set-cookie':'token=fake'}})
    if(path.startsWith('/jobs/'))return Response.json({},{status:409})
    if(path==='/session')return Response.json({session:'s',explicitTitle:true})
    if(path==='/refine'){
      paused=true
      return Response.json({brief:'fixture',token:'approved',seconds:100})
    }
    paid++
    throw Error('unexpected request')
  })
  const api=await ownerAPI('fixture password',()=>{if(paused)throw Error('paused')})
  await assert.rejects(api.generate({title:'Late Turn',prompt:'quiet bass',seconds:100,requestId:crypto.randomUUID()}),/paused/)
  assert.equal(paid,0)
})
