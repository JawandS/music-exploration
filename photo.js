import { Worker } from 'node:worker_threads'

const prefix='data:image/jpeg;base64,'
const maxBytes=768 * 1024

// The client has already applied orientation and resized to fit this square.
// Walk segment lengths before allocating a raster, ignoring metadata markers.
function checkDimensions(bytes) {
  if (bytes.readUInt16BE(0)!==0xffd8 || bytes.readUInt16BE(bytes.length-2)!==0xffd9) return false
  let at=2
  while (at+4<bytes.length && bytes[at]===0xff) {
    const marker=bytes[at+1]
    const size=bytes.readUInt16BE(at+2)
    if (size<2 || at+2+size>bytes.length || marker===0xda) return false
    if (marker===0xc0 || marker===0xc2) {
      const height=bytes.readUInt16BE(at+5),width=bytes.readUInt16BE(at+7)
      return width>0 && height>0 && width<=1024 && height<=1024
    }
    at+=size+2
  }
  return false
}

export async function cleanPhoto(url) {
  if (typeof url!=='string' || !url.startsWith(prefix)) throw new Error('Expected JPEG')
  const data=url.slice(prefix.length)
  if (data.length>maxBytes*4/3) throw new Error('Oversized photo')
  const bytes=Buffer.from(data,'base64')
  if (bytes.toString('base64')!==data || !checkDimensions(bytes)) throw new Error('Invalid photo')

  // Keep decoding off the player and polling request path. Pass only pixels
  // through the re-encoder, dropping camera metadata, thumbnails and comments.
  const worker=new Worker(new URL('./photo-worker.js',import.meta.url),{
    workerData:bytes,env:{},execArgv:[],resourceLimits:{maxOldGenerationSizeMb:96}
  })
  const timer=setTimeout(()=>worker.terminate(),5000)
  try {
    const clean=await new Promise((resolve,reject)=>{
      worker.once('message',resolve)
      worker.once('error',reject)
      worker.once('exit',()=>reject(new Error('Could not process photo')))
    })
    if (clean.length>maxBytes) throw new Error('Oversized photo')
    return prefix+Buffer.from(clean).toString('base64')
  } finally {
    clearTimeout(timer)
    await worker.terminate()
  }
}
