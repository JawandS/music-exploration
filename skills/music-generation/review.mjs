// No credentials, generation, sharing or preference writes.
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,statSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const host='https://radio.jawand.dev'
const limit=26_000_000
export async function recording(id) {
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) throw Error('Expected a public recording UUID')
  const url=host+'/s/'+id
  const get=(path,headers)=>fetch(path,{headers,redirect:'error',signal:AbortSignal.timeout(30000)})
  const page=await get(url)
  await page.body?.cancel()
  if(page.status!==200 || !page.headers.get('content-type')?.startsWith('text/html')) throw Error('Guest page unavailable')
  const audio=host+'/songs/'+id+'/audio'
  const probe=await get(audio,{Range:'bytes=0-4095'})
  const bytes=Number(/^bytes 0-4095\/(\d+)$/.exec(probe.headers.get('content-range'))?.[1])
  if(probe.status!==206 || !(bytes>=4096 && bytes<=limit) || (await probe.arrayBuffer()).byteLength!==4096)
    throw Error('Guest range check failed')
  const response=await get(audio)
  if(response.status!==200 || !response.headers.get('content-type')?.startsWith('audio/')) throw Error('Recording unavailable')
  const parts=[]
  let total=0
  for await(const part of response.body){
    total+=part.length
    if(total>bytes) throw Error('Unexpected audio length')
    parts.push(part)
  }
  if(total!==bytes) throw Error('Incomplete recording')
  return {url,data:Buffer.concat(parts)}
}

export function offsets(duration) {
  const length=Math.min(8,duration)
  return [...new Set([.08,.45,.86].map(f=>Math.floor(Math.min(f*duration,duration-length))))]
}

export async function review(source,expected) {
  if(!source || (expected!==undefined && !(Number(expected)>0))) throw Error('Use a public UUID or local MP3 and optional expected seconds')
  const local=source.endsWith('.mp3')
  const remote=local?null:await recording(source)
  const base=fileURLToPath(new URL('../../private/reviews/',import.meta.url))
  mkdirSync(base,{recursive:true,mode:0o700})
  const folder=mkdtempSync(base+'listen-')
  const path=local?resolve(source):folder+'/song.mp3'
  if(remote) writeFileSync(path,remote.data,{mode:0o600})
  if(statSync(path).size>limit) throw Error('Oversize recording')
  const options={timeout:45000,env:{PATH:process.env.PATH},stdio:['ignore','pipe','pipe']}
  const run=(cmd,args)=>execFileSync(cmd,['-v','error','-protocol_whitelist','file','-f','mp3',...args],options)
  const {streams:[info]}=JSON.parse(run('ffprobe',['-show_entries','stream=sample_rate,channels,duration,bit_rate','-of','json',path]))
  const duration=Number(info.duration)
  if(!(duration>0 && duration<602) || (expected!==undefined && Math.abs(expected-duration)>1)) throw Error('Unexpected duration')
  run('ffmpeg',['-xerror','-i',path,'-f','null','-'])
  const samples=offsets(duration)
  for(const start of samples) run('ffmpeg',['-ss',String(start),'-i',path,'-t','8','-ac','1','-ar','16000',folder+'/'+start+'.wav'])
  return {url:remote?.url,...info,folder,samples}
}
if(import.meta.main){
  try {console.log(JSON.stringify(await review(...process.argv.slice(2))))}
  catch(error){console.error(error.cmd?'Check FFmpeg installation and recording integrity':error.message);process.exitCode=1}
}
