// Read public song visit and playback stats with an owner session.
// The host is fixed so credentials cannot be redirected.
import { pathToFileURL } from 'node:url'
import { validId } from '../library.js'

const host = 'https://radio.jawand.dev'

export async function readPublicStats(songId, password, request = fetch) {
  if (!password || (songId !== undefined && !validId(songId))) throw Error('Invalid arguments')
  const headers = { origin: host, 'content-type': 'application/json' }
  const call = async (path, data) => {
    const response = await request(host + path, {
      method: data ? 'POST' : 'GET',
      headers: { ...headers },
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      body: data && JSON.stringify(data)
    })
    if (!response.ok) throw Error('Request failed')
    return response
  }
  const login = await call('/unlock', { password, remember: false })
  headers.cookie = login.headers.get('set-cookie').split(';')[0]
  try {
    headers['x-radio-session'] = (await login.json()).session
    const path = songId ? '/songs/' + songId + '/stats' : '/stats'
    return await (await call(path)).json()
  } finally {
    await call('/lock', {}).catch(() => {})
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [songId, ...rest] = process.argv.slice(2)
    if (rest.length || (songId !== undefined && !validId(songId))) {
      console.error('Usage: node --env-file=.env scripts/stats.mjs [SONG_UUID]')
      process.exitCode = 1
    } else {
      const result = await readPublicStats(songId, process.env.RADIO_PASSWORD)
      console.log(JSON.stringify(result, null, 2))
    }
  } catch {
    console.error('Could not read public stats. Check RADIO_PASSWORD, song ID and deployed revision.')
    process.exitCode = 1
  }
}
