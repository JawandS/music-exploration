import {existsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// One mounted volume, one writer. A successful rename precedes every paid
// boundary. Keep no cookie, API key or client-supplied preview token here.
export function journal(root,store) {
  const file=join(root,'.requests.json')
  let data
  const read=()=>{
    if (!data) {
      if (!store.available()) throw Error('Storage unavailable')
      data=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{rows:[],rate:[]}
    }
    return data
  }
  const recent=row=>!row.finished || row.finished>Date.now()-86400000
  function save(rows,rate=read().rate) {
    const next={rows:rows.filter(recent),rate:rate.filter(t=>t>Date.now()-3600000)}
    writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600,flush:true})
    renameSync(file+'.tmp',file)
    data=next
  }
  const rows=()=>read().rows.filter(recent)
  const pending=()=>rows().filter(r=>!r.finished)
  const find=id=>rows().find(r=>r.id===id)
  function replace(id,fields) {
    save(rows().map(r=>r.id===id ? {...r,...fields} : r))
  }
  function finish(id,failure) {
    save(rows().map(r=>r.id===id ? {id,finished:Date.now(),hidden:r.hidden,failure} : r))
  }
  return {pending,rows,find,replace,finish,
    capacity(count=1) {return read().rate.filter(t=>t>Date.now()-3600000).length+count<=12},
    count() {save(rows(),[...read().rate,Date.now()])},
    accept(input) {
      save([...rows(),{id:input.requestId,stage:'queued',input}],[...read().rate,Date.now()])
    }}
}
