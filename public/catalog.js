export const fields = ['genre','mood']

export function words(text) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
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
export const genres=terms.genre
const vocabulary = Object.fromEntries(fields.map(field=>[field,terms[field].map(label=>[label,words(label)])]))

export function indexSong(song) {
  const source = [song.prompt,song.submittedPrompt || song.refinedPrompt].filter(Boolean)
  const description = words(source.map(value=>value.split(/\blyrics\s*:|\[(?:verse|chorus)\b/i)[0]).join(' '))
    .replace(/\b(?:hiphop|lofi|rnb)\b/g,word=>({hiphop:'hip hop',lofi:'lo fi',rnb:'r b'})[word])
  const tags = {}
  for (const field of fields) {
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
