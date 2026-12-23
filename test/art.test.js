import test from 'node:test'
import assert from 'node:assert/strict'
import { gallery } from '../public/art.js'

test('art rotates separately from playback, pauses, and discards delayed loads on lock',async t=>{
  const elements = {'#artTitle':{},'#pin':{setAttribute(){}},'#art':{
    classList:{toggle(){},add(){}},replaceChildren(...items){this.lastElementChild=items.at(-1)},
    getAnimations(){return []}
  }}
  const motion = {matches:false}
  const timers = new Map()
  let decodes=0, release
  const environment = {
    document:{hidden:false,querySelector:key=>elements[key],getElementById:()=>null,
      createElement:()=>({getContext:()=>({drawImage(){}}),animate:()=>({}),remove(){}})},
    matchMedia:()=>motion,
    Image:class {
      decode(){
        decodes++
        return this.src.includes('later') ? new Promise(resolve=>release=resolve) : Promise.resolve()
      }
    }
  }
  for (const [key,value] of Object.entries(environment)) {
    globalThis[key] = value
    t.after(()=>{delete globalThis[key]})
  }
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{timers.set(fn,ms);return fn})
  t.mock.method(globalThis,'clearTimeout',fn=>timers.delete(fn))
  const list=['a','b','c'].map(id=>({id,title:id,cover:true}))
  const caption=()=>elements['#artTitle'].textContent
  const sleeve=gallery()
  await sleeve.update(null,[])
  assert.equal(timers.size,0)
  await sleeve.update(null,list.slice(0,1))
  assert.equal(timers.size,0)
  await sleeve.update(list[0],list)
  for(const title of ['b','c','a','b']){
    assert.deepEqual([...timers.values()],[15000])
    await [...timers.keys()][0]()
    assert.equal(caption(),'Art · '+title)
  }
  assert.equal(decodes,3)
  await sleeve.update({...list[0]})
  assert.equal(caption(),'Art · a')
  elements['#pin'].onclick()
  assert.equal(timers.size,0)
  elements['#pin'].onclick()
  sleeve.suspend()
  assert.equal(timers.size,0)
  sleeve.resume()
  motion.matches=true
  motion.onchange()
  assert.equal(timers.size,0)
  const pending=sleeve.update(null,[{id:'later',title:'Private',cover:true}])
  sleeve.clear()
  release()
  await pending
  assert.equal(caption(),'')
  assert.equal(elements['#art'].lastElementChild,undefined)
  assert.equal(timers.size,0)
})
