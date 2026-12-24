import {answerFit,evidence,period,answersFor} from './taste.js'
import {fitProfile,resolved} from './profile.js'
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
  const removed=new Set(), heard=new Set()
  let avoid=[], remaining=0, turn=0
  function finish(id) {
    if (id) heard.add(id)
  }
  function tagsOf(index) {
    return fields.flatMap(field=>index.tags[field].map(tag=>field+':'+words(tag)))
  }
  function picks(catalog,queue,active,state={},count=0,slot=period()) {
    state ??= {}
    const excluded=new Set([active?.id,...removed,...heard,...queue.map(item=>item.id)])
    const affinity=new Map(),pool=[]
    for (const {song,index} of catalog.values()) {
      const tags=tagsOf(index)
      const weight=(song.rating==='like'?2:song.rating==='dislike'?-2:0)+(song.id===active?.id?3:0)
      for (const tag of tags) affinity.set(tag,(affinity.get(tag)||0)+weight)
      if (song.rating!=='dislike' && song.available!==false && !excluded.has(song.id)) pool.push({song,tags})
    }
    for (const entry of pool) {
      const fit=entry.tags.reduce((sum,tag)=>sum+Math.max(-2,Math.min(3,affinity.get(tag))),0)
      const song=entry.song
      const genre=catalog.get(song.id).index.tags.genre[0]
      const legacy=answersFor(state,slot,genre)
      for(const {trait} of resolved(state,slot,genre)) delete legacy[trait]
      entry.score=(song.rating==='like'?22:0)+Math.max(-3,Math.min(3,fit))+
        fitProfile(song,catalog.get(song.id).index.tags,state,slot)+answerFit(song,legacy)+evidence(state.songs?.[song.id],slot)+random()
      entry.similar=remaining>0 && entry.tags.some(tag=>avoid.includes(tag))
    }
    pool.sort((a,b)=>Number(a.similar)-Number(b.similar) || b.score-a.score)
    const choices=[]
    for(let i=0;i<count && pool.length;i++) {
      const explore=++turn%4===0
      const at=explore ? pool.findIndex(({song,tags,similar})=>!similar && !song.rating &&
        !state.songs?.[song.id]?.heard && tags.every(tag=>!(affinity.get(tag)>0))) : -1
      const {song}=pool.splice(at<0?0:at,1)[0]
      choices.push(at>=0 ? {...song,discovery:true} : song)
      if (remaining>0) remaining--
    }
    return choices.concat(pool.map(({song})=>song))
  }
  return {
    picks,finish,
    remove(id){if(id) removed.add(id)},
    dismiss(id,index){
      if (!index || removed.has(id)) return false
      removed.add(id)
      avoid=tagsOf(index)
      remaining=3
      return true
    },
    accept(id){removed.delete(id)},
    restart(){heard.clear()},
    reset(){removed.clear(); heard.clear(); avoid=[]; remaining=turn=0}
  }
}
