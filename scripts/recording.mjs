// Native audio playback with an in-memory mono PCM fixture.
export function recording() {
  const size = 8000*20
  const bytes = Buffer.alloc(44+size,128)
  bytes.write('RIFF')
  bytes.writeUInt32LE(36+size,4)
  bytes.write('WAVEfmt ',8)
  bytes.writeUInt32LE(16,16)
  bytes.writeUInt16LE(1,20)
  bytes.writeUInt16LE(1,22)
  bytes.writeUInt32LE(8000,24)
  bytes.writeUInt32LE(8000,28)
  bytes.writeUInt16LE(1,32)
  bytes.writeUInt16LE(8,34)
  bytes.write('data',36)
  bytes.writeUInt32LE(size,40)
  return bytes
}

// MPEG-1 Layer III, 192 kbps, 48 kHz. Zero side information gives silence.
export function mp3(seconds) {
  const frame=Buffer.alloc(576)
  frame.writeUInt32BE(0xfffbb400)
  return Buffer.concat(Array(Math.round(seconds*48000/1152)).fill(frame))
}
