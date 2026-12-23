import { shortTitle } from './public/ui.js'
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, statfsSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream'

export const validId = id => typeof id === 'string' &&
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id)

// All metadata changes run synchronously on the single station process. Large
// media writes complete before the atomic metadata rename makes them visible.
export function library(root) {
  const path = (id, file) => join(root, id, file)
  const covers = new Set()
  function ensureRoot() {
    // Railway owns /data. A missing mount must not silently become ephemeral storage.
    if (root === '/data') {
      if (!statSync(root).isDirectory()) throw new Error('Volume unavailable')
    } else mkdirSync(root,{recursive:true,mode:0o700})
  }

  function get(id) {
    if (!validId(id) || !existsSync(path(id,'song.json'))) return null
    const song = JSON.parse(readFileSync(path(id,'song.json'),'utf8'))
    return { ...song, coverPending:covers.has(id) }
  }

  function save(song) {
    writeFileSync(path(song.id,'new.json'), JSON.stringify(song), {mode:0o600, flush:true})
    renameSync(path(song.id,'new.json'),path(song.id,'song.json'))
    return get(song.id)
  }

  return {
    get,
    available() {
      try { ensureRoot(); return true }
      catch { return false }
    },
    list() {
      ensureRoot()
      return readdirSync(root).filter(validId).map(get).filter(Boolean)
        .sort((a,b)=>b.createdAt.localeCompare(a.createdAt))
    },
    reserve(id, bytes) {
      ensureRoot()
      const {bavail,bsize} = statfsSync(root)
      if (bavail*bsize < bytes + 16_000_000) throw new Error('Insufficient space')
      // A durable reservation prevents duplicate spend even after an interrupted request.
      try { mkdirSync(join(root,id),{mode:0o700}) }
      catch (error) {
        if (error.code === 'EEXIST') return false
        throw error
      }
      return true
    },
    async record(song,audio) {
      await writeFile(path(song.id,'audio.mp3'),audio,{flag:'wx',mode:0o600,flush:true})
      return save(song)
    },
    update(id,changes) {
      const song = get(id)
      if (!song) return null
      return save({...song,...changes})
    },
    async illustrate(id,generate) {
      covers.add(id)
      try {
        const image = await generate()
        await writeFile(path(id,'cover.jpg'),image,{flag:'wx',mode:0o600,flush:true})
        save({...get(id),cover:true})
      } finally { covers.delete(id) }
    },
    stream(req,res,song,kind) {
      const audio = kind === 'audio'
      const file = path(song.id,audio ? 'audio.mp3' : 'cover.jpg')
      const size = statSync(file).size
      const range = req.headers.range
      let start = 0, end = size-1
      res.setHeader('Accept-Ranges','bytes')
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range)
        if (match) {
          start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]))
          if (match[1] && match[2]) end = Math.min(end,Number(match[2]))
        }
        if (!match || start > end) {
          res.writeHead(416,{'Content-Range':'bytes */'+size})
          return res.end()
        }
        res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`)
      }
      res.writeHead(range ? 206 : 200,{
        'Content-Type':audio ? 'audio/mpeg' : 'image/jpeg',
        'Content-Length':end-start+1
      })
      if (req.method === 'HEAD') return res.end()
      pipeline(createReadStream(file,{start,end}),res,()=>{})
    }
  }
}

// Never derive public titles from the owner's words.
export function titleFor(id) {
  const colors = ['Amber','Silver','Indigo','Violet','Emerald','Coral','Golden','Ruby']
  const scenes = ['Horizon','Tide','Echo','Skyline','Dawn','Afterglow','Moon','Drift']
  return colors[parseInt(id[0],16)%8]+' '+scenes[parseInt(id[1],16)%8]+' · '+id.slice(-4).toUpperCase()
}

export function sharedPage(song) {
  const base = '/songs/'+song.id
  return Buffer.from(`<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${shortTitle(song)} · Afterglow</title><link rel="stylesheet" href="/style.css">
<body class="shared"><main>
${song.cover ? '<img src="'+base+'/cover" alt="">' : ''}
<h1>${shortTitle(song)}</h1>
<audio controls controlslist="nodownload" preload="metadata" src="${base}/audio"></audio>
<a href="/">Afterglow</a>
</main></body></html>`)
}
