import {fixtureText} from '../scripts/plan-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {preferences,hints,decay,palette} from '../taste.js'
import {listened,period,evidence,answerFit,voiceType,answersFor,questionDue,matchTraits} from '../public/taste.js'
import {createMix} from '../public/mix.js'
import {indexSong} from '../public/catalog.js'
import {creative,variation} from '../creative.js'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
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

test('feedback cadence offers the next song immediately and avoids the last song in the same period',async t=>{
  const {questionDue,questionTrait}=await import('../public/taste.js')
  const dir=mkdtempSync(join(tmpdir(),'cadence-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const [a,b,c,d]=Array.from({length:4},()=>randomUUID())
  const update=(action,id,extra={})=>preferences(dir).update({action,id,epoch:0,event:randomUUID(),...extra},{id})
  assert(questionDue(undefined,a))
  update('question',a,{trait:'bass',slot:'morning'})
  update('answer',a,{trait:'bass',value:'heavy'})
  let state=preferences(dir).read()
  assert(!questionDue(state.cadence,a,false,'morning'))
  assert(questionDue(state.cadence,a,false,'evening'))
  for(const id of [b,c,d]) assert(questionDue(state.cadence,id))
  assert.equal(questionTrait({},state),'feel')
  state=update('question',d,{trait:'feel'})
  assert.equal(questionTrait({prompt:'Instrumental'},state),'pace')
  assert.equal(state.answers.bass,'heavy')
  assert.equal(state.cadence.between.length,0)
  assert.equal(update('reset',d).cadence,undefined)
})

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'taste-period-'))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  const id=randomUUID()
  const update=(action,extra={})=>preferences(dir).update({action,id,epoch:0,event:randomUUID(),...extra},{id})
  const answer=(slot,value,extra={})=>update('answer',{slot,trait:'bass',value,...extra})
  return {id,dir,answer,update}
}

test('queued songs bypass spacing, repeated dismissals rest two tracks, pause and reset win',t=>{
  const {id,dir,update}=fixture(t)
  for (let i=0;i<2;i++) {
    const slot=i?'evening':'morning'
    const state=update('question',{queued:true,trait:'bass',slot})
    assert(!questionDue(state.cadence,id,true,slot))
    assert(questionDue(state.cadence,randomUUID(),false,slot))
    update('dismiss')
    update('dismiss')
  }
  assert.equal(preferences(dir).read().cadence.cooldown,2)
  assert(!questionDue(update('between').cadence,id,true))
  assert(questionDue(update('between').cadence,randomUUID(),true))
  update('questions',{value:false})
  assert.equal(update('question',{queued:true,trait:'bass',epoch:1}),null)
  update('reset')
  assert.equal(preferences(dir).read().cadence,undefined)
})

test('opposite local answers, changed preferences, migration, original-slot undo and bounded retention',t=>{
  const {dir,answer,update}=fixture(t)
  const legacy=preferences(dir).read()
  legacy.answers={voice:'rap',bass:'balanced'}
  writeFileSync(join(dir,'taste.json'),JSON.stringify(legacy))
  const first=answer('morning','light')
  assert.equal(answersFor(first,'night').bass,'balanced')
  for (let i=0;i<12;i++) answer('evening','heavy')
  const before=preferences(dir).read()
  assert.deepEqual(answersFor(before,'evening'),{voice:'rap',bass:'heavy'})
  assert.equal(answersFor(before,'morning').bass,'light')
  answer('evening','light')
  const event=randomUUID()
  const now=answer('evening','light',{event})
  assert.equal(answersFor(now,'evening').bass,'light')
  assert.deepEqual(answer('evening','light',{event}),now)
  assert.equal(answer('morning',null,{undo:event}),null)
  const undone=answer('evening',null,{undo:event})
  assert.equal(answersFor(undone,'evening').bass,'light')
  assert.equal(answersFor(undone,'morning').bass,'light')
  assert.equal(answersFor(undone,'night').bass,'balanced')
  assert.equal(answer('unknown','heavy'),null)
  assert.equal(answer('morning','false'),null)
  assert(Object.values(undone.feedback.bass).every(bucket=>Object.values(bucket).every(weight=>weight<2.23)))
  assert(JSON.stringify(undone).length<2100)
  update('paused',{value:true})
  assert.deepEqual(answer('morning','heavy',{epoch:1}).feedback,undone.feedback)
  assert.deepEqual(answersFor(update('reset'),'evening'),{})
})

test('local answers change saved picks, guided starts and private suggestion and draft instructions',async t=>{
  const {answer}=fixture(t)
  const slot=period()
  const opposite=slot==='night'?'morning':'night'
  answer(slot,'light')
  const state=answer(opposite,'heavy')
  const songs=['heavy','light'].map(bass=>({id:bass,prompt:'Jazz',choices:{bass}}))
  const catalog=new Map(songs.map(song=>[song.id,{song,index:indexSong(song)}]))
  assert.equal(createMix(()=>0).picks(catalog,[],null,state)[0].id,'light')
  assert.equal(palette(songs,state,'Jazz',0,slot)[0].bass,'light')
  assert.equal(palette(songs,state,'Jazz',0,opposite)[0].bass,'heavy')
  const calls=[]
  const ai=creative('mock',async(_,options)=>{
    calls.push(JSON.parse(options.body))
    const text=calls.length===1 ? ideaText('Muted bells over a slow groove') : JSON.stringify({
      brief:'Subtle low end, muted bells and a sparse groove with no vocals.',title:'Harbor',seconds:120,
      hasNamedReferences:false,references:[],lyricMode:'none',lyrics:''})
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:fixtureText(text)}]}]})
  })
  await ai.suggest([],hints([],state,opposite))
  await ai.refine('Muted bells',120,[],undefined,undefined,hints([],state,slot))
  assert.match(calls[0].instructions,/Prefer heavy bass/)
  assert.match(calls[1].instructions,/Prefer light bass/)
  assert.doesNotMatch(variation(hints([],state,slot),{bass:'heavy'}),/Prefer light bass/)
  assert.doesNotMatch(JSON.stringify(calls),/feedback|morning|afternoon|evening|undo|metrics/)
})

test('Sound match uses soft pair evidence, dedupes, honors undo during pause and forgets on reset',t=>{
  const {dir,id,update}=fixture(t)
  const db=preferences(dir)
  const signal={id,index:0,winner:0,loser:1,slot:'night'}
  db.match(signal)
  assert.equal(Object.keys(db.match(signal).matches).length,1)
  const state=db.match({...signal,index:1,winner:3,loser:2})
  assert.deepEqual(matchTraits(state,'night'),['pronounced pitch correction','clipped synth riff'])
  assert.match(variation(hints([],state,'night')),/pronounced pitch correction/)
  assert.doesNotMatch(variation(hints([],state,'night'),{voice:'instrumental'}),/pitch correction/)
  const starter=palette([],state,'Jazz',0,'night')[0]
  assert.equal(starter.texture,'pronounced pitch correction')
  assert.equal(starter.instruments,'clipped synth riff')
  update('paused',{value:true})
  const paused=preferences(dir)
  paused.match({...signal,index:2})
  assert.deepEqual(matchTraits(paused.match({...signal,undo:true})) ,['clipped synth riff'])
  assert.deepEqual(matchTraits(update('reset')),[])
})

test('scoped statements guide the same library and briefs without global spill or raw evidence',t=>{
  const {dir,update}=fixture(t)
  const entries=[
    {trait:'feel',value:'light',slot:'morning',tentative:true},
    {trait:'feel',value:'heavy',slot:'evening'},
    {trait:'pace',value:'fast'},
    {trait:'lyrics',value:'full'},
    {trait:'lyrics',value:'sparse',genre:'Phonk'},
    {trait:'processing',value:'processed'},
    {trait:'delivery',value:'smooth'}
  ]
  const state=update('apply',{revision:0,entries})
  const songs=['Bright','Dark'].map(mood=>({id:mood,prompt:mood+' Phonk',choices:{pace:'fast'}}))
  const catalog=new Map(songs.map(song=>[song.id,{song,index:indexSong(song)}]))
  for(const [slot,first,feel] of [['morning','Bright','light'],['evening','Dark','heavy']]){
    const guidance=hints(songs,state,slot,'Phonk')
    assert.equal(guidance.lyrics,'sparse')
    assert.equal(guidance.feel,feel)
    assert.equal(guidance.pace,'fast')
    const text=variation(guidance,{pace:'slow'})
    assert.doesNotMatch(text,/pace fast|tentative|chat|morning|evening/)
    assert.match(text,/processing processed/)
    assert.match(text,/delivery smooth/)
    assert.equal(createMix(()=>0).picks(catalog,[],null,state,1,slot)[0].id,first)
  }
  assert.equal(hints(songs,state,'night','Jazz').lyrics,'full')
  const temp=update('correct',{revision:1,entries:[{trait:'feel',value:'heavy',temporary:true}]})
  assert.equal(answersFor(temp,'morning').feel,'heavy')
  const later=structuredClone(temp)
  later.profile.entries.at(-1).expires=1
  assert.equal(answersFor(later,'morning').feel,'light')
  const forgotten=update('correct',{revision:2,entries:[{...entries[0],forget:true}]})
  assert.equal(answersFor(forgotten,'morning').feel,'heavy')
  assert.equal(answersFor(forgotten,'evening').feel,'heavy')
  update('paused',{value:true})
  assert.equal(update('apply',{revision:4,entries}),false)
  update('reset')
  const reset=preferences(dir).read()
  assert.deepEqual(reset.profile.entries,[])
  assert.equal(hints([],reset,'night').structured,true)
})

import {preferencesClient} from '../scripts/preferences-client.mjs'
test('owner client previews without writing and verifies an idempotent apply with readback',async t=>{
  const {dir}=fixture(t)
  const db=preferences(dir)
  const calls=[]
  const fake=async(url,options)=>{
    const path=new URL(url).pathname
    calls.push(path)
    if (path==='/unlock') return Response.json({session:'mock'},{headers:{'set-cookie':'owner=test; Secure'}})
    assert.equal(options.headers.cookie,'owner=test')
    assert.equal(options.headers['x-radio-session'],'mock')
    if(path==='/lock') return Response.json({})
    assert.equal(path,'/taste')
    const result=options.body?db.update(JSON.parse(options.body)):db.read()
    return result?Response.json(result):new Response(null,{status:409})
  }
  const input={event:randomUUID(),entries:[{trait:'feel',value:'balanced'}]}
  const run=(action,rev)=>preferencesClient(action,input,rev,'fake',fake)
  const preview=await run('preview')
  assert.equal(preview.revision,0)
  assert.equal(db.read().profile,undefined)
  const applied=await run('apply',0)
  assert.equal(applied.revision,1)
  assert.deepEqual(await run('apply',0),applied)
  assert.deepEqual(await run('read'),applied)
  input.event=randomUUID()
  await assert.rejects(run('apply',0))
  assert.equal(calls.at(-1),'/lock')
  input.entries[0].note='not allowed'
  await assert.rejects(run('preview'))
  assert.equal(calls.filter(path=>path==='/unlock').length,5)
})

test('old defaults remain after a first answer and Undo, while a later correction rejects stale answers',t=>{
  const {dir,update}=fixture(t)
  const old=preferences(dir).read()
  old.answers={bass:'heavy'}
  writeFileSync(join(dir,'taste.json'),JSON.stringify(old))
  const event=randomUUID()
  const answered=update('answer',{event,trait:'feel',value:'light',slot:'morning'})
  const undone=update('answer',{undo:event,trait:'feel',slot:'morning'})
  const catalog=new Map(['light','heavy'].map(bass=>{
    const song={id:bass,prompt:'Jazz',choices:{bass}}
    return [bass,{song,index:indexSong(song)}]
  }))
  for (const state of [answered,undone]) {
    assert.equal(createMix(()=>0).picks(catalog,[],null,state)[0].id,'heavy')
    assert.equal(hints([],state,'night').structured,false)
  }
  const revised=update('correct',{revision:undone.revision,entries:[{trait:'feel',slot:'morning',value:'light'}]})
  assert.equal(update('answer',{revision:undone.revision,trait:'feel',slot:'morning',value:'heavy'}),false)
  assert.equal(answersFor(preferences(dir).read(),'morning').feel,'light')
  assert.equal(answersFor(update('answer',{revision:revised.revision,trait:'feel',slot:'morning',value:'heavy'}),'morning').feel,'heavy')
})

test('correcting voice texture leaves the instrumental comparison and arrangement preference intact',t=>{
  const {dir,id}=fixture(t)
  const db=preferences(dir)
  db.match({id,index:0,winner:1,loser:0})
  db.match({id,index:1,winner:3,loser:2})
  const state=db.update({action:'correct',revision:2,event:randomUUID(),
    entries:[{trait:'processing',value:'natural'},{trait:'variety',value:'evolving'}]})
  assert.deepEqual(matchTraits(state,'night'),['clipped synth riff'])
  const catalog=new Map(['steady','evolving'].map(prompt=>{
    const song={id:prompt,prompt}
    return [prompt,{song,index:indexSong(song)}]
  }))
  assert.equal(createMix(()=>0).picks(catalog,[],null,state)[0].id,'evolving')
})

import {preferenceQuestion} from '../public/learning.js'
import {intensityCue,intensityTarget} from '../public/profile.js'

test('six listening questions retain explicit values and local confirmation across periods',()=>{
  const mapping={
    feel:['lighter','same','heavier'],bass:['light','balanced','heavy'],pace:['slow','medium','fast'],
    groove:['bouncy','driving','loose'],voice:['sung','rap','chopped'],variety:['steady','evolving','surprise']
  }
  for(const slot of ['morning','afternoon','evening','night']) for(const [trait,values] of Object.entries(mapping)) {
    const {options,text,saved}=preferenceQuestion(trait,slot)
    assert.deepEqual(options.map(([,value])=>value),values)
    assert.equal(new Set(options.map(([label])=>label)).size,3)
    assert.equal(saved,'Saved for '+slot+'s')
    if (trait==='feel') assert.equal(text,'How’s the intensity?')
    else if (trait==='variety') {
      assert.equal(text,'How much change do you like?')
      assert.deepEqual(options.map(([label])=>label),['Steady','Some shifts','Surprises'])
    }
    else assert(text.includes(slot))
  }
})

test('relative answers bind the displayed song, baseline and slot without overwriting absolute settings',t=>{
  const {dir,id}=fixture(t)
  const db=preferences(dir)
  const send=(song,fields)=>db.update({id:song.id,epoch:0,event:randomUUID(),trait:'feel',slot:'morning',...fields},song)
  const song={id,prompt:'An airy sound with heavy bass and a fast beat'}
  const q=send(song,{action:'question'})
  const body={action:'answer',relative:q.cadence.event,value:'heavier',event:randomUUID()}
  assert.equal(send({...song,id:randomUUID()},body),null)
  assert.equal(send(song,{...body,slot:'night'}),null)
  const state=send({...song,prompt:'Aggressive'},body)
  assert.equal(state.relative.morning.baseline,'light')
  assert.equal(intensityTarget(state.relative.morning),'balanced')
  assert.deepEqual(state.answers,{})
  assert.deepEqual(send(song,body),state)
  assert.match(variation(hints([],state,'morning')),/balanced intensity/)
  assert.doesNotMatch(variation(hints([],state,'evening')),/balanced intensity/)
  const catalog=new Map(['intense','moderate intensity','gentle'].map(prompt=>{
    const item={id:prompt,prompt}
    return [prompt,{song:item,index:indexSong(item)}]
  }))
  assert.equal(createMix(()=>0).picks(catalog,[],null,state,1,'morning')[0].id,'moderate intensity')
  const undone=send(song,{action:'answer',relative:q.cadence.event,undo:body.event})
  assert.equal(undone.relative.morning,undefined)
  assert.equal(intensityCue({prompt:'Heavy bass and fast drums'}),undefined)
  assert.equal(intensityCue({prompt:'Gentle yet intense'}),undefined)
  for(const [prompt,direction,target] of [['Gentle','same','light'],['moderate intensity','heavier','heavy'],
    ['intense','heavier',undefined],['no clue','lighter',undefined],['intense','lighter','balanced']]){
    const track={id:randomUUID(),prompt}
    const relative=send(track,{action:'question'}).cadence.event
    const answer=send(track,{action:'answer',relative,value:direction})
    assert.equal(intensityTarget(answer.relative.morning),target)
    assert.equal(send(song,{...body,event:randomUUID()}),null)
  }
  const track={id:randomUUID(),prompt:'Gentle'}
  const prior=send(track,{action:'answer',value:'heavy'})
  const relative=send(track,{action:'question'}).cadence.event
  const after=send(track,{action:'answer',value:'lighter',relative})
  assert.deepEqual(after.answers,prior.answers)
  assert.deepEqual(after.profile,prior.profile)
})

test('bass and lyrics cannot set intensity and Forget invalidates an outstanding exposure',t=>{
  for(const prompt of ['not aggressive','avoid mellow','exclude aggressive','intense bass','gentle bass and fast drums','jazz\nLyrics: gentle','gentle attack','bass: intense']) {
    assert.equal(intensityCue({prompt}),undefined)
  }
  const {dir,id}=fixture(t)
  const db=preferences(dir)
  const ask={action:'question',id,trait:'feel',slot:'morning',event:randomUUID(),epoch:0}
  const song={id,prompt:'Gentle'}
  db.update(ask,song)
  db.update({action:'correct',revision:1,event:randomUUID(),entries:[{trait:'feel',slot:'morning',value:'light',forget:true}]})
  assert.equal(db.update({...ask,action:'answer',relative:ask.event,event:randomUUID(),value:'heavier'},song),false)
  assert.equal(db.read().relative,undefined)
})
