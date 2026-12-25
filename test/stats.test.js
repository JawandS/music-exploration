import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { library } from '../library.js'
import { sharedTracker } from '../public/shared.js'
import { formatPlayed, formatRate, formatTrackLength, sortStats } from '../public/stats.js'
import { mp3 } from '../scripts/recording.mjs'
import { readPublicStats } from '../scripts/stats.mjs'
import { station } from '../server.js'
import { publicStats } from '../stats.js'

const password = 'not-a-real-password'
const config = { RADIO_PASSWORD: password, ELEVENLABS_API_KEY: 'fake', RAILWAY_GIT_COMMIT_SHA: 'abc' }

function tempDir(t, prefix = 'stats-') {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('publicStats tracks views, starts, played seconds, milestones, repeats, restarts and validation', t => {
  const dir = tempDir(t)
  const db = publicStats(dir)
  const song = { id: randomUUID(), title: 'Harbor Glow', public: true, seconds: 100, createdAt: '2026-12-25T00:00:00.000Z' }
  const v1 = randomUUID()
  const v2 = randomUUID()
  const v3 = randomUUID()

  // Visit 1: lands, starts, plays incrementally, repeats past track length, completes.
  assert.equal(db.record(song, { visit: v1, view: true, played: 0, heard: 0 }, 1000), true)
  // Duplicate view beacon is idempotent.
  assert.equal(db.record(song, { visit: v1, view: true, played: 0, heard: 0 }, 1500), true)
  assert.equal(db.record(song, { visit: v1, start: true, played: 0.4, heard: 0.4, priorPlayed: 0, priorHeard: 0 }, 2000), true)
  // Retry of start beacon does not double-count start or seconds.
  assert.equal(db.record(song, { visit: v1, start: true, played: 0.4, heard: 0.4, priorPlayed: 0, priorHeard: 0 }, 2500), true)
  assert.equal(db.record(song, { visit: v1, played: 52.3, heard: 52.3, priorPlayed: 0.4, priorHeard: 0.4 }, 3000), true)
  // Repeat play: elapsed exceeds duration, heard stays capped at duration.
  assert.equal(db.record(song, { visit: v1, played: 145.6, heard: 100, priorPlayed: 52.3, priorHeard: 52.3, ended: true }, 4000), true)

  // Visit 2: lands and leaves without playing.
  assert.equal(db.record(song, { visit: v2, view: true, played: 0, heard: 0 }, 5000), true)

  // Visit 3: lands, starts, plays 30s before server restarts.
  assert.equal(db.record(song, { visit: v3, view: true, played: 0, heard: 0 }, 6000), true)
  assert.equal(db.record(song, { visit: v3, start: true, played: 30, heard: 30, priorPlayed: 0, priorHeard: 0 }, 7000), true)

  // Simulate process restart by opening a fresh store on the same directory.
  const reloaded = publicStats(dir)
  // Visit 3 continues from 30s to 85s after restart: must not double-count view, start, 25% bucket, or initial 30s.
  assert.equal(reloaded.record(song, { visit: v3, played: 85, heard: 85, priorPlayed: 30, priorHeard: 30 }, 8000), true)

  // Ended at 84% does NOT count as completed; ended at 85% DOES.
  const v4 = randomUUID()
  assert.equal(reloaded.record(song, { visit: v4, view: true, start: true, played: 84, heard: 84, ended: true }, 9000), true)
  assert.equal(reloaded.summary(song).completed, 1)
  const v5 = randomUUID()
  assert.equal(reloaded.record(song, { visit: v5, view: true, start: true, played: 85, heard: 85, ended: true }, 9500), true)

  const summary = reloaded.summary(song)
  assert.equal(summary.views, 5)
  assert.equal(summary.starts, 4)
  assert.equal(summary.playedSeconds, 399.6)
  assert.equal(summary.maxPlayedSeconds, 100)
  assert.equal(summary.averagePlayedSeconds, 99.9)
  assert.equal(summary.startRate, 0.8)
  assert.equal(summary.completionRate, 0.5)
  assert.equal(summary.reached25, 4)
  assert.equal(summary.reached50, 4)
  assert.equal(summary.reached80, 4)
  assert.equal(summary.completed, 2)
  assert.equal(summary.firstViewedAt, new Date(1000).toISOString())
  assert.equal(summary.lastViewedAt, new Date(9500).toISOString())
  assert.equal(summary.lastStartedAt, new Date(9500).toISOString())
  assert.equal(summary.lastPlayedAt, new Date(9500).toISOString())

  // Zero/missing duration song still tracks views, starts and playedSeconds without throwing or setting milestones.
  const noDur = { id: randomUUID(), title: 'Untitled Drift', public: true, seconds: 0 }
  assert.equal(reloaded.record(noDur, { visit: randomUUID(), view: true, start: true, played: 12, heard: 12, ended: true }, 10000), true)
  assert.equal(reloaded.summary(noDur).completed, 0)
  assert.equal(reloaded.summary(noDur).playedSeconds, 12)

  // Validation rejects bad inputs, private songs, heard > played spoofing, unknown fields, and cross-song visit reuse.
  const other = { id: randomUUID(), title: 'Night Ferry', public: true, seconds: 60 }
  assert.equal(reloaded.record(other, { visit: v3, view: true, played: 0, heard: 0 }), false)
  assert.equal(reloaded.record({ ...song, public: false }, { visit: randomUUID(), view: true }), false)
  assert.equal(reloaded.record(song, { visit: 'not-a-uuid', view: true }), false)
  assert.equal(reloaded.record(song, { visit: randomUUID(), view: true, extra: 1 }), false)
  assert.equal(reloaded.record(song, { visit: randomUUID(), played: -1, heard: 0 }), false)
  assert.equal(reloaded.record(song, { visit: randomUUID(), played: 0, heard: 50 }), false)
  assert.equal(reloaded.record(song, { visit: randomUUID(), played: 10, priorPlayed: 11, heard: 0 }), false)
  assert.equal(reloaded.record(song, { visit: randomUUID(), played: 10, heard: 500 }), false)

  // File on disk contains no visitor IDs or prompts.
  const raw = readFileSync(join(dir, 'public-stats.json'), 'utf8')
  assert.equal(raw.includes(v1), false)
  assert.equal(raw.includes(v2), false)
  assert.equal(raw.includes(v3), false)
})

test('server excludes signed-in owner from public stats, enforces auth and preserves history when made private', { skip: !process.env.CI }, async t => {
  const dir = tempDir(t, 'station-stats-')
  const store = library(dir)
  const pubId = randomUUID()
  const privId = randomUUID()
  store.reserve(pubId, 200000)
  await store.record({ id: pubId, title: 'Open Harbor', public: true, seconds: 40, prompt: 'private prompt', createdAt: '2026-12-25T00:00:00.000Z' }, mp3(40))
  store.reserve(privId, 200000)
  await store.record({ id: privId, title: 'Locked Vault', public: false, seconds: 30, prompt: 'secret', createdAt: '2026-12-25T00:01:00.000Z' }, mp3(30))

  const server = station({ ...config, RADIO_DATA_DIR: dir }, () => new Response(null, { status: 403 }))
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port

  // Unauthenticated reads are denied.
  assert.equal((await fetch(base + '/stats')).status, 404)
  assert.equal((await fetch(base + '/songs/' + pubId + '/stats')).status, 404)
  assert.equal((await fetch(base + '/stats', { headers: { 'X-Radio-Session': 'stale' } })).status, 401)

  // Cross-origin, invalid ID, non-JSON, malformed JSON, oversized body and private song POSTs are rejected.
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: randomUUID(), view: true })
  })).status, 403)
  assert.equal((await fetch(base + '/s/not-a-uuid/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: randomUUID(), view: true })
  })).status, 404)
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'text/plain' },
    body: '{}'
  })).status, 415)
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: '{bad json'
  })).status, 400)
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: randomUUID(), pad: 'a'.repeat(1100) })
  })).status, 413)
  assert.equal((await fetch(base + '/s/' + privId + '/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: randomUUID(), view: true })
  })).status, 404)

  // Unlock as owner.
  const login = await fetch(base + '/unlock', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ password, remember: false })
  })
  assert.equal(login.status, 200)
  const ownerCookie = login.headers.get('set-cookie').split(';')[0]
  const ownerSession = (await login.json()).session

  // Signed-in owner visits and plays public link (only cookie present, no X-Radio-Session, matching browser behavior).
  const ownerVisit = randomUUID()
  assert.equal((await fetch(base + '/s/' + pubId, { headers: { Cookie: ownerCookie } })).status, 200)
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, Cookie: ownerCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: ownerVisit, view: true, start: true, played: 25, heard: 25, priorPlayed: 0, priorHeard: 0 })
  })).status, 204)

  // Private song still 404s on /s/:id and /s/:id/lyrics even when owner cookie is sent.
  assert.equal((await fetch(base + '/s/' + privId, { headers: { Cookie: ownerCookie } })).status, 404)
  assert.equal((await fetch(base + '/s/' + privId + '/lyrics', { headers: { Cookie: ownerCookie } })).status, 404)

  // Verify owner visit produced zero counts.
  const afterOwner = await (await fetch(base + '/songs/' + pubId + '/stats', { headers: { Cookie: ownerCookie } })).json()
  assert.equal(afterOwner.views, 0)
  assert.equal(afterOwner.starts, 0)
  assert.equal(afterOwner.playedSeconds, 0)
  assert.equal(existsSync(join(dir, 'public-stats.json')), false)

  // Real guest visits and plays the public song (including charset in Content-Type).
  const guestVisit = randomUUID()
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ visit: guestVisit, view: true, played: 0, heard: 0 })
  })).status, 204)
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: guestVisit, start: true, played: 38.5, heard: 38.5, priorPlayed: 0, priorHeard: 0, ended: true })
  })).status, 204)

  // Verify owner can read full report and single-song summary without leaking prompts.
  const report = await (await fetch(base + '/stats', { headers: { Cookie: ownerCookie } })).json()
  assert.equal(report.storage, 'public-stats.json')
  assert.equal(report.totals.views, 1)
  assert.equal(report.totals.starts, 1)
  assert.equal(report.totals.playedSeconds, 38.5)
  assert.equal(report.totals.completed, 1)
  assert.equal(report.songs.length, 1)
  assert.equal(report.songs[0].id, pubId)
  assert.equal(report.songs[0].title, 'Open Harbor')
  assert.equal(JSON.stringify(report).includes('private prompt'), false)

  // Make song private: new guest /listen is blocked, but owner can still inspect historical stats.
  assert.equal((await fetch(base + '/share', {
    method: 'POST',
    headers: { Origin: base, Cookie: ownerCookie, 'X-Radio-Session': ownerSession, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: pubId, public: false })
  })).status, 200)
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: randomUUID(), view: true, played: 0, heard: 0 })
  })).status, 404)
  const historic = await (await fetch(base + '/stats', { headers: { Cookie: ownerCookie } })).json()
  assert.equal(historic.songs.length, 1)
  assert.equal(historic.songs[0].public, false)
  assert.equal(historic.songs[0].views, 1)

  // Lock owner session: revoked cookie can no longer read /stats and is no longer treated as owner.
  assert.equal((await fetch(base + '/lock', {
    method: 'POST',
    headers: { Origin: base, Cookie: ownerCookie, 'Content-Type': 'application/json' },
    body: '{}'
  })).status, 200)
  assert.equal((await fetch(base + '/stats', { headers: { Cookie: ownerCookie } })).status, 404)
  store.update(pubId, { public: true })
  assert.equal((await fetch(base + '/s/' + pubId + '/listen', {
    method: 'POST',
    headers: { Origin: base, Cookie: ownerCookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visit: randomUUID(), view: true, played: 0, heard: 0 })
  })).status, 204)
  assert.equal(publicStats(dir).read().songs[pubId].views, 2)
})

function mockBrowserEnv() {
  const listeners = new Map()
  const on = target => (name, fn, opts) => {
    const list = listeners.get(target + ':' + name) || []
    list.push({ fn, once: Boolean(opts?.once) })
    listeners.set(target + ':' + name, list)
  }
  const emit = (target, name) => {
    const list = listeners.get(target + ':' + name) || []
    const remaining = []
    for (const item of list) {
      item.fn()
      if (!item.once) remaining.push(item)
    }
    listeners.set(target + ':' + name, remaining)
  }
  let ranges = []
  const audio = {
    currentTime: 0,
    paused: true,
    ended: false,
    seeking: false,
    error: null,
    readyState: 4,
    played: {
      get length() { return ranges.length },
      start: i => ranges[i][0],
      end: i => ranges[i][1]
    },
    addEventListener: on('audio'),
    setRanges: next => { ranges = next }
  }
  const doc = { prerendering: false, hidden: false, addEventListener: on('doc') }
  const win = { addEventListener: on('win') }
  return { audio, doc, win, emit }
}

test('sharedTracker defers prerender, retries failed views/starts with backoff, clamps monotonic playback and dedupes pause+ended', async () => {
  const { audio, doc, win, emit } = mockBrowserEnv()
  doc.prerendering = true
  let clock = 1000
  const sent = []
  const responses = [
    { ok: false, status: 503 }, // view fails transiently
    { ok: true, status: 204 },  // retry carries view+start
    { ok: true, status: 204 },  // checkpoint
    { ok: true, status: 204 },  // hide
    { ok: true, status: 204 }   // ended
  ]
  const visitId = randomUUID()
  const send = async (url, payload, keepalive) => {
    sent.push({ url, payload, keepalive })
    return responses.shift() || { ok: true, status: 204 }
  }

  sharedTracker(audio, '/s/abc/listen', { doc, win, now: () => clock, send, uuid: () => visitId })
  // Prerendering defers the initial view beacon.
  assert.equal(sent.length, 0)
  doc.prerendering = false
  emit('doc', 'prerenderingchange')
  await Promise.resolve()
  assert.equal(sent.length, 1)
  assert.deepEqual(sent[0], {
    url: '/s/abc/listen',
    payload: { visit: visitId, view: true, played: 0, heard: 0, priorPlayed: 0, priorHeard: 0 },
    keepalive: false
  })

  // Immediate timeupdate during 2s backoff is suppressed (prevents retry storms).
  audio.paused = false
  emit('audio', 'play')
  audio.currentTime = 0.5
  audio.setRanges([[0, 0.5]])
  emit('audio', 'timeupdate')
  await Promise.resolve()
  assert.equal(sent.length, 1)

  // After backoff expires, next update retries BOTH view:true and start:true.
  clock += 2500
  audio.currentTime = 1.5
  audio.setRanges([[0, 1.5]])
  emit('audio', 'timeupdate')
  await Promise.resolve()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].payload.view, true)
  assert.equal(sent[1].payload.start, true)
  assert.equal(sent[1].payload.played, 1.5)

  // Non-monotonic audio.played shrinkage (browser buffer reclaim) never lowers heard/played below sent values.
  audio.setRanges([[0, 0.2]])
  audio.seeking = true
  emit('audio', 'seeking')
  audio.currentTime = 40
  audio.seeking = false
  emit('audio', 'seeked')
  emit('audio', 'timeupdate')
  await Promise.resolve()
  assert.equal(sent.length, 2)

  // Playing 16 more seconds triggers the 15s checkpoint without re-sending view or start.
  audio.setRanges([[0, 1.5], [40, 56]])
  audio.currentTime = 56
  emit('audio', 'timeupdate')
  await Promise.resolve()
  assert.equal(sent.length, 3)
  assert.equal(sent[2].payload.view, undefined)
  assert.equal(sent[2].payload.start, undefined)
  assert.equal(sent[2].payload.played, 17.5)
  assert.equal(sent[2].payload.priorPlayed, 1.5)

  // Hiding tab flushes remaining playback with keepalive:true; immediate pagehide with no new delta does not duplicate.
  audio.setRanges([[0, 1.5], [40, 60]])
  audio.currentTime = 60
  doc.hidden = true
  emit('doc', 'visibilitychange')
  emit('win', 'pagehide')
  await Promise.resolve()
  assert.equal(sent.length, 4)
  assert.equal(sent[3].keepalive, true)
  assert.equal(sent[3].payload.played, 21.5)

  // Browser fires pause (with audio.ended=true) right before ended: sends ONE ended POST, not two.
  audio.paused = true
  audio.ended = true
  emit('audio', 'pause')
  emit('audio', 'ended')
  await Promise.resolve()
  assert.equal(sent.length, 5)
  assert.equal(sent[4].payload.ended, true)
})

test('sharedTracker serializes in-flight calls, stops on terminal 404, and preserves background Repeat One time', async () => {
  const { audio, doc, win, emit } = mockBrowserEnv()
  const sent = []
  let resolveFirst
  const send = (url, payload, keepalive) => {
    sent.push({ url, payload, keepalive })
    if (sent.length === 1) return new Promise(r => { resolveFirst = r })
    if (sent.length === 3) return Promise.resolve({ ok: false, status: 404 })
    return Promise.resolve({ ok: true, status: 204 })
  }

  sharedTracker(audio, '/s/abc/listen', { doc, win, send })
  assert.equal(sent.length, 1)

  // Rapid timeupdates while initial POST is still in flight do not pile up concurrent requests.
  audio.paused = false
  emit('audio', 'play')
  audio.currentTime = 0.5
  audio.setRanges([[0, 0.5]])
  emit('audio', 'timeupdate')
  audio.currentTime = 1.0
  audio.setRanges([[0, 1.0]])
  emit('audio', 'timeupdate')
  assert.equal(sent.length, 1)

  resolveFirst({ ok: true, status: 204 })
  await Promise.resolve()
  await Promise.resolve()

  // Simulate background playthrough to 30s (timeupdate throttled), then foreground Repeat One wrap to 0 -> 2s -> 4s.
  audio.setRanges([[0, 30]])
  audio.currentTime = 30
  emit('audio', 'timeupdate')
  await Promise.resolve()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].payload.played, 30)

  // Wrap to 0 and advance by 2s on repeat pass: elapsed carries forward from 30s -> 32s!
  audio.currentTime = 0
  emit('audio', 'timeupdate')
  audio.currentTime = 2
  emit('audio', 'timeupdate')
  audio.paused = true
  emit('audio', 'pause')
  await Promise.resolve()
  assert.equal(sent.length, 3)
  assert.equal(sent[2].payload.played, 32)
  assert.equal(sent[2].payload.heard, 30)

  // 3rd request returned 404 (made private): tracker stops permanently and never sends again.
  audio.paused = false
  audio.currentTime = 20
  emit('audio', 'pause')
  await Promise.resolve()
  assert.equal(sent.length, 3)
})

test('readPublicStats CLI helper unlocks, fetches stats and always locks session even on error', async () => {
  const calls = []
  const songId = randomUUID()
  const mock = async (url, options) => {
    const path = new URL(url).pathname
    calls.push({ path, method: options.method, cookie: options.headers.cookie, session: options.headers['x-radio-session'] })
    if (path === '/unlock') {
      return new Response(JSON.stringify({ session: 'sess1' }), {
        status: 200,
        headers: { 'set-cookie': '__Host-radio=tok; Path=/; HttpOnly' }
      })
    }
    if (path === '/stats') return Response.json({ storage: 'public-stats.json', totals: { views: 2 }, songs: [] })
    if (path === '/songs/' + songId + '/stats') return Response.json({ id: songId, views: 2, starts: 1, playedSeconds: 45 })
    if (path === '/lock') return Response.json({ session: null })
    return new Response(null, { status: 404 })
  }

  const all = await readPublicStats(undefined, password, mock)
  assert.equal(all.totals.views, 2)
  assert.deepEqual(calls.map(c => c.path), ['/unlock', '/stats', '/lock'])
  assert.equal(calls[1].cookie, '__Host-radio=tok')
  assert.equal(calls[1].session, 'sess1')

  calls.length = 0
  const one = await readPublicStats(songId, password, mock)
  assert.equal(one.id, songId)
  assert.deepEqual(calls.map(c => c.path), ['/unlock', '/songs/' + songId + '/stats', '/lock'])

  // Error during /stats still invokes /lock in finally.
  calls.length = 0
  await assert.rejects(() => readPublicStats(randomUUID(), password, mock))
  assert.deepEqual(calls.map(c => c.path), ['/unlock', calls[1].path, '/lock'])
})

test('public/stats.js formats durations, rates and sorts active songs first', () => {
  assert.equal(formatPlayed(0), '0s')
  assert.equal(formatPlayed(0.4), '<1s')
  assert.equal(formatPlayed(45.2), '45s')
  assert.equal(formatPlayed(60), '1m')
  assert.equal(formatPlayed(125), '2m 5s')
  assert.equal(formatPlayed(3660), '1h 01m')
  assert.equal(formatTrackLength(185), '3:05')
  assert.equal(formatTrackLength(0), '')
  assert.equal(formatRate(0.667), '67%')
  assert.equal(formatRate(0), '0%')
  const ordered = sortStats([
    { id: 'zero-old', views: 0, starts: 0, playedSeconds: 0, createdAt: '2026-12-20T00:00:00Z' },
    { id: 'few', views: 2, starts: 1, playedSeconds: 30, createdAt: '2026-12-21T00:00:00Z' },
    { id: 'many', views: 9, starts: 5, playedSeconds: 400, createdAt: '2026-12-19T00:00:00Z' },
    { id: 'zero-new', views: 0, starts: 0, playedSeconds: 0, createdAt: '2026-12-24T00:00:00Z' }
  ])
  assert.deepEqual(ordered.map(s => s.id), ['many', 'few', 'zero-new', 'zero-old'])
})

test('station serves /stats.js asset cleanly', { skip: !process.env.CI }, async t => {
  const dir = tempDir(t, 'stats-asset-')
  const server = station({ ...config, RADIO_DATA_DIR: dir }, () => new Response(null, { status: 403 }))
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const res = await fetch(base + '/stats.js')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/javascript/)
  assert.match(await res.text(), /publicStatsView/)
})
