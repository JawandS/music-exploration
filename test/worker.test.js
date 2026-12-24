import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {fork} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdtempSync,readFileSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import test from 'node:test'

let number=0
const job=prompt=>({enhance:false,title:"Side Street "+(++number),queue:true,prompt,requestId:randomUUID(),seconds:3,public:false})
async function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'worker-'))
  let child,base,headers
  async function kill() {
    if (child?.exitCode===null && !child.signalCode) {
      const exit=once(child,'exit')
      child.kill('SIGKILL')
      await exit
    }
  }
  t.after(async()=>{await kill();rmSync(root,{recursive:true,force:true})})
  const request=(path,body,guest=false)=>fetch(base+path,{method:body?'POST':'GET',headers:guest?{}:headers,body:JSON.stringify(body)})
  async function start(mode='normal',id='') {
    await kill()
    child=fork(new URL('../scripts/worker-fixture.mjs',import.meta.url),[root,mode,id],{env:{PATH:process.env.PATH}})
    const [port]=await once(child,'message')
    base='http://127.0.0.1:'+port
    headers={origin:base,'content-type':'application/json'}
    const r=await request('/unlock',{password:'queue-test-fixture'})
    headers.cookie=r.headers.get('set-cookie').split(';')[0]
    headers['x-radio-session']=(await r.json()).session
  }
  async function status(item,until=r=>r.status!==202) {
    for (let i=0;i<160;i++) {
      const r=await request('/jobs/'+item.requestId)
      if (await until(r)) return r
      await delay(25)
    }
    assert.fail('worker timeout')
  }
  return {root,start,kill,request,status,calls:()=>existsSync(join(root,'calls'))?readFileSync(join(root,'calls'),'utf8').trim().split('\n'):[]}
}

test('process death during dispatch never replays. FIFO, cancellation, limits and isolation survive restart',{skip:!process.env.CI},async t=>{
  const {start,request,status,calls,root}=await fixture(t)
  await start('stall')
  const first={...job('first'),progressive:true}, second=job('fail'), third=job('third'), fourth=job('cancel')
  for (const item of [first,second,third,fourth]) assert.equal((await request('/song',item)).status,202)
  await status(first,async r=>(await r.json()).playable)
  assert.equal((await request('/song',job('full'))).status,429)
  assert.equal((await request('/song',first)).status,202)
  assert.equal((await request('/jobs',undefined,true)).status,404)
  assert.equal((await request('/jobs/'+first.requestId,undefined,true)).status,404)
  assert.equal((await request('/songs/'+first.requestId+'/audio',undefined,true)).status,404)
  assert.equal((await (await request('/jobs',{requestId:fourth.requestId,action:'remove'})).json()).cancelled,true)
  assert.equal((await (await request('/jobs')).json()).jobs.length,3)
  await start()
  assert.match((await (await status(first)).json()).error,/credits/)
  assert.equal((await status(second)).status,502)
  assert.equal((await (await status(third)).json()).public,false)
  assert.deepEqual(calls(),['first','fail','third'])
  assert.equal((await request('/song',first)).status,409)
  assert.equal((await request('/songs/'+third.requestId+'/audio',undefined,true)).status,404)
  await request('/jobs',{requestId:third.requestId,action:'seen'})
  assert(!(await (await request('/jobs')).json()).jobs.some(row=>row.requestId===third.requestId))
  assert(!readFileSync(join(root,'.requests.json'),'utf8').includes('sessionId'))
  for (let i=0;i<8;i++) {
    const item=job('more')
    await request('/song',item)
    assert.equal((await status(item)).status,200)
  }
  await start()
  assert.equal((await request('/song',job('limit'))).status,429)
})

test('complete bytes recover after atomic publish failure, incomplete data never becomes public',{skip:!process.env.CI},async t=>{
  const {root,start,kill,request,status,calls}=await fixture(t)
  for (const corrupt of [false,true]) {
    const item={...job('saved'),public:true}
    const dir=join(root,item.requestId)
    await start('save',item.requestId)
    await request('/song',item)
    assert.equal((await status(item)).status,507)
    assert.equal((await request('/s/'+item.requestId,undefined,true)).status,404)
    await kill()
    rmSync(join(dir,'new.json'),{recursive:true})
    if (corrupt) rmSync(join(dir,'audio.mp3'))
    await start()
    assert.equal((await status(item)).status,corrupt?507:200)
    assert.equal((await request('/s/'+item.requestId,undefined,true)).status,corrupt?404:200)
    const settings=await request('/songs/'+item.requestId+'/generation')
    assert.equal(settings.status,corrupt?404:200)
    if (!corrupt) assert.equal((await settings.json()).music.body.prompt,item.prompt)
  }
  assert.deepEqual(calls(),['saved','saved'])
})

test('failed durable acceptance and locked queued jobs cannot spend',{skip:!process.env.CI},async t=>{
  const {root,start,request,calls,status}=await fixture(t)
  await start('stall')
  mkdirSync(join(root,'.requests.json.tmp'))
  assert.equal((await request('/song',job('storage'))).status,507)
  rmSync(join(root,'.requests.json.tmp'),{recursive:true})
  const first=job('first'), next=job('second')
  await request('/song',first)
  await request('/song',next)
  for(let i=0;!calls().length && i<100;i++) await delay(25)
  await request('/lock',{})
  assert.equal((await request('/jobs')).status,401)
  await start()
  assert.match((await (await status(next)).json()).error,/cancelled/)
  assert.deepEqual(calls(),['first'])
})

test('a crash during title repair never issues a third call or dispatches music',{skip:!process.env.CI},async t=>{
  const {start,request,status,calls}=await fixture(t)
  await start()
  const item={enhance:true,seconds:3,prompt:'test fixture',queue:true,requestId:randomUUID()}
  assert.equal((await request('/song',item)).status,202)
  for(let i=0;i<500 && calls().length<2;i++) await delay(20)
  assert.deepEqual(calls(),['music_brief','song_titles'])
  await start()
  assert.equal((await status(item)).status,409)
  assert.equal((await request('/song',item)).status,409)
  assert.deepEqual(calls(),['music_brief','song_titles'])
})

test('stale prepared records with missing enhancement or placeholder titles cannot dispatch after upgrade',{skip:!process.env.CI},async t=>{
  const {root,start,kill,request,status,calls}=await fixture(t)
  await start('stall')
  const first=job('first')
  await request('/song',first)
  for(let i=0;i<100 && !calls().length;i++) await delay(25)
  const pending=[job('old'),job('untitled')]
  for (const item of pending) assert.equal((await request('/song',item)).status,202)
  await kill()
  const file=join(root,'.requests.json')
  const data=JSON.parse(readFileSync(file))
  for (const [i,item] of pending.entries()) {
    const row=data.rows.find(row=>row.id===item.requestId)
    row.stage='prepared'
    row.input.enhance=true
    delete row.input.requestedTitle
    const title=i?'Recording 42':'Streetlights'
    row.prepared={title,recipe:{},plan:i?{title,brief:'Synthetic fixture with a numbered name.',seconds:3}:null}
  }
  writeFileSync(file,JSON.stringify(data))
  await start()
  for (const item of pending) assert.equal((await status(item)).status,422)
  assert.deepEqual(calls(),['first'])
})
