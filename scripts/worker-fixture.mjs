import {isReview,reviewAnswer} from './plan-fixture.mjs'
import {structuredFixture} from './plan-fixture.mjs'
// Child process intentionally killed by the restart tests. No real transport.
import {station} from '../server.js'
import {appendFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {mp3} from './recording.mjs'

const [root,mode,id]=process.argv.slice(2)
const server=station({RADIO_PASSWORD:'queue-test-fixture',ELEVENLABS_API_KEY:'fake',OPENAI_API_KEY:'fixture',RADIO_DATA_DIR:root},async(url,options)=>{
    if (isReview(url,options)) return reviewAnswer()
  if (url.endsWith('/responses')) {
    const format=JSON.parse(options.body).text.format.name
    appendFileSync(join(root,'calls'),format+'\n')
    if (format==='song_titles') return new Promise(()=>{})
    const result={brief:'A crisp orchestral swell with clean clipped accents.',lyrics:'',lyricMode:'none',
      title:'Recording 1',alternateTitle:'Untitled',hasNamedReferences:false,references:[]}
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(structuredFixture(result))}]}]})
  }
  if (!url.includes('/music/')) return new Response(null,{status:403})
  const name=JSON.parse(options.body).prompt
  appendFileSync(join(root,'calls'),name+'\n')
  if (mode==='stall' && name==='first') {
    return new Response(new ReadableStream({start(c){c.enqueue(mp3(3).subarray(0,52000))}}),{headers:{'content-type':'audio/mpeg'}})
  }
  if (mode==='save') mkdirSync(join(root,id,'new.json'))
  if (name==='fail') return new Response(null,{status:403})
  return new Response(mp3(3),{headers:{'content-type':'audio/mpeg'}})
})
server.listen(0,'127.0.0.1',()=>process.send(server.address().port))
