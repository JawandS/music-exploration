// Fixed order also gives equivalent selections a stable preview identity.
const traits = {
  groove:{bouncy:'springy syncopation with a buoyant bounce',driving:'insistent forward motion',loose:'laid-back swing behind the beat'},
  bass: {light:'subtle low end', balanced:'even low end', heavy:'prominent low end'},
  pace: {slow:'unhurried tempo', medium:'moderate tempo', fast:'quick tempo'},
  energy: {calm:'gentle attack', steady:'consistent drive', intense:'powerful attack'},
  voice: {instrumental:'no vocals or lyrics', sung:'melodic singing', rap:'rhythmic rap delivery',chopped:'processed wordless vocal chops as percussion, no verses'},
  texture:null, style: null, mood: null, instruments: null
}

export function lyricBlock(prompt) {
  return prompt.match(/(?:\b(?:lyrics|verse|chorus|letra|paroles)\s*:\s*|(?=\[(?:verse|chorus|hook|bridge|lyrics)\b[^\]]*\]))([\s\S]+)/iu)
}

export function readChoices(value = {}, prompt = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(field=>!Object.hasOwn(traits,field))) throw new Error('Check your song choices.')
  const choices = {}
  for (const [field,options] of Object.entries(traits)) {
    if (!Object.hasOwn(value,field) || value[field] === '') continue
    const item = value[field]
    if (typeof item !== 'string' || (options ? !Object.hasOwn(options,item)
      : item.length > 50 || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(item))) throw new Error('Check your '+field+' choice.')
    if (item.trim()) choices[field] = item.trim()
  }
  const words = /\b(?:hook|bridge)\s*:\s*\S|\[coro\b[^\]]*\]\s*\S|\b(?:(?:sing|rap|singing|rapping)(?:\s+(?:these|the|my|this|following))*(?:\s+(?:words?|lines?|lyrics?))?|lyrics\s+are)\s*[:“"'‘]\s*\S/iu
  if (['instrumental','chopped'].includes(choices.voice) && (lyricBlock(prompt) || words.test(prompt))) {
    throw new Error('Remove the lyrics or choose a voice that uses words.')
  }
  return Object.keys(choices).length ? choices : undefined
}

export function direction(choices) {
  if (!choices) return ''
  return Object.entries(choices).map(([field,value]) => {
    const detail = traits[field]?.[value]
    return field + ': ' + value + (detail ? ' (' + detail + ')' : '')
  }).join('; ')
}

// Keep this ahead of the prose, never inside a Lyrics block. The same prefix is
// used for both a reviewed brief and a failed refinement.
export function withDirection(choices, prompt) {
  if (!choices) return prompt
  return 'Musical direction (takes priority): ' + direction(choices) + (prompt ? '\n\n' + prompt : '')
}

// Detect direct reversals in generated production prose only. A fast snare
// pattern can still coexist with a slow tempo, or calm words with intense drums.
const descriptions = {
  bass: {
    heavy:/\b(?:heavy|booming|prominent|powerful|massive|thunderous)[ -](?:sub[ -]?)?(?:bass|low[ -]end)\b|\bbass[ -]heavy\b/i,
    light:/\b(?:light|subtle|thin|minimal|no|absent|muted)[ -](?:sub[ -]?)?(?:bass|low[ -]end)\b|\bbass[ -]light\b/i
  },
  pace: {
    fast:/\b(?:fast|rapid|quick|brisk|high)[ -](?:tempo|pace[ds]?|pulse|beat|groove)\b|\bup[ -]?tempo\b/i,
    slow:/\b(?:slow|unhurried|sluggish|low)[ -](?:tempo|pace[ds]?|pulse|beat|groove)\b|\bdown[ -]?tempo\b/i,
    medium:/\b(?:mid|medium|moderate)[ -]?tempo\b/i
  },
  energy: {
    calm:/\b(?:calm|low|gentle|subdued|relaxed)[ -]energy\b/i,
    intense:/\b(?:high|intense|explosive)[ -]energy\b/i
  }
}

export function conflicts(choices, brief) {
  if (!choices) return false
  // Ignore a specifically negated trait, without swallowing the next clause.
  let reversal=false
  brief=brief.replace(/\b(?:avoid|without|no|never use) (?:a |any )?((?:fast|slow|medium|quick|rapid|moderate|brisk) (?:tempo|pace))\b/gi,(_,pace)=>{
    if (descriptions.pace[choices.pace]?.test(pace)) reversal=true
    return ''
  })
  if (reversal) return true
  if (choices.voice==='instrumental') {
    const trait='(?:vocal (?:chops?|samples?|layers?)|sung (?:lines?|verses?|lyrics)|rapping|rap delivery|singing|vocals?|lyrics|voices?|choirs?|chants?)'
    brief=brief.replace(new RegExp('\\b(?:without|no|avoid|never use) (?:any )?'+trait+'(?: (?:or|and) '+trait+')*\\b','gi'),'')
  }
  for (const [field,options] of Object.entries(descriptions)) {
    if (!choices[field]) continue
    if (Object.entries(options).some(([value,pattern]) => value !== choices[field] && pattern.test(brief))) return true
  }
  if (choices.voice === 'instrumental') {
    return /\b(?:sung|rapping|rapper|singer|singing|vocals?|vocalist|choirs?|choral|chants?)\b|\blyrics\s*:/i.test(brief)
  }
  if (choices.voice === 'rap' && /\b(?:sung|singing|melodic vocals?|crooning|no rap)\b/i.test(brief)) return true
  if (choices.voice === 'sung' && /\b(?:rapping|rapper|rapped|rap (?:delivery|verses?|vocals?|flow)|spoken word|no singing)\b/i.test(brief)) return true
  if (choices.voice) return /\b(?:instrumental only|purely instrumental|no vocals?|without vocals?)\b/i.test(brief)
  return false
}
