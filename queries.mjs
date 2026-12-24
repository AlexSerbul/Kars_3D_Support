import {observe} from './spatial.mjs'
import {discover} from './exploration.mjs'

// Restrict potential interveners to the swept bounds of every eye-to-sample ray.
function between(o,a,b){
 if(o.x+o.radius<Math.min(a.x-a.radius,b.x-b.radius)||o.x-o.radius>Math.max(a.x+a.radius,b.x+b.radius))return false
 if(o.z+o.radius<Math.min(a.z-a.radius,b.z-b.radius)||o.z-o.radius>Math.max(a.z+a.radius,b.z+b.radius))return false
 return o.y+o.height>=Math.min(a.y,b.y)&&o.y<=Math.max(a.y+a.height,b.y+b.height)
}
export function leavesOnly(a,b){
 if(!a||a.doors.length!==b.doors.length)return false
 const omit=({revision,doors,...rest})=>JSON.stringify({...rest,doors:doors.map(({open,...leaf})=>leaf)})
 return omit(a)===omit(b)
}
export function queries(map,clear){
 const cache=new Map()
 const same=(p,q)=>p.x===q.x&&p.y===q.y&&p.z===q.z&&p.radius===q.radius&&p.height===q.height
 function matches(a,b){
  if(a.length!==b.length||!same(a[0],b[0]))return false
  if(a.length===2)return a[1]===b[1]
  return a[3]===b[3]&&same(a[1],b[1])&&a[2].length===b[2].length&&a[2].every((v,i)=>same(v,b[2][i]))
 }
 const run=({bodies,own,pairs,count=5,counts,trail,route})=>{
  const initial=clear.rays??0
  if(route)return {path:clear.plan(...route),reused:0,computed:1,rays:0}
  const records=new Map(),discoveries=new Map()
  let reused=0,computed=0
  function resolve(key,inputs,fn){
   const prior=cache.get(key),signature=inputs
   if(prior&&matches(prior.signature,signature)){reused++;return prior.value}
   const value=fn()
   if(cache.size>=4096)cache.delete(cache.keys().next().value)
   cache.set(key,{signature,value});computed++
   return value
  }
  const history=new Map(),eyeCounts={one:0,five:0}
  for(const id of own){
   const n=counts?.get(id)??count
   eyeCounts[n===1?'one':'five']++
   const samples=trail?.get(id)
   if(samples?.length){
    const seen=new Set()
    for(const item of samples)for(const room of discover(map,item.point,clear,item.count))seen.add(room)
    history.set(id,seen)
   }
   const a=bodies.get(id)
   discoveries.set(id,resolve(id,[a,n],()=>discover(map,a,clear,n)))
  }
  for(const [from,to] of pairs){
   const a=bodies.get(from),b=bodies.get(to)
   const others=[]
   for(const [id,o] of bodies)if(id!==from&&id!==to&&between(o,a,b))others.push(o)
   const key=from+':'+to,n=counts?.get(from)??count
   records.set(key,resolve(key,[a,b,others,n],()=>observe(a,b,clear.bundle?.(a,b)??clear,others,n)))
  }
  return {records,discoveries,history,eyeCounts,reused,computed,rays:(clear.rays??0)-initial}
 }
 run.doors=doors=>{
  const changed=doors.filter((d,i)=>d.open!==map.doors[i].open)
  map.doors=doors
  for(const [key,item] of cache){
   if(!key.includes(':')){cache.delete(key);continue}
   const [a,b]=item.signature
   if(changed.some(d=>between({...d.hinge,height:d.height,radius:Math.hypot(d.closed.x-d.hinge.x,d.closed.z-d.hinge.z)},a,b)))cache.delete(key)
  }
 }
 return run
}

// One in-flight request plus the latest pending scene state. Never put an
// unbounded queue of camera or movement updates behind a slow query.
export function scheduler(invalidate,makeWorker=()=>new Worker(new URL('./spatial-worker.mjs',import.meta.url),{type:'module'})){
 let worker,scene,serial=0,running,queued,done,local,failed=false
 const stats={completed:0,one:0,five:0,rays:0,stale:0,reused:0,computed:0,worker:false,ms:0}
 function finish({seq,result}){
  if(running?.seq!==seq)return
  stats.ms=performance.now()-running.start
  if(seq===serial){
   done={key:running.key,result}
   stats.computeMs=result.workerMs??stats.ms;stats.completed++;stats.one+=result.eyeCounts?.one??0;stats.five+=result.eyeCounts?.five??0;stats.rays+=result.rays??0;stats.reused+=result.reused;stats.computed+=result.computed
   invalidate()
  }else stats.stale++
  running=null
  if(queued)send()
 }
 function fallback(){
  worker?.terminate();worker=null;failed=true;stats.worker=false
  if(running){queued??=running;running=null;send()}
 }
 function send(){
  running=queued;queued=null;running.start=performance.now()
  if(worker)worker.postMessage({seq:running.seq,input:running.input})
  else{
   const job=running
   queueMicrotask(()=>{if(job===running)finish({seq:job.seq,result:local(job.input)})})
  }
 }
 function reset(){
  worker?.terminate();worker=scene=running=queued=done=local=null;serial++;stats.worker=false
 }
 return {stats,reset,request(map,clear,key,input){
  if(map!==scene){
   const patch=leavesOnly(scene,map)
   running=queued=done=null;serial++;scene=map;local=queries(map,clear)
   if(!failed)try{
    worker??=makeWorker();worker.onmessage=e=>finish(e.data)
    worker.onerror=fallback;worker.onmessageerror=fallback
    worker.postMessage(patch?{doors:map.doors}:{map});stats.worker=true
   }catch{fallback()}
  }
  if(done?.key===key){
   if(queued||running&&running.seq===serial){serial++;queued=null}
   return done.result
  }
  if((queued??running)?.key!==key||(queued??running)?.seq!==serial){
   queued={seq:++serial,key,input};if(!running)send()
  }
  return null
 }}
}
