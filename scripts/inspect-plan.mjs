// Offline only. A saved structured response replaces OpenAI. The SDK's fetch
// is intercepted before network access and returns no audio.
import {readFileSync,writeFileSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {creative} from '../creative.js'
import {compose} from '../music.js'
import {titleFor} from '../library.js'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

export async function inspectPlan(prompt,response,seconds='dynamic') {
  const ai=creative('offline',async url=>{
    if (!url.endsWith('/responses')) throw Error()
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(response)}]}]})
  })
  const plan=await ai.refine(prompt,seconds)
  if (!titleFor(prompt,plan,[])) throw Error()
  let calls=0,music
  try {
    await compose(plan.brief,plan.seconds,'offline',async(url,opts)=>{
      calls++
      music={query:Object.fromEntries(new URL(url).searchParams),body:JSON.parse(opts.body)}
      return new Response(null,{status:400})
    },undefined,true,plan.recipe)
  } catch { /* The intercepted transport deliberately returns no recording. */ }
  if (calls!==1 || !isDeepStrictEqual(music,{query:{output_format:plan.recipe.format},body:plan.recipe.payload})) throw Error()
  return music
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [source,answer,target,seconds]=process.argv.slice(2)
    if (!target) throw Error()
    const music=await inspectPlan(readFileSync(source,'utf8').trim(),JSON.parse(readFileSync(answer,'utf8')),seconds?Number(seconds):'dynamic')
    writeFileSync(target,JSON.stringify(music,null,2),{flag:'wx',mode:0o600})
    console.log('Offline SDK request verified and saved. No external calls.')
  } catch {
    console.error('Check the private description, structured response and unused output path. Nothing submitted.')
    process.exitCode=1
  }
}
