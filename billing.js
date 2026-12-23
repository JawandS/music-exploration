// Usage buckets have no reliable recording ID. Only estimate when a single
// matching API call can be isolated. Never infer a song price from account totals.
const endpoint = 'https://api.elevenlabs.io/v1/workspace/analytics/query/usage-by-product-over-time'
const retryDelays = [60_000, 180_000, 900_000]
const minute = 60_000

function windowFor(song) {
  const end = Date.parse(song.createdAt)
  // Older recordings only have a save time. Require billing near completion.
  const start = song.submittedAt ?? end - 15_000
  return {start:start-2000,end:end+2000}
}

export function matchUsage(data,song,songs) {
  const {columns,rows,column_units:units} = data
  const index = name => columns.indexOf(name)
  if (units[index('total_usage')] !== 'credits' || units[index('total_minutes')] !== 'min') return null
  if (!Array.isArray(rows) || columns.length !== new Set(columns).size) return null
  const entries = []
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== columns.length) return null
    const field = name => row[index(name)]
    if (field('product_type') !== 'Music') continue
    const calls = field('usage_count'), cost = field('total_usage')
    if (calls === 0 && cost === 0) continue
    if (calls !== 1 || !Number.isSafeInteger(cost) || cost <= 0) return null
    if (field('request_source') !== 'api' || field('model') !== 'music_v2_5') return null
    const minutes = field('total_minutes')
    if (!Number.isFinite(minutes) || Math.abs(minutes*60-song.seconds) > 0.01) return null
    entries.push({cost,time:Date.parse(field('timestamp'))})
  }
  if (entries.length !== 1) return null
  const {time,cost} = entries[0]
  const candidates = songs.filter(other=>{
    const {start,end} = windowFor(other)
    return time >= start && time <= end && other.seconds === song.seconds
  })
  return candidates.length === 1 && candidates[0].id === song.id ? {time,cost} : null
}

async function query(song,key,request) {
  const {start,end} = windowFor(song)
  const response = await request(endpoint,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(4000),
    headers:{'xi-api-key':key,'content-type':'application/json'},
    body:JSON.stringify({
      start_time:start-30_000, end_time:end+30_000, interval_seconds:1,
      group_by:['product_type','model','resource_id','request_source']
    })
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('Usage unavailable')
  }
  const chunks=[]
  let bytes=0
  for await (const chunk of response.body) {
    bytes+=chunk.length
    if (bytes>1_000_000) throw new Error('Usage response too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}

// Coalesce owner reads, check at most one recording per interval and persist
// the attempt budget. Library access stays available if analytics is offline.
export function accounting(store,key,request) {
  let running, nextQuery = 0
  async function reconcile(song) {
    const attempt = (song.costChecks || 0)+1
    const delay = retryDelays[attempt-1]
    // Reserve the attempt first. A crash must not reset the budget.
    store.update(song.id,{costCandidate:null,costChecks:attempt,costPending:Boolean(delay),
      costCheckAt:delay ? Date.now()+delay : null})
    let match
    try {
      const data = await query(song,key,request)
      match = matchUsage(data,song,store.list())
    } catch { /* A missing permission or delayed report is not evidence of zero cost. */ }
    // A different call may appear first while the recording's own charge lags.
    if (!match) return
    const candidate = match.time + '/' + match.cost
    if (song.costCandidate === candidate) {
      store.update(song.id,{cost:match.cost,estimated:true,costPending:false,costCheckAt:null})
    } else if (delay) store.update(song.id,{costCandidate:candidate})
  }

  return async function readLibrary() {
    let songs = store.list()
    const now = Date.now()
    const due = songs.find(song => song.cost === null && song.costPending !== false &&
      (song.costCheckAt ?? Date.parse(song.createdAt)+minute) <= now)
    if (!running && due && now >= nextQuery) {
      nextQuery = now+15_000
      running = reconcile(due).catch(()=>{}).finally(()=>{ running = null })
    }
    if (running) {
      await running
      songs = store.list()
    }
    return songs.map(song=>{
      if (song.cost !== null || song.costPending === false) return song
      const dueAt = song.costCheckAt ?? Date.parse(song.createdAt)+minute
      return {...song,costPending:true,checkAfter:Math.max(15000,dueAt-Date.now())}
    })
  }
}
