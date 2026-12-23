// MediaRecorder's streaming WebM often has no Duration field. Walk its EBML
// headers and bound both elapsed time and the total encoded Opus frame time.
function checkWebm(data) {
  let at=0, scale=1, cluster, duration=0, webm=false, opus=false, audio=false, sound=false
  function integer(marker) {
    const width=Math.clz32(data[at])-23
    if (width>8 || at+width>data.length) throw new Error('Invalid WebM header')
    let value=data[at++] & (marker ? 255 : 255>>width)
    for (let i=1;i<width;i++) value=value*256+data[at++]
    return value
  }
  if (data.readUInt32BE(0)!==0x1a45dfa3) return false
  while (at<data.length) {
    const tag=integer(true), size=integer(false)
    // Container elements, including unknown-length Segment and Cluster.
    if ([0x1a45dfa3,0x18538067,0x1549a966,0x1654ae6b,0xae,0x1f43b675,0xa0].includes(tag)) continue
    if (size>data.length-at) return false
    const part=data.subarray(at,at+size)
    at+=size
    switch (tag) {
      case 0x4282: webm=part.toString()==='webm'; break
      case 0x2ad7b1: scale=part.readUIntBE(0,size)/1000000; break
      case 0x83:
        if (audio || part.readUIntBE(0,size)!==2) return false
        audio=true
        break
      case 0x86: opus=part.toString()==='A_OPUS'; break
      case 0xe7: cluster=part.readUIntBE(0,size); break
      case 0xa3: case 0xa1: {
        // Only one un-laced audio track is accepted.
        if (size<5 || cluster===undefined || !scale || part[0]!==0x81 || (part[3]&6)) return false
        const start=(cluster+part.readInt16BE(1))*scale
        const config=part[4]>>3, code=part[4]&3
        const frame=config<12 ? [10,20,40,60][config%4] : config<16 ? [10,20][config%2] : [2.5,5,10,20][config%4]
        const packet=frame*(code===3 ? part[5]&63 : [1,2,2][code])
        if (!packet || packet>120) return false
        duration+=packet
        // Allow a final packet to straddle the client's 30-second cutoff.
        if (start< -120 || start+packet>30120 || duration>30120) return false
        if (size>7) sound=true
      }
    }
  }
  return webm && audio && opus && sound
}

export function dictation(clip) {
  const prefix=typeof clip==='string' && clip.match(/^data:audio\/webm(?:;codecs=opus)?;base64,/i)
  if (!prefix) throw new Error('Expected WebM')
  const encoded=clip.slice(prefix[0].length)
  const data=Buffer.from(encoded,'base64')
  if (data.length>2_000_000 || data.toString('base64')!==encoded || !checkWebm(data)) throw new Error('Invalid recording')
  return data
}
