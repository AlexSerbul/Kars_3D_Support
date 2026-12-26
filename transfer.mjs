// Requests can sit in the browser's per-origin queue while other assets
// make progress. Bound stalls separately from a genuinely busy cold start.
const idle=25000
let progress=0
export async function bounded(work){
 const started=performance.now(),controller=new AbortController(),signal=controller.signal
 let last=started,receiving=false,timer
 const touch=()=>{receiving=true;progress=last=performance.now()}
 const failed=new Promise((_,reject)=>{
  function check(){
   const now=performance.now()
   const left=Math.min(started+120000,Math.max(last,receiving?0:progress)+idle)-now
   if(left>0){timer=setTimeout(check,left);return}
   controller.abort(new DOMException('Asset transfer stalled','TimeoutError'))
   reject(signal.reason)
  }
  timer=setTimeout(check,idle)
 })
 try{return await Promise.race([work(signal,touch),failed])}
 finally{clearTimeout(timer)}
}
export async function download(path,signal,touch,limit){
 const url=globalThis.foundry?.utils?.getRoute?.(path)??path
 for(let attempt=0;;attempt++){
  let response
  try{
   response=await fetch(url,{mode:'same-origin',redirect:'error',signal,cache:attempt?'reload':'default'})
   if(!response.ok)throw Error('HTTP '+response.status)
   touch()
   if(Number(response.headers.get('Content-Length'))>limit){await response.body?.cancel();throw RangeError('Large asset')}
   const reader=response.body.getReader(),chunks=[]
   let size=0
   for(;;){
    const {done,value}=await reader.read()
    if(done)break
    touch()
    size+=value.byteLength
    if(size>limit){await reader.cancel();throw RangeError('Large asset')}
    chunks.push(value)
   }
   if(!size)throw Error('Empty asset')
   return new Blob(chunks,{type:response.headers.get('Content-Type')??''})
  }catch(error){
   if(signal.aborted||attempt||error instanceof RangeError||
      response&&!response.ok&&response.status<500&&![408,429].includes(response.status))throw error
   await response?.body?.cancel().catch(()=>{})
   await new Promise(resolve=>setTimeout(resolve,600))
  }
 }
}
