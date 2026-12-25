import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validId } from './library.js'
import { shortTitle } from './public/ui.js'

const MAX_SESSIONS = 2048
const KEYS = new Set(['visit', 'view', 'start', 'played', 'heard', 'priorPlayed', 'priorHeard', 'ended'])
const round1 = n => Math.round(n * 10) / 10
const round3 = n => Math.round(n * 1000) / 1000
const blank = () => ({ version: 1, updatedAt: null, songs: {} })
const emptyEntry = () => ({
  views: 0,
  starts: 0,
  playedSeconds: 0,
  maxPlayedSeconds: 0,
  reached25: 0,
  reached50: 0,
  reached80: 0,
  completed: 0,
  firstViewedAt: null,
  lastViewedAt: null,
  lastStartedAt: null,
  lastPlayedAt: null
})

function validNumber(value, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
}

function bucketFor(ratio) {
  return ratio >= 0.8 ? 3 : ratio >= 0.5 ? 2 : ratio >= 0.25 ? 1 : 0
}

export function publicStats(root) {
  const file = join(root, 'public-stats.json')
  let state
  const sessions = new Map()

  function read() {
    if (!state) {
      if (existsSync(file)) {
        const parsed = JSON.parse(readFileSync(file, 'utf8'))
        state = {
          version: 1,
          updatedAt: parsed?.updatedAt || null,
          songs: parsed?.songs && typeof parsed.songs === 'object' && !Array.isArray(parsed.songs) ? parsed.songs : {}
        }
      } else {
        state = blank()
      }
    }
    return state
  }

  function persist(next) {
    if (root !== '/data') mkdirSync(root, { recursive: true, mode: 0o700 })
    writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600, flush: true })
    renameSync(file + '.tmp', file)
    return state = next
  }

  function record(song, body, now = Date.now()) {
    if (!song?.public || !validId(song.id) || !body || typeof body !== 'object' || Array.isArray(body)) return false
    for (const key of Object.keys(body)) if (!KEYS.has(key)) return false
    const {
      visit,
      view = false,
      start = false,
      played = 0,
      heard = 0,
      priorPlayed = 0,
      priorHeard = 0,
      ended = false
    } = body
    const duration = typeof song.seconds === 'number' && Number.isFinite(song.seconds) && song.seconds > 0 ? song.seconds : 0
    const maxVisit = Math.max(Math.ceil((duration || 180) * 20), 3600)
    const maxHeard = (duration || 600) + 2
    if (!validId(visit) || typeof view !== 'boolean' || typeof start !== 'boolean' || typeof ended !== 'boolean' ||
        !validNumber(played, maxVisit) || !validNumber(heard, Math.min(maxHeard, played)) ||
        !validNumber(priorPlayed, played) || !validNumber(priorHeard, Math.min(heard, priorPlayed))) {
      return false
    }

    const existing = sessions.get(visit)
    if (existing && existing.songId !== song.id) return false

    const current = read()
    const next = structuredClone(current)
    const entry = { ...emptyEntry(), ...(next.songs[song.id] || {}) }
    const session = existing ? { ...existing } : {
      songId: song.id,
      viewed: false,
      started: !view && priorPlayed >= 0.25 && !start,
      played: !view ? round1(priorPlayed) : 0,
      bucket: !view && duration ? bucketFor(Math.min(duration, priorHeard) / duration) : 0,
      completed: !view && duration ? Math.min(duration, priorHeard) / duration >= 0.95 : false
    }

    const iso = new Date(now).toISOString()
    let dirty = false

    if (view && !session.viewed) {
      session.viewed = true
      entry.views += 1
      if (!entry.firstViewedAt) entry.firstViewedAt = iso
      entry.lastViewedAt = iso
      dirty = true
    }

    if ((start || (played >= 0.25 && priorPlayed < 0.25)) && !session.started) {
      session.started = true
      entry.starts += 1
      entry.lastStartedAt = iso
      dirty = true
    }

    const roundedPlayed = round1(played)
    const delta = round1(Math.max(0, roundedPlayed - session.played))
    if (delta > 0) {
      session.played = round1(session.played + delta)
      entry.playedSeconds = round1(entry.playedSeconds + delta)
      entry.lastPlayedAt = iso
      dirty = true
    }

    const clampedHeard = duration ? Math.min(duration, heard) : heard
    const roundedHeard = round1(clampedHeard)
    if (roundedHeard > entry.maxPlayedSeconds) {
      entry.maxPlayedSeconds = roundedHeard
      dirty = true
    }

    if (duration > 0) {
      const ratio = clampedHeard / duration
      if (ratio >= 0.25 && session.bucket < 1) {
        entry.reached25 += 1
        session.bucket = 1
        dirty = true
      }
      if (ratio >= 0.5 && session.bucket < 2) {
        entry.reached50 += 1
        session.bucket = 2
        dirty = true
      }
      if (ratio >= 0.8 && session.bucket < 3) {
        entry.reached80 += 1
        session.bucket = 3
        dirty = true
      }
      if ((ratio >= 0.95 || (ended && ratio >= 0.85)) && !session.completed) {
        entry.completed += 1
        session.completed = true
        dirty = true
      }
    }

    if (dirty) {
      next.songs[song.id] = entry
      next.updatedAt = iso
      persist(next)
    }

    // Refresh insertion order for FIFO/LRU eviction after persistence succeeds.
    sessions.delete(visit)
    sessions.set(visit, session)
    if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value)
    return true
  }

  function summary(song) {
    const raw = { ...emptyEntry(), ...(read().songs[song.id] || {}) }
    return {
      id: song.id,
      title: shortTitle(song),
      public: Boolean(song.public),
      seconds: song.seconds ?? null,
      createdAt: song.createdAt || null,
      ...raw,
      averagePlayedSeconds: raw.starts ? round1(raw.playedSeconds / raw.starts) : 0,
      startRate: raw.views ? round3(raw.starts / raw.views) : 0,
      completionRate: raw.starts ? round3(raw.completed / raw.starts) : 0
    }
  }

  function report(songs) {
    const current = read()
    const items = songs
      .filter(song => song.public || Object.hasOwn(current.songs, song.id))
      .map(summary)
    const totals = items.reduce((acc, item) => ({
      songs: acc.songs + 1,
      views: acc.views + item.views,
      starts: acc.starts + item.starts,
      playedSeconds: round1(acc.playedSeconds + item.playedSeconds),
      completed: acc.completed + item.completed
    }), { songs: 0, views: 0, starts: 0, playedSeconds: 0, completed: 0 })
    return {
      storage: 'public-stats.json',
      updatedAt: current.updatedAt,
      totals,
      songs: items
    }
  }

  return { read, record, summary, report }
}
