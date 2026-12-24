// One private listener can join the existing job at byte zero. Buffers are
// references to the bounded chunks already held by compose, never disk files.
export function progressive(owner,clock) {
  const chunks=[]
  const ready=Promise.withResolvers()
  let size=0, listener, closed=false
  return {
    owner, clock, ready:ready.promise,
    get available(){ return !closed && size>=48000 },
    push(chunk) {
      if (closed) return
      if (!size && clock) clock.first=Date.now()
      chunks.push(chunk)
      size+=chunk.length
      listener?.write(chunk)
      if (size>=48000) {
        if (clock && !clock.buffered) clock.buffered=Date.now()
        ready.resolve()
      }
    },
    attach(response) {
      if (closed || listener) return false
      listener=response
      response.once('close',()=>{if(listener===response) listener=null})
      response.writeHead(200,{'Content-Type':'audio/mpeg','Accept-Ranges':'none','X-Accel-Buffering':'no'})
      for (const chunk of chunks) response.write(chunk)
      return true
    },
    finish(saved) {
      closed=true
      chunks.length=0
      if (saved) listener?.end()
      else listener?.destroy()
      listener=null
      ready.resolve()
    }
  }
}

// The requested CBR format has 1152 samples per MPEG-1 Layer III frame.
// Reject truncated frames and early EOF, even after a successful HTTP status.
export function completeMp3(bytes,seconds) {
  let offset=0, frames=0
  if (bytes.toString('ascii',0,3)==='ID3') {
    offset=10
    for (let i=6;i<10;i++) offset+=bytes[i]*128**(9-i)
  }
  while (offset+4<=bytes.length) {
    const header=bytes.readUInt32BE(offset)
    if ((header>>>17)!==0x7ffd || ((header>>>10)&63)!==45) return false
    offset+=576+((header>>>9)&1)
    frames++
  }
  // Allow up to ten surplus complete frames of encoder padding. Never
  // extend the early-EOF tolerance to accommodate extra trailing bytes.
  const delta=frames-seconds*48000/1152
  return offset===bytes.length && delta > -5 && delta <= 10
}
