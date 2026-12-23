export const fields = ['genre','mood']

export function words(text) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}

export function cleanTags(tags) {
  if (tags === null) return null
  const result = {}
  for (const field of fields) {
    const list = tags?.[field]
    if (!Array.isArray(list) || list.length>8) throw new Error('Use up to eight tags per field.')
    const values = new Map()
    for (const value of list) {
      if (typeof value !== 'string' || !words(value) || value.length>32 || /[,\p{C}]/u.test(value)) {
        throw new Error('Use tags of 1–32 characters separated by commas.')
      }
      values.set(words(value),value.trim())
    }
    result[field] = [...values.values()]
  }
  return result
}

// Infer only terms present in the request or brief. Never guess from titles.
const terms = {
  genre:['Ambient','Bluegrass','Blues','Bossa nova','Breakbeat','Classical','Country','Disco',
    'Drum and bass','Dub','Dubstep','EDM','Electronic','Folk','Funk','Garage','Gospel',
    'Hip-hop','House','Indie','Jazz','Latin','Lo-fi','Metal','Orchestral','Phonk','Pop',
    'Post-punk','Punk','R&B','Rap','Reggae','Reggaeton','Rock','Salsa','Ska','Soul',
    'Synthwave','Techno','Trance','Trap','Trip-hop','Waltz'],
  mood:['Aggressive','Bright','Calm','Chill','Cinematic','Dark','Dreamy','Energetic',
    'Euphoric','Gentle','Happy','Haunting','High energy','Hopeful','Intense','Joyful',
    'Melancholic','Melancholy','Mellow','Moody','Nostalgic','Peaceful','Playful',
    'Psychedelic','Relaxed','Romantic','Sad','Serene','Soft','Somber','Upbeat','Warm']
}
const vocabulary = Object.fromEntries(fields.map(field=>[field,terms[field].map(label=>[label,words(label)])]))

export function indexSong(song) {
  const source = [song.prompt,song.refinedPrompt].filter(Boolean)
  const description = words(source.map(value=>value.split(/\blyrics\s*:|\[(?:verse|chorus)\b/i)[0]).join(' '))
    .replace(/\b(?:hiphop|lofi|rnb)\b/g,word=>({hiphop:'hip hop',lofi:'lo fi',rnb:'r b'})[word])
  const tags = song.tags ?? {}
  if (!song.tags) for (const field of fields) {
    tags[field] = vocabulary[field].filter(([,key])=>{
      const at = (' '+description+' ').indexOf(' '+key+' ')
      return at>=0 && !/\b(?:no|not|without|avoid|exclude|less)$/.test(description.slice(0,at).trim())
    }).map(([label])=>label).slice(0,8)
  }
  const text = words([song.title,...source,...tags.genre,...tags.mood].join(' '))
  return {tags,text,favorite:song.rating==='like'}
}

export function matches({tags,text,favorite},query,filters) {
  return (!filters.favorites || favorite) && words(query).split(' ').every(term=>text.includes(term)) &&
    fields.every(field=>!filters[field] || tags[field].some(value=>words(value)===filters[field]))
}
