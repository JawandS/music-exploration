import test from 'node:test'
import assert from 'node:assert/strict'
import {preferences,hints,decay,palette} from '../taste.js'
import {listened,period,evidence,answerFit,voiceType} from '../public/taste.js'
import {createMix} from '../public/mix.js'
import {indexSong} from '../public/catalog.js'
import {creative} from '../creative.js'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

test('listened ranges, coarse clock boundaries, decay and sparse backoff',()=>{
  assert.equal(listened({length:2,start:i=>[0,110][i],end:i=>[3,115][i]}),8)
  assert.deepEqual([4,5,11,12,16,17,21,22].map(period),['night','morning','morning','afternoon','afternoon','evening','evening','night'])
  const record={week:1,score:1,morning:2,night:-3}
  assert.equal(evidence(record,'morning'),1)
  assert.equal(evidence(record,'night'),.5)
  decay(record,10)
  assert(evidence(record,'night')<.25)
  assert.equal(voiceType({prompt:'Instrumental with guitar'}),'instrumental')
})

test('bounded preference updates survive restarts and keep ratings independent',t=>{
  const dir=mkdtempSync(join(tmpdir(),'preferences-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const db=preferences(dir)
  const song={id:randomUUID(),prompt:'Jazz in the garden'}
  const apply=(action,attrs={})=>db.update({action,id:song.id,slot:'night',event:randomUUID(),epoch:0,...attrs},song)
  const event=randomUUID()
  apply('early',{event})
  assert.equal(apply('early',{event}).metrics.early,1)
  assert.equal(apply('answer',{trait:'voice',value:'chopped'}).answers.voice,'chopped')
  apply('answer',{trait:'voice',value:null})
  assert.deepEqual(hints([song],db.read()).avoid,[])
  apply('early')
  assert.deepEqual(hints([song],db.read()).avoid,['Jazz'])
  assert.deepEqual(hints([{...song,rating:'like'}],db.read()).terms,['Jazz'])
  for (let i=0;i<10;i++) apply('replay')
  assert.equal(db.read().songs[song.id].score,4)
  apply('answer',{trait:'bass',value:'light'})
  assert.equal(preferences(dir).read().answers.bass,'light')
  assert.equal(answerFit({choices:{bass:'heavy'}},db.read().answers),-2)
  apply('answer',{trait:'bass',value:null})
  assert.deepEqual(db.read().answers,{})
  apply('paused',{value:true})
  assert.equal(apply('early',{epoch:1}).metrics.early,2)
  apply('reset')
  assert.equal(apply('replay').paused,true)
  assert.deepEqual(preferences(dir).read().songs,{})
  assert.equal(JSON.stringify(db.read()).includes(song.prompt),false)
})

test('exploration is one in four, dislikes and manual entries remain excluded, removal shifts untouched picks',()=>{
  const songs=['Jazz','Jazz','Jazz','Ambient','Rock'].map((prompt,i)=>({id:String(i),prompt,rating:i===4?'dislike':i<3?'like':null}))
  const catalog=new Map(songs.map(song=>[song.id,{song,index:indexSong(song)}]))
  const mix=createMix(()=>0)
  const picks=(state,manual=[])=>mix.picks(catalog,manual,null,state,1)
  assert.equal(mix.picks(catalog,[],null,null)[0].id,'0')
  assert.deepEqual(Array.from({length:8},()=>picks()[0].id),['0','0','0','3','0','0','0','3'])
  assert.equal(picks({songs:{'1':{score:2}}})[0].id,'1')
  assert(mix.dismiss('0',catalog.get('0').index))
  assert(!mix.dismiss('0',catalog.get('0').index))
  assert.equal(picks()[0].id,'3')
  assert.deepEqual(picks({},[songs[3]]).map(s=>s.id),['1','2'])
  mix.accept('0')
  assert(picks().some(s=>s.id==='0'))
  assert.equal(createMix().picks(new Map(),[]).length,0)
})

test('private suggestions vary their musical focus without disclosing regional history or lyrics',async()=>{
  const calls=[]
  const ai=creative('mock',async(_,options)=>{
    calls.push(JSON.parse(options.body))
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:ideaText('Muted bells over a slow groove')}]}]})
  })
  for (let turn=1;turn<=4;turn++) await ai.suggest([{prompt:'British accent, synths. Lyrics: secret'}],{turn,bass:'light'})
  assert.equal(new Set(calls.map(c=>c.instructions)).size,4)
  assert.doesNotMatch(JSON.stringify(calls),/British|secret/)
  assert.match(calls[3].instructions,/Explore beyond/)
  assert.match(calls[3].instructions,/light bass/)
  const starts=palette([],{songs:{},answers:{bass:'light'}},'Jazz')
  assert.equal(starts[0].style,'Jazz')
  assert.equal(starts[0].bass,'light')
  assert.equal(new Set(starts.map(s=>s.groove)).size,3)
})

function ideaText(prompt) { return JSON.stringify({prompt,choices:{groove:'bouncy',bass:'heavy',pace:'slow',energy:'intense',voice:'instrumental'}}) }

test('feedback cadence survives restart and requires distinct listening before revisiting a trait',async t=>{
  const {questionDue,questionTrait}=await import('../public/taste.js')
  const dir=mkdtempSync(join(tmpdir(),'cadence-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const [a,b,c,d]=Array.from({length:4},()=>randomUUID())
  const update=(action,id,extra={})=>preferences(dir).update({action,id,epoch:0,event:randomUUID(),...extra},{id})
  assert(questionDue(undefined,a))
  update('question',a,{trait:'bass'})
  update('answer',a,{trait:'bass',value:'heavy'})
  update('between',a)
  update('between',b)
  let state=update('between',b)
  assert.equal(questionDue(state.cadence,c),false)
  state=update('between',c)
  for(const id of [b,c]) assert.equal(questionDue(state.cadence,id),false)
  assert(questionDue(state.cadence,a)) // A → B → C → A can ask again with just three tracks.
  assert(questionDue(state.cadence,d))
  assert.equal(questionTrait({},state),'bass')
  assert.equal(questionTrait({prompt:'Instrumental'},state),'bass')
  assert.equal(questionTrait({choices:{voice:'sung'}},state),'voice')
  state=update('question',d,{trait:'bass'})
  assert.equal(state.answers.bass,'heavy')
  assert.equal(state.cadence.between.length,0)
  assert.equal(update('reset',d).cadence,undefined)
})
