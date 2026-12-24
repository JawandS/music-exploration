// Child process intentionally killed by the restart tests. No real transport.
import {station} from '../server.js'
import {appendFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {mp3} from './recording.mjs'

const [root,mode,id]=process.argv.slice(2)
const server=station({RADIO_PASSWORD:'queue-test-fixture',ELEVENLABS_API_KEY:'fake',RADIO_DATA_DIR:root},async(url,options)=>{
  if (!url.includes('/music/')) return new Response(null,{status:403})
  const name=JSON.parse(options.body).composition_plan.chunks[0].positive_styles[0]
  appendFileSync(join(root,'calls'),name+'\n')
  if (mode==='stall' && name==='first') {
    return new Response(new ReadableStream({start(c){c.enqueue(mp3(3).subarray(0,52000))}}),{headers:{'content-type':'audio/mpeg'}})
  }
  if (mode==='save') mkdirSync(join(root,id,'new.json'))
  if (name==='fail') return new Response(null,{status:403})
  return new Response(mp3(3),{headers:{'content-type':'audio/mpeg'}})
})
server.listen(0,'127.0.0.1',()=>process.send(server.address().port))
