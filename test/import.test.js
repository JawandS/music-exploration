import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync,readdirSync,writeFileSync,mkdirSync,rmSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import jpeg from 'jpeg-js'
import {station} from '../server.js'
import {createRecipe} from '../recipe.js'
import {mp3} from '../scripts/recording.mjs'
import {localBundle,transfer} from '../scripts/import-song.mjs'
import {unpack,pack} from '../import-song.js'

function fixture(photo=false) {
  const id=randomUUID(),title='Paper Quay',seconds=6,prompt='Private fixture',brief='Private summary'
  const lyrics=[{word:'Hello',start_ms:120,end_ms:300}]
  const recipe=createRecipe({seconds,mode:seconds,instrumental:false,chunks:[
    {positive_styles:['Piano'],negative_styles:[],duration_ms:6000,context_adherence:'high',text:'Hello'}]})
  const song={id,title,seconds,prompt,refinedPrompt:brief,reusable:true,createdAt:new Date().toISOString(),
    public:true,lyrics,cost:null,costPending:true,rating:null,cover:true,photoCover:photo}
  const generation={title,prompt,seconds,brief,photo,path:'enhanced',attempts:[],
    music:{query:{output_format:recipe.format},body:recipe.payload}}
  const image=jpeg.encode({width:16,height:16,data:Buffer.alloc(16*16*4,230)}).data
  const files={'song.json':json(song),'generation.json':json(generation),'recipe.json':json(recipe),
    'audio.mp3':mp3(seconds),'provider-id':Buffer.from('private-id'),[photo?'photo.jpg':'cover.jpg']:image}
  const bytes=pack(files)
  return {song,files,bytes,...unpack(bytes)}
}
const json=o=>Buffer.from(JSON.stringify(o))
function temp(t){
  const dir=mkdtempSync(join(tmpdir(),'jinx-import-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
test('local checks reject unexpected files, symlinks, malformed media, provenance and checksums',t=>{
  const dir=temp(t)
  const {song,files,bytes}=fixture()
  const path=join(dir,song.id)
  mkdirSync(path)
  for(const [file,data] of Object.entries(files)) writeFileSync(join(path,file),data)
  assert.equal(localBundle(path).song.id,song.id)
  writeFileSync(join(path,'.env'),'sentinel')
  assert.throws(()=>localBundle(path))
  rmSync(join(path,'.env'))
  rmSync(join(path,'song.json'))
  symlinkSync('../other',join(path,'song.json'))
  assert.throws(()=>localBundle(path))
  const audit=JSON.parse(files['generation.json'])
  const tag=Buffer.concat([Buffer.from('49443304000000000004','hex'),Buffer.from('name'),files['audio.mp3']])
  const image=files['cover.jpg']
  const withComment=Buffer.concat([image.subarray(0,2),Buffer.from('fffe0006','hex'),Buffer.from('name'),image.subarray(2)])
  for (const invalid of [
    {...files,'audio.mp3':tag},
    {...files,'cover.jpg':withComment},
    {...files,'song.json':json({...song,submittedPrompt:{}})},
    {...files,'generation.json':json({...audit,hints:{terms:[{}]}})},
    {...files,'generation.json':json({...audit,decision:{effective:song.prompt,sources:{voice:'invalid'}}})},
    {...files,'../unsafe':Buffer.from('x')},
    {...files,'song.json':json({...song,id:'../unsafe'})},
    {...files,'song.json':json({...song,title:'<injected>'})},
    {...files,'song.json':json({...song,photoCover:true})},
    {...files,'song.json':json({...song,lyrics:[{word:'secret@invalid',start_ms:0,end_ms:50}]})},
    {...files,'generation.json':json({...audit,prompt:'unrelated'})},
    {...files,'generation.json':json({...audit,headers:{authorization:'secret'}})},
    {...files,'recipe.json':json({...JSON.parse(files['recipe.json']),seconds:7})},
    {...files,'audio.mp3':mp3(5)},
    {...files,'cover.jpg':Buffer.from('invalid')},
    {...files,'provider-id':Buffer.alloc(129)}
  ]) assert.throws(()=>unpack(pack(invalid)))
  const corrupt=Buffer.from(bytes)
  corrupt[corrupt.length-1]^=1
  for(const invalid of [corrupt,bytes.subarray(0,-1),Buffer.concat([bytes,Buffer.from('x')])]) assert.throws(()=>unpack(invalid))
})

const http=(name,fn)=>test(name,{skip:!process.env.CI},async t=>{
  const root=temp(t),password=randomUUID()
  let server,origin,providerCalls=0
  const restart=async()=>{
    if (server) await new Promise(r=>server.close(r))
    server=station({RADIO_PASSWORD:password,RADIO_DATA_DIR:root,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
      async()=>{providerCalls++;throw Error('Unexpected call')})
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    origin='http://127.0.0.1:'+server.address().port
  }
  await restart()
  t.after(()=>server.close())
  const transport=(url,opts)=>{
    assert.equal(new URL(url).origin,'https://radio.jawand.dev')
    assert.equal(opts.redirect,'error')
    return fetch(origin+new URL(url).pathname,{...opts,headers:{...opts.headers,origin}})
  }
  const get=(path,headers)=>fetch(origin+path,{headers})
  const upload=(bundle,visible=false,send=transport)=>transfer(bundle,password,visible,send)
  await fn({root,restart,get,upload,transport})
  assert.equal(providerCalls,0)
})

http('private default, authenticated-only provenance, no partial publication and no paid calls',async({get,upload,transport,root})=>{
  const bundle=fixture(),{song:{id},files}=bundle
  const url='/songs/'+id
  const result=await upload(bundle,false,async (url,opts)=>{
    if(url.endsWith('/import')){
      const submit=headers=>transport(url,{...opts,headers})
      assert.equal((await submit({})).status,401)
      assert.equal((await submit({...opts.headers,'x-radio-session':'wrong'})).status,401)
      assert.equal((await transport(url,{...opts,body:bundle.bytes.subarray(0,-1)})).status,400)
      assert(!readdirSync(root).includes(id))
    }
    if(url.endsWith('/lock')){
      const settings=await get('/songs/'+id+'/generation',opts.headers)
      assert.deepEqual(await settings.json(),JSON.parse(files['generation.json']))
    }
    return transport(url,opts)
  })
  assert.deepEqual(result,{status:201,id,public:false})
  for(const path of [url+'/audio',url+'/generation',url+'/cover','/s/'+id,'/s/'+id+'/lyrics'])
    assert.equal((await get(path)).status,404)
  assert.equal((await upload(bundle,true)).public,false)
  for(const name of ['audio.mp3','provider-id','cover.jpg','recipe.json','generation.json'])
    assert.deepEqual(readFileSync(join(root,id,name)),files[name])
})

http('lost response survives restart and never overwrites ID, title or an orphan',async({upload,transport,get,restart,root})=>{
  const b=fixture(),{id}=b.song
  await assert.rejects(upload(b,true,async (url,opts)=>{
    const res=await transport(url,opts)
    if(url.endsWith('/import')) throw Error('lost')
    return res
  }))
  await restart()
  assert.deepEqual(await upload(b),{status:200,public:true,id})
  assert.equal((await upload(fixture())).status,409)
  const changed={...b,bytes:pack({...b.files,'provider-id':Buffer.from('changed')})}
  assert.equal((await upload(changed)).status,409)
  const other=fixture()
  mkdirSync(join(root,other.song.id))
  assert.equal((await upload(other)).status,409)
  const url='/songs/'+id
  const shared=await get('/s/'+id)
  assert.equal(shared.status,200)
  assert.doesNotMatch(await shared.text(),/Private|private-id/)
  assert.deepEqual(await (await get('/s/'+id+'/lyrics')).json(),b.song.lyrics)
  assert.equal((await get(url+'/generation')).status,404)
  const partial=await get(url+'/audio',{Range:'bytes=0-1023'})
  assert.equal(partial.status,206)
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()),b.files['audio.mp3'].subarray(0,1024))
  assert.deepEqual(Buffer.from(await (await get(url+'/cover')).arrayBuffer()),b.files['cover.jpg'])
})

http('photo remains owner-only even when sharing is requested',async({upload,get})=>{
  const b=fixture(true)
  assert.equal((await upload(b,true)).status,201)
  assert.equal((await get('/songs/'+b.song.id+'/audio')).status,200)
  assert.equal((await get('/songs/'+b.song.id+'/cover')).status,404)
})

test('direct records carry the exact original request and no invented enhancement',()=>{
  const {files,song}=fixture()
  delete files['recipe.json']
  const direct={...song,reusable:false,enhance:false,refinedPrompt:null}
  const generation={...JSON.parse(files['generation.json']),path:'direct',brief:null}
  generation.music.body={model_id:'music_v2_5',with_timestamps:true,prompt:song.prompt,music_length_ms:6000}
  const bundle=v=>pack({...files,'song.json':json({...direct,refinedPrompt:v}),'generation.json':json({...generation,brief:v})})
  assert.equal(unpack(bundle(null)).song.refinedPrompt,null)
  assert.throws(()=>unpack(bundle('Invented enhancement')))
  generation.music.body.prompt='Other request'
  assert.throws(()=>unpack(bundle(null)))
})
