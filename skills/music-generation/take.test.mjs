import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {take} from './take.mjs'

test('lost response, repeated generate and review failure cannot duplicate a take',async t=>{
  const dir=mkdtempSync(tmpdir()+'/take-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=dir+'/one.json'
  let submits=0,id,reads=0
  const api={
    check:async()=>({configured:true,explicitTitle:true,refinement:true}),
    generate:async job=>{id=job.requestId; submits++; throw Error('lost')},
    status:async key=>{assert.equal(key,id); return reads++?{state:'saved',seconds:90,private:reads===3}:{state:'pending'}}
  }
  await assert.rejects(take(api,file,{requestId:crypto.randomUUID()}),/Use status/)
  await assert.rejects(take(api,file,{}),/song title/)
  assert.equal(submits,0)
  await assert.rejects(take(api,file,{title:'First Light'}),/lost/)
  await assert.rejects(take(api,file,{title:'First Light'}),{code:'EEXIST'})
  const fail=async()=>{throw Error('review failed')}
  await assert.rejects(take(api,file,undefined,fail,async()=>{}),/review failed/)
  assert.equal((await take(api,file,undefined,fail)).private,true)
  assert.equal((await take(api,file,undefined,async key=>key)).review,id)
  assert.equal(submits,1)
})

test('named direct take works without refinement and refuses an old station',async t=>{
  const dir=mkdtempSync(tmpdir()+'/take-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  let directBrief=false
  const api={check:async()=>({configured:true,explicitTitle:true,refinement:false,directBrief}),
    generate:async job=>({state:'saved',private:true,enhance:job.enhance})}
  const file=dir+'/direct.json'
  await assert.rejects(take(api,file,{title:'Blue Line',enhance:false}),/unavailable/)
  directBrief=true
  await assert.rejects(take(api,file,{title:'First Light'}),/unavailable/)
  assert.equal((await take(api,file,{title:'Blue Line',enhance:false})).enhance,false)
})
