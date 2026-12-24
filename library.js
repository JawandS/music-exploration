import {performanceWords,draftLyrics} from './performance.js'
import jpeg from 'jpeg-js'
import { sleeve as localSleeve } from './public/sleeve.js'
import { shortTitle } from './public/ui.js'
import { createReadStream, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, statfsSync, writeFileSync } from 'node:fs'
import { open, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream'

export const validId = id => typeof id === 'string' &&
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id)

// All metadata changes run synchronously on the single station process. Large
// media writes complete before the atomic metadata rename makes them visible.
export function motionProfile(song) {
  const text=(song.refinedPrompt || song.prompt || '').split(/\n\nLyrics:|\[Verse/i)[0]
  const genres=new Set((text.toLowerCase().match(/\b(?:phonk|pop|house)\b/g) || []))
  if (genres.size!==1 || /\b(?:no|avoid|without|exclude)\b[^.,;]*\b(?:phonk|pop|house)\b/i.test(text)) return 'neutral'
  return {phonk:'sharp',pop:'round',house:'pulse'}[[...genres][0]]
}

export function library(root) {
  const path = (id, file) => join(root, id, file)
  const covers = new Set()
  function ensureRoot() {
    // Railway owns /data. A missing mount must not silently become ephemeral storage.
    if (root === '/data') {
      if (!statSync(root).isDirectory()) throw new Error('Volume unavailable')
    } else mkdirSync(root,{recursive:true,mode:0o700})
  }

  // A crash can separate the exclusive media write from the metadata rename.
  // Validate only orphaned generated covers. Never infer a photo from disk.
  const checked=new Map()
  function recovered(id,file,stat) {
    if (stat.size>4*1024*1024 || !stat.size) return false
    const key=stat.ctimeMs+':'+stat.size
    if (checked.get(id)?.key===key) return checked.get(id).valid
    let valid=false
    try {
      const bytes=readFileSync(file)
      if (bytes.readUInt16BE(bytes.length-2)===0xffd9) {
        jpeg.decode(bytes,{maxResolutionInMP:2,maxMemoryUsageInMB:64,tolerantDecoding:false})
        valid=true
      }
    } catch { /* Incomplete or invalid media stays unavailable. */ }
    checked.set(id,{key,valid})
    return valid
  }

  function get(id) {
    if (!validId(id) || !existsSync(path(id,'song.json'))) return null
    const song = JSON.parse(readFileSync(path(id,'song.json'),'utf8'))
    delete song.lyricDraft
    if (song.lyrics) song.lyrics=performanceWords(song.lyrics,song.seconds)
    const draft=!song.lyrics && draftLyrics(song)
    if (draft) song.lyricDraft=draft
    const coverPending=covers.has(id)
    const file=path(id,song.photoCover ? 'photo.jpg' : 'cover.jpg')
    const stat=lstatSync(file,{throwIfNoEntry:false})
    const cover=Boolean(stat?.isFile() && (song.cover ||
      (!coverPending && !song.photoCover && recovered(id,file,stat))))
    const coverState=cover ? 'ready' : coverPending ? 'pending' : song.coverFailed || stat ? 'failed' : 'absent'
    return {...song,motion:motionProfile(song),cover,coverPending,coverState,available:existsSync(path(id,'audio.mp3'))}
  }

  function save({motion,lyricDraft,coverPending,coverState,available,...song}) {
    writeFileSync(path(song.id,'new.json'), JSON.stringify(song), {mode:0o600, flush:true})
    renameSync(path(song.id,'new.json'),path(song.id,'song.json'))
    return get(song.id)
  }

  return {
    get,
    freeze(id,recipe) {
      writeFileSync(path(id,'recipe.json'),JSON.stringify(recipe),{mode:0o600,flag:'wx',flush:true})
    },
    providerId(id,songId) {
      writeFileSync(path(id,'provider-id'),songId,{mode:0o600,flag:'wx'})
    },
    recipe(id) {
      if (!get(id)?.reusable) throw new Error('Unsupported recording')
      return JSON.parse(readFileSync(path(id,'recipe.json'),'utf8'))
    },
    available() {
      try { ensureRoot(); return true }
      catch { return false }
    },
    list() {
      ensureRoot()
      return readdirSync(root).filter(validId).map(get).filter(Boolean)
        .sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0))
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
    publish(song) { return save(song) },
    async record(song,audio,photo) {
      await writeFile(path(song.id,'audio.mp3'),audio,{flag:'wx',mode:0o600,flush:true})
      if (!photo) return save(song)
      // A separate filename also keeps the upload inaccessible on a rollback
      // to a server that treats every shared cover.jpg as public.
      const file=path(song.id,'photo.jpg')
      let handle
      try {
        handle=await open(file,'wx',0o600)
        try {
          await handle.writeFile(photo)
          await handle.sync()
        } finally { await handle.close() }
        return save({...song,photoCover:true,cover:true})
      } catch {
        // Keep the paid recording and reservation even if the sleeve failed.
        if (handle) await unlink(file).catch(()=>{})
        return save({...song,photoCover:true,cover:false})
      }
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
      } catch (error) {
        const song=get(id)
        if (song && !song.cover) save({...song,coverFailed:true})
        throw error
      } finally { covers.delete(id) }
    },
    stream(req,res,song,kind) {
      const audio = kind === 'audio'
      const file = path(song.id,audio ? 'audio.mp3' : song.photoCover ? 'photo.jpg' : 'cover.jpg')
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

const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()

const unsafeTitle = /[\p{C}\p{Zl}\p{Zp}<>@/\\]|\w\.\w{2,}|(?:\d\D*){6}|\b(?:https?|www|password|email|phone|address|private|secret|ignore|instructions?|prompt|generate|compose|lyrics|api key)\b/iu
export function validTitle(title) {
  if (typeof title!=='string' || !title || title.length>72 || / · [0-9A-F]{4}$/i.test(title)) return false
  const text=title.normalize('NFKC')
  const name=normalize(text)
  const placeholder=/^(?:(?:new |untitled )?(?:recording|track|song|composition)|untitled|placeholder|no title)(?: *(?:no *)?\p{N}+)?$/u
  return Boolean(name) && !unsafeTitle.test(text) && !placeholder.test(name)
}

export function titleTaken(title,songs) {
  const name=normalize(title)
  return songs.some(song=>normalize(shortTitle(song))===name)
}

// A variation can be shared independently of its source. Never derive a
// public title from a private parent, its prompt or the requested edit.
export function takeTitle(source,songs) {
  const base=source?.public===true ? shortTitle(source).replace(/(?: · Take \d+)+$/i,'').trim() : ''
  const used=new Set(songs.map(song=>normalize(shortTitle(song))))
  for (let n=2;;n++) {
    const suffix=' · Take '+n
    const stem=base.slice(0,72-suffix.length).replace(/[\uD800-\uDBFF]$/,'').trimEnd()
    const title=(validTitle(base) && validTitle(stem+suffix) ? stem : 'Another Turn')+suffix
    if (!used.has(normalize(title))) return title
  }
}

// A rejected name must never discard an otherwise usable composition.
export function titleFor(prompt,plan,songs) {
  const used=new Set(songs.map(song=>normalize(shortTitle(song))))
  const input=normalize(prompt)
  // An arbitrary quoted phrase (including a dedication or a negative example)
  // is private. Only a direct naming instruction can authorize a verbatim title.
  const naming=/^(?:title\s*:|(?:please )?(?:title (?:this|the song|it)|call (?:this song|it))|(?:a |an |write (?:me )?a )?[\p{L} -]{0,36}\b(?:song|tune|track|piece|ballad) (?:titled|called))\s*["“]([^"”]+)["”]/iu
  const sensitive=/\b(?:do not|don.t|never|avoid|not|private|secret|personal|name[ds]?|inspired by|in the style of|like|diagnosis|address|phone|email)\b/iu
  const explicit=plan && !sensitive.test(prompt) ? prompt.match(naming)?.[1] : null
  for (const candidate of [explicit,...(plan?.titles || [])]) {
    if (typeof candidate!=='string' || candidate.length>72 ||
        unsafeTitle.test(candidate)) continue
    const title=candidate.trim()
    const name=normalize(title)
    if (!validTitle(title) || name===input || used.has(name) || / · [0-9A-F]{4}$/i.test(title)) continue
    if (candidate!==explicit && (input.includes(name) ||
        (sensitive.test(prompt) && name.split(' ').some(word=>word.length>=3 && input.split(' ').includes(word))) ||
        /^(?:amber|silver|indigo|violet|emerald|coral|golden|ruby) (?:horizon|tide|echo|skyline|dawn|afterglow|moon|drift)$/.test(name))) continue
    if (/^(?:jazz|hip hop|pop|rock|phonk|classical|instrumental|house|ambient|rap|soul|folk|blues|dance|song|untitled)$/.test(name)) continue
    if (candidate!==explicit && songs.slice(0,6).some(song=>{
      const first=name.split(' ')[0]
      return first.length>3 && normalize(shortTitle(song)).split(' ')[0]===first
    })) continue
    if (plan?.references?.some(ref=>(' '+name+' ').includes(' '+normalize(ref)+' '))) continue
    return title
  }
  return null
}

export function sharedPage(song) {
  const title=shortTitle(song).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const base = '/songs/'+song.id
  const sleeve = song.photoCover ? '/icon-512.png' : song.cover ? base+'/cover' : localSleeve(song.id)
  return Buffer.from(`<!doctype html>
<html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Jinx</title><link rel="stylesheet" href="/style.css">
<body class="shared">
<canvas id="wave" data-shape="${motionProfile(song)}" width="1" height="1" aria-hidden="true"></canvas>
<main>
${sleeve ? '<img src="'+sleeve+'" alt="">' : ''}
<h1>${title}</h1>
<audio controls controlslist="nodownload" preload="metadata" src="${base}/audio"></audio>
<div class="guestActions"><a href="/">Jinx</a><button id="repeatOne" aria-label="Repeat one" title="Repeat one" aria-pressed="false" hidden></button><button id="lyrics" disabled hidden
  data-supported="${Boolean(song.lyrics || song.lyricDraft)}" aria-label="Lyrics" title="Lyrics"></button></div>
</main><script type="module" src="/shared.js"></script></body></html>`)
}
