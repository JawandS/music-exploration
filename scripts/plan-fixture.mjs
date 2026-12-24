// Reconstruct the original direction for existing semantic assertions.
// Payload shape and equality are tested separately at the raw SDK boundary.
export function fixtureBrief(body) {
  if (!body.composition_plan) return body
  const chunks=body.composition_plan.chunks
  const lyrics=chunks.map(c=>c.text).join('\n').trimEnd()
  const styles=[...chunks[0].positive_styles]
  const prefix=styles[0]?.startsWith('Musical direction') ? styles.shift()+'\n\n' : ''
  const prompt=prefix+styles.join(' ')+(lyrics ? '\n\nLyrics:\n'+lyrics : '')
  return {prompt,with_timestamps:body.with_timestamps,model_id:body.model_id,
    music_length_ms:chunks.reduce((sum,c)=>sum+c.duration_ms,0)}
}

// Adapt existing short mocked model answers. These are fixture authorship
// defaults only. The station requires explicit arrays from the model.
export function structuredFixture(value) {
  if (!value || typeof value.brief!=='string' || value.sections) return value
  const {lyrics='',...rest}=value
  const positive=[value.brief]
  const negative=Array.from(value.brief.matchAll(/\b(?:no|without|avoid|exclude) ([^.;,]+)/gi),m=>m[1])
  const sections=String(lyrics).split(/\n(?=\[)/).map(lyrics=>({name:'',seconds:null,bars:null,lyrics,positive:[],negative:[]}))
  return {positive,negative,...rest,sections}
}
export function fixtureText(text) {
  try {return JSON.stringify(structuredFixture(JSON.parse(text)))} catch {return text}
}

// Explicit simulated reviewer for unrelated offline journeys.
export function isReview(url,options) {
  return url.endsWith('/responses') && JSON.parse(options.body).text?.format?.name==='music_review'
}
export function reviewAnswer(issues=[]) {
  const text=JSON.stringify({decision:issues.length?'revise':'approve',issues})
  return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]})
}
