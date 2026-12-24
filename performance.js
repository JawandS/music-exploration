// Only performance events may contribute words. Never inspect a plan or prompt.
// Project a fresh list at the guest boundary, including for restored metadata.
export function performanceWords(words,seconds) {
  if (!Array.isArray(words) || !words.length || words.length>5000 || !Number.isFinite(seconds)) return null
  const result=[]
  let last=0
  for(const item of words) {
    const {word,start_ms:start,end_ms:end}=item || {}
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start<last || end<=start || end>seconds*1000 ||
        typeof word!=='string' || word.length>80 || !/[\p{L}\p{N}]/u.test(word) ||
        /[\p{C}\p{Zl}\p{Zp}<>{}\[\]@/\\:]|\s|\w\.\w{2,}/u.test(word.trim())) return null
    result.push({word:word.trim(),start_ms:start,end_ms:end})
    last=end
  }
  return result
}

// The SDK declares Stream<string> with newline JSON framing. Parse the raw SSE
// body instead, so named events and UTF-8 split across packets survive.
async function* events(stream,limit) {
  const decoder=new TextDecoder()
  let size=0,buffer='',name='',data=[]
  for await (const part of stream) {
    size+=part.length
    if(size>limit) throw Error('Stream too large')
    const lines=(buffer+decoder.decode(part,{stream:true})).split('\n')
    buffer=lines.pop()
    for(let line of lines) {
      if(line.endsWith('\r')) line=line.slice(0,-1)
      if(!line) {
        if(data.length) yield {name,text:data.join('\n')}
        name=''
        data=[]
      } else if(line.startsWith('event:')) name=line.slice(6).trim()
      else if(line.startsWith('data:')) data.push(line.slice(5).trimStart())
    }
  }
  // A final SSE line need not be followed by a second newline. Optional
  // metadata cannot invalidate audio. Never discard an unfinished audio event.
  if(buffer.startsWith('data:')) data.push(buffer.slice(5).trim())
  else if(buffer.startsWith('event:')) name=buffer.slice(6).trim()
  else if(buffer.trim() && !buffer.startsWith(':')) throw Error('Incomplete event')
  if(data.length || name) {
    if(['song_metadata','waveform_visual'].includes(name)) return
    yield {name,text:data.join('\n'),final:true}
  }
}

export async function readPerformance(stream,limit,seconds,push) {
  let words=[]
  for await(const {name,text,final} of events(stream,limit*2+1000000)) {
    if(name==='error') throw Error('Music stream failed')
    if(text==='[DONE]' || name==='complete') break
    if(name && name!=='message' && name!=='audio_chunk') continue
    let event
    try { event=JSON.parse(text) }
    catch {
      if(final || name==='audio_chunk') throw Error('Invalid audio event')
      continue
    }
    const type=name==='audio_chunk' ? name : event?.type ?? event?.event
    if(type==='error') throw Error('Music stream failed')
    if(type!=='audio_chunk') continue
    const chunk=event?.data && typeof event.data==='object' ? event.data : event
    const encoded=typeof chunk==='string' ? chunk : chunk?.audio_base64 ?? chunk?.audio_chunk ?? chunk?.audio ?? chunk?.data
    if(typeof encoded!=='string' || !encoded.length || encoded.length%4===1 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) throw Error('Invalid audio')
    push(Buffer.from(encoded,'base64'))
    const slice=chunk.words_timestamps
    if(words && slice!=null) {
      if(!Array.isArray(slice) || words.length+slice.length>5000) words=null
      else words.push(...slice)
    }
  }
  return performanceWords(words,seconds)
}
