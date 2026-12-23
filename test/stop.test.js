import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'

test('direct node exits cleanly on intentional stop and reports startup failures', {skip:!process.env.CI,timeout:10000}, async t=>{
  const listener = createServer()
  listener.listen(0,'0.0.0.0')
  await once(listener,'listening')
  const port = listener.address().port
  const launch = () => spawn(process.execPath,['server.js'],{env:{PORT:String(port)},stdio:'ignore'})
  const conflict = launch()
  assert.equal((await once(conflict,'exit'))[0],1)
  await new Promise(resolve=>listener.close(resolve))
  const child = launch()
  t.after(()=>child.kill())
  const ended = once(child,'exit')
  for(let i=0;i<100;i++){
    if ((await fetch('http://127.0.0.1:'+port+'/health').catch(()=>null))?.ok) break
    if (i===99) assert.fail('Station failed to start')
    await wait(30)
  }
  child.kill('SIGTERM')
  assert.deepEqual(await ended,[0,null])
})
