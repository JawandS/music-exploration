// Real media elements, synthetic test tones and deliberately different sleeves.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import jpeg from 'jpeg-js'
import {recording} from './recording.mjs'
const before=process.argv[2]==='--before'
const root=before?resolve(process.argv[3]):fileURLToPath(new URL('../',import.meta.url))
const {station}=await import(join(root,'server.js'))
const {library}=await import(join(root,'library.js'))
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const browser=await chromium.launch()
const frames=await mkdtemp(join(tmpdir(),before?'first-before-':'first-after-'))
console.log('Frames',frames)
const sound=Buffer.alloc(44+8000*110)
recording().copy(sound,0,0,44)
sound.writeUInt32LE(sound.length-8,4)
sound.writeUInt32LE(sound.length-44,40)
for(let i=44;i<sound.length;i++) sound[i]=128+Math.round(Math.sin(i*.065)*(i%4000<1200?60:10))
const titles=['Orange Grove','Deep Ocean','Emerald Forest']
async function run(width,colorScheme) {
  const dir=await mkdtemp(join(tmpdir(),'first-'))
  const password=randomUUID(),ids=titles.map(()=>randomUUID()),store=library(dir)
  for(const [i,id] of ids.entries()){
    store.reserve(id,sound.length)
    await store.record({id,title:titles[i],prompt:'Soft jazz '+titles[i],createdAt:new Date(1774000000000-i*60000).toISOString(),
      seconds:110,public:false,cost:20,rating:i===0?'like':null},sound)
    const rgb=[[240,70,28],[10,62,245],[10,171,64]][i]
    await store.illustrate(id,()=>jpeg.encode({width:128,height:128,data:Buffer.from(Array(128*128).fill([...rgb,255]).flat())}).data)
  }
  const server=station({RADIO_DATA_DIR:dir,RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'fixture',OPENAI_API_KEY:'fixture'},
    async()=>Response.json({character_limit:5000,character_count:0}))
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  const page=await browser.newPage({viewport:{width,height:width===320?640:844},hasTouch:true,isMobile:width<800,colorScheme})
  page.setDefaultTimeout(8500)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const tap=s=>page.tap(s)
  const shot=name=>page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+name+'.png')})
  const row=i=>'#pickList li[data-id="'+ids[i]+'"]'
  const pick=i=>row(i)+' button'
  const playing=i=>page.waitForFunction(id=>player.currentSrc.endsWith('/'+id+'/audio') && !player.paused && player.currentTime>.15,ids[i])
  const color=i=>page.waitForFunction(channel=>{
    const ctx=document.querySelector('#wave').getContext('2d')
    const data=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data
    const sum=[0,0,0]
    for(let j=0;j<data.length;j+=400)for(let k=0;k<3;k++)sum[k]+=data[j+k]
    return sum[channel]>Math.max(...sum.filter((_,k)=>k!==channel))*1.2
  },i)
  try {
    await page.addInitScript(()=>{
      window.starts=0
      const A=window.Audio
      window.Audio=class extends A {
        constructor(...args){super(...args);if(!args.length)window.player=this}
        play(){
          if(this===player){
            window.starts++
            if(window.block){window.block=false;return Promise.reject(new DOMException('Blocked','NotAllowedError'))}
          }
          return super.play()
        }
      }
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.fill('#password',password)
    await tap('#login button')
    await page.waitForSelector('#playSleeve')
    await tap('#autoQueue')
    await shot('idle')
    await tap('#addQueue')
    if(colorScheme==='dark')await tap('#recent')
    await page.fill('#pickSearch','jazz')
    await shot('browse')
    assert.equal(await page.evaluate(()=>starts),0)
    await tap(pick(0))
    if(before) {
      await page.waitForTimeout(300)
      assert.equal(await page.evaluate(()=>starts),0)
    } else {
      await playing(0)
      assert(await page.isDisabled(pick(0)))
      const box=await page.locator(pick(0)).boundingBox()
      await page.touchscreen.tap(box.x+22,box.y+22)
      assert.equal(await page.evaluate(()=>starts),1)
      assert.equal(await page.inputValue('#pickSearch'),'jazz')
      assert.equal(await page.locator('ol li').count(),0)
    }
    await shot('added')
    await tap(pick(1))
    await shot('second')
    await tap('#close')
    if(before)await tap('#playSleeve')
    await playing(0)
    await color(0)
    await shot('playing')
    await page.waitForTimeout(300)
    await page.evaluate(()=>{player.currentTime=40})
    await page.waitForFunction(()=>player.currentTime>40.35)
    await page.waitForTimeout(350)
    await color(before?2:0)
    await shot('window')
    if(!before){
      await tap('#play')
      await tap('#addQueue')
      await tap(pick(2))
      await tap('#close')
      assert(await page.evaluate(()=>player.paused && starts===1))
      await color(0)
      await shot('paused')
      const handles=page.locator('#upnext .handle')
      await handles.first().press('ArrowDown')
      await color(0)
      await handles.first().press('ArrowDown')
      await page.evaluate(()=>{
        const hidden=flag=>{
          Object.defineProperty(document,'hidden',{value:flag,configurable:true})
          document.dispatchEvent(new Event('visibilitychange'))
        }
        hidden(true)
        hidden(false)
      })
      await color(0)
      assert(await page.evaluate(()=>player.paused))
      await tap('#play')
      await page.evaluate(()=>{player.currentTime=94})
      await page.waitForFunction(()=>player.currentTime>94.2)
      await color(0)
    }
    await tap('#skip')
    await playing(1)
    await color(2)
    await shot('next')
    if(!before){
      await page.evaluate(id=>{
        const decode=Image.prototype.decode
        Image.prototype.decode=async function(){
          await decode.call(this)
          if(this.src.includes(id))await new Promise(resolve=>window.release=resolve)
        }
      },ids[2])
      await tap('#skip')
      await playing(2)
      await page.waitForFunction(()=>!!window.release)
      await tap('#previous')
      await playing(1)
      await color(2)
      await page.evaluate(()=>window.release())
      await page.waitForTimeout(300)
      await color(2)
      assert((await page.getAttribute('#art img','src')).includes(ids[1]))
    }
    await page.reload()
    await page.waitForSelector('#playSleeve')
    await tap('#gear')
    await tap('#libraryTab')
    await tap('#saved-'+ids[2]+' .more')
    await tap('.enqueue')
    await playing(2)
    await tap('#return')
    await shot('library')
    if(!before) {
      await page.reload()
      await page.waitForSelector('#playSleeve')
      await tap('#autoQueue')
      await tap('#addQueue')
      await page.evaluate(()=>{window.block=true})
      await tap(pick(0))
      await page.waitForSelector(pick(0)+'[aria-label^="Retry"]')
      await shot('blocked')
      await tap(pick(0))
      await playing(0)
      assert.equal(await page.evaluate(()=>starts),2)
      await tap('#close')
      await page.waitForSelector('ol li:nth-child(2)')
      await tap('#autoQueue')
      await tap('#skip')
      await page.waitForSelector('#transport',{state:'hidden'})
      assert(await page.isHidden('#wave'))
      await shot('cleared')
    }
    assert.deepEqual(errors,[])
    console.log(width,colorScheme,'passed')
  } finally {await page.close();server.close();await rm(dir,{recursive:true,force:true})}
}
try {for (const w of [390,320,1280]) await Promise.all(['dark','light'].map(c=>run(w,c)))}
finally {await browser.close()}
