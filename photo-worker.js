import { parentPort,workerData } from 'node:worker_threads'
import jpeg from 'jpeg-js'

const {width,height,data}=jpeg.decode(workerData,{
  maxResolutionInMP:1.1,maxMemoryUsageInMB:48,tolerantDecoding:false
})
if (width>1024 || height>1024) throw new Error('Oversized photo')
parentPort.postMessage(jpeg.encode({width,height,data},85).data)
