import {propGeometry} from './environment.mjs'
import {structuralWeather} from './scene.mjs'
import {roomAt} from './rooms.mjs'
import {sight} from './spatial.mjs'
import {discover,apertures} from './exploration.mjs'

// Restrict door changes to the swept bounds of every eye-to-sample ray.
function between(o,a,b){
 if(o.x+o.radius<Math.min(a.x-a.radius,b.x-b.radius)||o.x-o.radius>Math.max(a.x+a.radius,b.x+b.radius))return false
 if(o.z+o.radius<Math.min(a.z-a.radius,b.z-b.radius)||o.z-o.radius>Math.max(a.z+a.radius,b.z+b.radius))return false
 return o.y+o.height>=Math.min(a.y,b.y)&&o.y<=Math.max(a.y+a.height,b.y+b.height)
}
export function leavesOnly(a,b){
 if(!a||a.doors.length!==b.doors.length)return false
 const omit=({revision,doors,weather,...rest})=>JSON.stringify({...rest,weather:structuralWeather(weather),doors:doors.map(({open,...leaf})=>leaf)})
 return omit(a)===omit(b)
}
// Only reject an unambiguous cylinder strictly inside a non-bright room.
// A boundary, vertical overlap, moving receiver or unknown space keeps
// its ordinary rays. The final per-observer policy remains authoritative.
export function interior(map,p,group=roomAt(map,p)){
 if(!group||!Number.isFinite(p.radius)||!Number.isFinite(p.height))return
 let result
 for(const r of map.rooms){
  if(r.orphan||p.y>=r.top||p.y+p.height<=r.y)continue
  let a=r.points.at(-1),hit=false
  for(const b of r.points){
   const x=b.x-a.x,z=b.y-a.y
   const t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.y)*z)/(x*x+z*z||1)))
   if((p.x-a.x-t*x)**2+(p.z-a.y-t*z)**2<=(p.radius+.001)**2)return
   if((a.y>p.z)!==(b.y>p.z)&&p.x<a.x+(p.z-a.y)*x/z)hit=!hit
   a=b
  }
  if(hit){
   if(result||r.group!==group||p.y<r.y||p.y+p.height>=r.top)return
   result=group
  }
 }
 return result
}
export function queries(map,clear){
 const cache=new Map(),rooms=new Map(),receivers=new Map()
 let portals
 const same=(p,q)=>p.x===q.x&&p.y===q.y&&p.z===q.z&&p.radius===q.radius&&p.height===q.height
 function matches(a,b){
  if(a.length!==b.length||!same(a[0],b[0]))return false
  if(a.length===2)return a[1]===b[1]
  return a[2]===b[2]&&same(a[1],b[1])
 }
 const run=({bodies,own,pairs,count=5,counts,trail,route,gate})=>{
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
  // Share exact geometric results across accepted and superseded jobs.
  // Only the new request decides which reached samples enter memory.
  function checkpoint(id,p,n){
   const key=[id,p.x,p.y,p.z,p.radius,p.height,n].join('|')
   if(rooms.has(key)){reused++;return rooms.get(key)}
   const result=discover(map,p,clear,n,portals??=apertures(map))
   if(rooms.size>=512)rooms.delete(rooms.keys().next().value)
   rooms.set(key,result);computed++
   return result
  }
  const history=new Map(),eyeCounts={one:0,five:0}
  for(const id of own){
   const n=counts?.get(id)??count
   eyeCounts[n===1?'one':'five']++
   const samples=trail?.get(id)
   if(samples?.length){
    const seen=new Set()
    for(const item of samples)for(const room of checkpoint(id,item.point,item.count))seen.add(room)
    history.set(id,seen)
   }
   const a=bodies.get(id)
   discoveries.set(id,checkpoint(id,a,n))
  }
  const skip=new Set()
  if(gate){
   const bright=new Set(['outside'])
   for(const rooms of discoveries.values())for(const group of rooms)
    if(gate.policy?.[group]!=='hide')bright.add(group)
   for(const [id,p] of bodies){
    if(own.includes(id)||gate.moving.has(id))continue
    let entry=receivers.get(id)
    if(!entry||!same(entry.p,p)){
     entry={p,group:interior(map,p)}
     if(receivers.size>=4096)receivers.delete(receivers.keys().next().value)
     receivers.set(id,entry)
    }
    if(entry.group&&!bright.has(entry.group))skip.add(id)
   }
  }
  let skipped=0
  for(const [from,to] of pairs){
   if(skip.has(to)){skipped++;continue}
   const a=bodies.get(from),b=bodies.get(to)
   const key=from+':'+to,n=counts?.get(from)??count
   records.set(key,resolve(key,[a,b,n],()=>sight(a,b,clear.bundle?.(a,b)??clear,n)))
  }
  return {records,discoveries,history,eyeCounts,skipped,reused,computed,rays:(clear.rays??0)-initial}
 }
 run.doors=doors=>{
  const changed=doors.filter((d,i)=>d.open!==map.doors[i].open)
  map.doors=doors;rooms.clear();portals=null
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
 const stats={completed:0,skipped:0,acceptedMs:0,discardedMs:0,discardedRays:0,discardedComputed:0,one:0,five:0,rays:0,stale:0,reused:0,computed:0,worker:false,ms:0}
 function finish({seq,result}){
  function discard(){
   stats.stale++;stats.discardedRays+=result.rays??0
   stats.discardedMs+=result.workerMs??0;stats.discardedComputed+=result.computed??0
  }
  if(running?.seq!==seq)return discard()
  stats.ms=performance.now()-running.start
  if(seq===serial){
   done={key:running.key,result}
   stats.computeMs=result.workerMs??stats.ms;stats.completed++;stats.one+=result.eyeCounts?.one??0;stats.five+=result.eyeCounts?.five??0;stats.rays+=result.rays??0;stats.reused+=result.reused;stats.computed+=result.computed
   stats.acceptedMs+=stats.computeMs;stats.skipped+=result.skipped??0
   invalidate()
  }else discard()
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
 // Cancel transient requests without throwing away the worker's static
 // geometry during a same-scene GM edit. Serial checks drop late replies.
 function pause(){serial++;running=queued=done=null}
 return {stats,reset,pause,request(map,clear,key,input){
  if(map!==scene){
   const patch=leavesOnly(scene,map)
   running=queued=done=null;serial++;scene=map;local=queries(map,clear)
   if(!failed)try{
    worker??=makeWorker();worker.onmessage=e=>finish(e.data)
    worker.onerror=fallback;worker.onmessageerror=fallback
    worker.postMessage(patch?{doors:map.doors}:{map,props:propGeometry(map)});stats.worker=true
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
