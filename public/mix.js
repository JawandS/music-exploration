import { fields, words } from './catalog.js'

export function enqueueManual(queue,track) {
  const duplicate=queue.findIndex(item=>item.auto && item.id===track.id)
  if (duplicate>=0) queue.splice(duplicate,1)
  queue.splice(queue.findLastIndex(item=>!item.auto)+1,0,track)
}

export function moveTrack(queue,from,to) {
  if (from<0 || from>=queue.length || to<0 || to>=queue.length || from===to) return false
  const [track]=queue.splice(from,1)
  queue.splice(to,0,track)
  // Moving past a suggestion accepts its place in the manual sequence.
  for (let i=0;i<=to;i++) delete queue[i].auto
  return true
}

export function createMix(random=Math.random) {
  const removed=new Set(), heard=new Set(), recent=new Map()
  function finish(id,fraction) {
    if (!id) return
    heard.add(id)
    recent.delete(id)
    recent.set(id,fraction<.25 ? -2 : fraction>=.7 ? 1 : 0)
    if (recent.size>10) recent.delete(recent.keys().next().value)
  }
  function picks(catalog,queue,active) {
    const excluded=new Set([active?.id,...removed,...heard,...queue.map(item=>item.id)])
    const affinity=new Map(),pool=[]
    for (const {song,index} of catalog.values()) {
      const tags=fields.flatMap(field=>index.tags[field].map(tag=>field+':'+words(tag)))
      const weight=(song.rating==='like'?2:song.rating==='dislike'?-2:0)+
        (song.id===active?.id?3:0)+(recent.get(song.id)||0)
      for (const tag of tags) affinity.set(tag,(affinity.get(tag)||0)+weight)
      if (song.rating!=='dislike' && song.available!==false && !excluded.has(song.id)) pool.push({song,tags})
    }
    for (const entry of pool) {
      const fit=entry.tags.reduce((sum,tag)=>sum+Math.max(-2,Math.min(3,affinity.get(tag))),0)
      entry.score=(entry.song.rating==='like'?10:0)+Math.max(-4,Math.min(4,fit))-
        (recent.has(entry.song.id)?3:0)+random()
    }
    return pool.sort((a,b)=>b.score-a.score).map(({song})=>song)
  }
  return {
    picks,finish,
    remove(id){if(id) removed.add(id)},
    restart(){heard.clear()},
    reset(){removed.clear(); heard.clear(); recent.clear()}
  }
}
