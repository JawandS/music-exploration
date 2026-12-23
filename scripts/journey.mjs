// Exercise the actual UI on loopback. No credentials or provider traffic.
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {station} from '../server.js'
import {library} from '../library.js'
import {recording} from './recording.mjs'

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core')
const dir=await mkdtemp(join(tmpdir(),'radio-test-'))
const frames=await mkdtemp(join(tmpdir(),'radio-frames-'))
console.log('Private frames in',frames)
const password=randomUUID()
const store=library(dir)
const server=station({RADIO_PASSWORD:password,ELEVENLABS_API_KEY:'mock',OPENAI_API_KEY:'mock',RADIO_DATA_DIR:dir},
  async()=>Response.json({character_count:1,character_limit:12501}))
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
async function save(id,title) {
  store.reserve(id,200000)
  await store.record({id,title,prompt:'Dreamy jazz',seconds:20,createdAt:new Date().toISOString(),cover:false},recording())
}
const first=randomUUID()
async function journey(width,colorScheme) {
  const height=width===320 ? 640 : width===430 ? 932 : 844
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,colorScheme,hasTouch:true,isMobile:width<600})
  page.setDefaultTimeout(6000)
  const origin='http://127.0.0.1:'+server.address().port
  const errors=[],posts=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',async route=>{
    const request=route.request()
    const url=new URL(request.url())
    if (url.origin!==origin) return route.abort()
    if (url.pathname==='/song') {
      const body=request.postDataJSON()
      posts.push(body)
      await save(body.requestId,'Golden Afternoon')
      return route.fulfill({status:202,json:{requestId:body.requestId}})
    }
    if (url.pathname.startsWith('/jobs/')) return route.fulfill({json:store.get(url.pathname.slice(6))})
    if (url.pathname==='/radio') return route.abort()
    return route.continue()
  })
  const tap=selector=>page.tap(selector)
  const button=name=>page.getByRole('button',{name,exact:true})
  const shot=async label=>{
    const issues=await page.evaluate(()=>{
      const scope=document.querySelector('dialog[open]') || document
      const issues=[]
      for (const el of scope.querySelectorAll('.pane,button,input,textarea,select,li,dialog,#sheetBody')) {
        if (!el.getClientRects().length) continue
        const box=el.getBoundingClientRect()
        if (box.left<-.5 || box.right>innerWidth+.5 || (el.matches('button') && (box.width<43.9 || box.height<43.9)) ||
          (el.matches('li,dialog,.pane,#sheetBody') && el.scrollWidth>el.clientWidth+1)) issues.push(el.id || el.className || el.tagName)
      }
      return issues
    })
    await page.screenshot({path:join(frames,width+'-'+colorScheme+'-'+label+'.png')})
    assert.deepEqual(issues,[],label+' clipped or small controls '+issues)
  }
  await page.goto(origin)
  await page.fill('#password',password)
  await button('Unlock').tap()
  await page.waitForSelector('#listen')
  await shot('idle')
  await button('Settings').tap()
  await shot('settings')
  await page.reload()
  await button('Settings').tap()
  await button('Back').tap()
  await button('Settings').tap()
  await button('Library').tap()
  await page.fill('#search','jazz')
  await page.waitForSelector('#saved-'+first)
  await shot('library')
  await tap('#saved-'+first+' .playSong')
  await tap('#return')
  await button('Pause').waitFor()
  await shot('playing')
  assert.equal(await button('Play').count(),0,'Competing Play during playback')
  await button('Pause').tap()
  await button('Settings').tap()
  assert.equal(await page.locator('#settings[role=dialog],dialog#settings').count(),0)
  const edges=await page.locator('#settings > :is(button,label,div):visible').evaluateAll(nodes=>nodes.map(node=>{
    const range=document.createRange()
    range.selectNodeContents([...node.childNodes].find(n=>n.nodeType===3 && n.textContent.trim()))
    return [node.firstElementChild.getBoundingClientRect().left,range.getBoundingClientRect().left]
  }))
  assert(edges.length>=6)
  assert(edges.every(pair=>pair.every((x,i)=>Math.abs(x-edges[0][i])<1)),JSON.stringify(edges))
  await page.getByRole('switch',{name:'Saved songs only'}).tap()
  await button('Library').tap()
  assert.equal(await page.inputValue('#search'),'jazz')
  await button('Filter songs').tap()
  await page.goBack()
  await page.waitForFunction(()=>document.activeElement.id==='filters')
  await page.goBack()
  await page.waitForFunction(()=>document.activeElement.id==='libraryTab')
  await button('Playback log').tap()
  await button('Start log').tap()
  await button('Back').tap()
  await button('Sign out').tap()
  await button('Cancel').tap()
  await page.waitForFunction(()=>document.activeElement.id==='access')
  await button('Back').tap()
  await page.fill('#prompt','Quiet brass')
  await button('Create song').tap()
  await page.getByRole('dialog',{name:'Create song'}).waitFor()
  assert.equal(await page.inputValue('#description'),'Quiet brass')
  assert.equal(await page.getByRole('dialog').getByRole('button',{name:/^(Build|Apply|Start radio)$/}).count(),0)
  await shot('create')
  await page.fill('#description','Night train')
  await tap('#soundChoices summary')
  await button('Heavy').tap()
  await button('Slow').tap()
  await button('Close').tap()
  assert.equal(await page.inputValue('#prompt'),'Quiet brass')
  await button('Create song').tap()
  assert.equal(await page.inputValue('#description'),'Night train')
  await page.setViewportSize({width,height:390})
  await page.focus('#description')
  await shot('keyboard')
  const box=await button('Generate').boundingBox()
  assert(box.y+box.height<=390)
  await page.setViewportSize({width,height})
  await button('Generate').tap()
  await page.waitForSelector('ol li')
  const pending=await page.locator('ol li').boundingBox()
  await shot('pending')
  const ready=page.getByRole('button',{name:/^Play now .*Golden Afternoon/})
  await ready.waitFor()
  const visible=await ready.boundingBox()
  assert(visible.y>=0 && visible.y+visible.height<=height,'Recovery requires scrolling '+JSON.stringify(visible))
  assert.deepEqual(await page.locator('ol li').boundingBox(),pending,'Ready row moved')
  assert(await ready.evaluate(el=>{
    const rect=el.getBoundingClientRect()
    return document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)===el
  }))
  await shot('recovery')
  await ready.tap()
  await button('Pause').waitFor()
  assert.equal(await page.textContent('#title'),'Golden Afternoon')
  assert.equal(posts.length,1)
  assert.equal(posts[0].prompt,'Night train')
  assert.deepEqual(posts[0].choices,{bass:'heavy',pace:'slow'})
  assert.deepEqual(errors,[])
  console.log(width,colorScheme,'passed')
  await page.close()
}

try {
  await save(first,'On the Last Train Through the Mountains')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  for (const width of [390,320,430,1280]) {
    await Promise.all(['light','dark'].map(theme=>journey(width,theme)))
  }
} finally {
  await browser.close()
  server.close()
  await rm(dir,{recursive:true,force:true})
}
