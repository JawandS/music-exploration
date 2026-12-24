import {lyricBlock} from './public/choices.js'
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
  // Retain chronological words, clipping small overlaps at the next
  // onset. A clock reset or sparse scraps cannot support reliable sync.
  const kept=[]
  let reset=false
  for (const item of words || []) {
    const word=performanceWords([item],seconds)?.[0]
    if (!word) continue
    const last=kept.at(-1)
    if (last && word.start_ms<last.start_ms) { reset=true; break }
    if (last && word.start_ms===last.start_ms) continue
    if (last && word.start_ms<last.end_ms) {
      if (last.end_ms-word.start_ms>120 || word.start_ms-last.start_ms<40) { reset=true; break }
      last.end_ms=word.start_ms
    }
    kept.push(word)
  }
  const usable=!reset && words && kept.length && kept.length>=words.length*.8
  if (!usable || kept.length!==words.length) console.info('Performance timing',{received:words?.length ?? -1,kept:usable ? kept.length : 0,reset})
  return usable ? kept : null
}

// Read only the dedicated generated block. Supplied words and direct requests
// have no trustworthy public draft provenance, including on older recordings.
export function draftLyrics(song) {
  if (typeof song.refinedPrompt!=='string' || typeof song.prompt!=='string' || !song.refinedPrompt || song.refineFailed || song.enhance===false ||
      song.choices?.voice==='instrumental' || !song.prompt || lyricBlock(song.prompt)) return
  const parts=song.refinedPrompt.split('\n\nLyrics:\n')
  if (parts.length!==2 || !parts[0].trim()) return
  const text=parts[1].trim().replace(/^ *\[[^\]\n]{1,100}\] *$/gm,'')
  if (text.length>3400 || /[<>@{}:/\\]|[\u0000-\u0009\u000b-\u001f]|\w\.\w{2,}|(?:\d\D*){6}|\b(?:bpm|password|(?:secret|private) (?:key|code|details?|notes?|data|sentinel)|instructions?|prompt|https?|genre|tempo|api key)\b/iu.test(text)) return
  const lines=text.split('\n')
  const plain=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
  const original=plain(song.prompt)
  const candidate=lines.join('\n').trim()
  const source=song.prompt
  if (/\b(?:private|personal|secret|password|daughter|son|wife|husband|friend|name|address|phone|email|verbatim|exact|supplied)\b|[“"@]|(?:\d\D*){6}/iu.test(source)) return
  const clean=' '+plain(candidate)+' '
  if (original.includes(plain(candidate)) || clean.includes(' '+original+' ')) return
  for (const input of [source,parts[0]]) {
    const tokens=plain(input).split(' ')
    for (let i=1;i<tokens.length;i++) {
      const phrase=tokens[i-1]+' '+tokens[i]
      if (phrase.length>=7 && clean.includes(' '+phrase+' ')) return
    }
    for (const word of input.match(/\b\p{Lu}\p{Ll}{2,}\b/gu) || []) {
      if (clean.includes(' '+plain(word)+' ')) return
    }
  }
  if (lines.some(line=>plain(line).length>=6 && plain(parts[0]).includes(plain(line)))) return
  if (!original || /[\[\]]/.test(candidate) || lines.filter(line=>plain(line)).length<2 ||
      (original.length>=6 && plain(candidate).includes(original)) ||
      lines.some(line=>line.length>200 || (plain(line).length>=6 && original.includes(plain(line))))) return
  return {draft:candidate}
}
