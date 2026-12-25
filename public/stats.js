// Owner-only public song stats modal inside Settings. Never uses innerHTML
// for song titles or dynamic data. Clears DOM completely on station lock.

export function formatPlayed(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '0s'
  if (seconds < 1) return '<1s'
  const total = Math.round(seconds)
  if (total < 60) return total + 's'
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours) return hours + 'h ' + String(mins).padStart(2, '0') + 'm'
  return secs ? mins + 'm ' + secs + 's' : mins + 'm'
}

export function formatTrackLength(seconds) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return ''
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function formatRate(ratio) {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio) || ratio <= 0) return '0%'
  return Math.round(Math.min(1, ratio) * 100) + '%'
}

export function formatWhen(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(undefined, {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  }).format(date)
}

export function sortStats(songs) {
  return [...songs].sort((a, b) =>
    (b.views || 0) - (a.views || 0) ||
    (b.starts || 0) - (a.starts || 0) ||
    (b.playedSeconds || 0) - (a.playedSeconds || 0) ||
    (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
  )
}

const countFormat = new Intl.NumberFormat()
const plural = (n, word) => countFormat.format(n) + ' ' + word + (n === 1 ? '' : 's')

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function tile(label, value) {
  const box = el('div', 'statTile')
  box.append(el('strong', '', value), el('span', '', label))
  return box
}

function detailCell(label, value, wide = false) {
  const cell = el('div', wide ? 'statWide' : '')
  cell.append(el('dt', '', label), el('dd', '', value))
  return cell
}

function songRow(song) {
  const li = el('li', 'statItem')
  const active = (song.views || 0) > 0 || (song.starts || 0) > 0 || (song.playedSeconds || 0) > 0
  const top = el('span', 'statTop')
  top.append(el('b', 'statTitle', song.title))
  if (!song.public) top.append(el('span', 'statBadge', 'Private'))
  const dur = formatTrackLength(song.seconds)
  if (dur) top.append(el('span', 'statDur', dur))

  const lineText = active
    ? plural(song.views || 0, 'view') + ' · ' + plural(song.starts || 0, 'start') + ' · ' + formatPlayed(song.playedSeconds || 0)
    : 'No guest visits yet'
  const head = el('span', 'statHead')
  head.append(top, el('span', 'statLine', lineText))

  if (!active) {
    li.classList.add('statQuiet')
    li.append(head)
    return li
  }

  const details = el('details')
  const summary = el('summary', 'statSummary')
  summary.append(head)
  details.append(summary)

  const grid = el('dl', 'statGrid')
  grid.append(
    detailCell('Start rate', formatRate(song.startRate)),
    detailCell('Completed', countFormat.format(song.completed || 0) + ' (' + formatRate(song.completionRate) + ')'),
    detailCell('Avg play', formatPlayed(song.averagePlayedSeconds || 0)),
    detailCell('Longest', formatPlayed(song.maxPlayedSeconds || 0)),
    detailCell(
      'Milestones',
      '25% ' + countFormat.format(song.reached25 || 0) +
      ' · 50% ' + countFormat.format(song.reached50 || 0) +
      ' · 80% ' + countFormat.format(song.reached80 || 0) +
      ' · Done ' + countFormat.format(song.completed || 0),
      true
    )
  )
  const viewed = formatWhen(song.lastViewedAt)
  if (viewed) grid.append(detailCell('Last viewed', viewed))
  const played = formatWhen(song.lastPlayedAt)
  if (played) grid.append(detailCell('Last played', played))
  details.append(grid)
  li.append(details)
  return li
}

export function publicStatsView(request) {
  const $ = id => document.getElementById(id)
  let version = 0, controller = null, loading = false

  function setBusy(busy) {
    loading = busy
    const btn = $('refreshStats')
    if (!btn) return
    if (busy) btn.setAttribute('aria-busy', 'true')
    else btn.removeAttribute('aria-busy')
  }

  function render(data) {
    const totals = data?.totals || { views: 0, starts: 0, playedSeconds: 0 }
    const songs = sortStats(data?.songs || [])
    const totalsEl = $('statsTotals')
    if (songs.length) {
      totalsEl.replaceChildren(
        tile('Views', countFormat.format(totals.views || 0)),
        tile('Starts', countFormat.format(totals.starts || 0)),
        tile('Played', formatPlayed(totals.playedSeconds || 0))
      )
      totalsEl.hidden = false
      $('statsMeta').textContent = 'Guest visits only'
    } else {
      totalsEl.hidden = true
      totalsEl.replaceChildren()
      $('statsMeta').textContent = 'No public songs yet.'
    }
    $('statsList').replaceChildren(...songs.map(songRow))
  }

  async function load(fromRetry = false) {
    if (loading) return
    controller?.abort()
    controller = new AbortController()
    const ticket = ++version
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])
    setBusy(true)
    $('statsError').textContent = ''
    $('retryStats').hidden = true
    if (fromRetry) $('refreshStats').focus({ preventScroll: true })
    if (!$('statsList').children.length) $('statsMeta').textContent = 'Loading stats…'
    try {
      const data = await request('/stats', undefined, signal)
      if (ticket !== version) return
      if (!data) {
        if (!$('statsList').children.length) $('statsMeta').textContent = ''
        return
      }
      render(data)
    } catch {
      if (ticket !== version) return
      if (!$('statsList').children.length) $('statsMeta').textContent = ''
      $('statsError').textContent = 'Could not load public stats.'
      $('retryStats').hidden = false
      if (fromRetry) $('retryStats').focus({ preventScroll: true })
    } finally {
      if (ticket === version) {
        controller = null
        setBusy(false)
      }
    }
  }

  function cancel() {
    version++
    controller?.abort()
    controller = null
    setBusy(false)
  }

  function reset() {
    cancel()
    $('statsMeta').textContent = ''
    $('statsError').textContent = ''
    $('retryStats').hidden = true
    $('statsTotals').hidden = true
    $('statsTotals').replaceChildren()
    $('statsList').replaceChildren()
  }

  $('refreshStats').onclick = () => load(false)
  $('retryStats').onclick = () => load(true)

  return { load: () => load(false), cancel, reset }
}
