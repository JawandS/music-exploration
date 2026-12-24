// Reconstruct the original direction for existing semantic assertions.
// Payload shape and equality are tested separately at the raw SDK boundary.
export function fixtureBrief(body) {
  if (!body.composition_plan) return body
  const chunks=body.composition_plan.chunks
  const lyrics=chunks.map(c=>c.text).join('\n').trimEnd()
  const prompt=chunks[0].positive_styles.join(' ')+(lyrics ? '\n\nLyrics:\n'+lyrics : '')
  return {prompt,with_timestamps:body.with_timestamps,model_id:body.model_id,
    music_length_ms:chunks.reduce((sum,c)=>sum+c.duration_ms,0)}
}
