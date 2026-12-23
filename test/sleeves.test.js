import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import jpeg from 'jpeg-js'
import {library,sharedPage} from '../library.js'
import {sleeve} from '../public/sleeve.js'
import {playbackLog} from '../public/ui.js'

test('missing, failed and orphaned art survive restart without writing on read',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'sleeve-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const store=library(dir), id=randomUUID()
  store.reserve(id,10000)
  await store.record({id,title:'Fixture',cover:false},Buffer.from('audio'))
  assert.equal(store.get(id).coverState,'absent')
  const attempt=store.illustrate(id,async()=>{throw Error('private')})
  assert.equal(store.get(id).coverState,'pending')
  await assert.rejects(attempt)
  const song=library(dir).get(id)
  assert.equal(song.coverState,'failed')
  assert.ok(sharedPage(song).toString().includes(sleeve(id)))
  assert.notEqual(sleeve(id),sleeve(randomUUID()))
  const saved=()=>readFileSync(join(dir,id,'song.json'),'utf8')
  const original=saved()
  assert.doesNotMatch(original,/private|coverState|coverPending/)
  const path=join(dir,id,'cover.jpg')
  writeFileSync(path,Buffer.from([255,216,1,255,217]))
  assert.equal(store.get(id).cover,false)
  writeFileSync(path,jpeg.encode({width:1,height:1,data:Buffer.alloc(4)}).data)
  assert.equal(library(dir).get(id).coverState,'ready')
  assert.equal(saved(),original)
  store.update(id,{photoCover:true,cover:false})
  assert.equal(store.get(id).cover,false)
  assert.ok(sharedPage(store.get(id)).toString().includes('/icon-512.png'))
})

test('playback log is opt-in, bounded and ignores late results after lock',async()=>{
  const nodes={}
  globalThis.window=new EventTarget()
  globalThis.document=Object.assign(new EventTarget(),{getElementById:id=>nodes[id]??=new EventTarget()})
  const audio=Object.assign(new EventTarget(),{volume:.8,muted:true,currentTime:9,readyState:4,play:async()=>{}})
  const log=playbackLog(audio,()=>'pending')
  await log.start('tap')
  assert.equal(nodes.traceOutput.textContent,undefined)
  nodes.traceToggle.onclick()
  log.begin()
  log.timing('refine;dur=4512, buffer;dur=45, music;dur=private, private;dur=3')
  assert.match(nodes.traceOutput.textContent,/refine=4512ms/)
  assert.doesNotMatch(nodes.traceOutput.textContent,/private/)
  log.note('system-play')
  await log.start('system')
  assert.match(nodes.traceOutput.textContent,/system-accepted .*vol=0.80 muted next=pending/)
  for (let i=0;i<85;i++) audio.dispatchEvent(new Event('pause'))
  assert.equal(nodes.traceOutput.textContent.split('\n').length,80)
  const pending=log.start('tap')
  log.reset()
  await pending
  assert.equal(nodes.traceOutput.textContent,'')
})
