import {sight,samples,evaluateSight,intersects} from './spatial.mjs'

export function sameRecipe(a,b){
 const withoutRevision=({revision,...data})=>JSON.stringify(data)
 return !!a&&!!b&&withoutRevision(a)===withoutRevision(b)
}

export const sameBody=(a,b)=>a===b||!!(a&&b&&a.x===b.x&&a.y===b.y&&a.z===b.z&&a.radius===b.radius&&a.height===b.height)

// t along a sight ray, u along one movement segment. Clip the unit
// square to overlapping heights, then minimize horizontal clearance
// on its edges and at the only possible interior minimum.
export function swept(a,b,p,q){
 if(!p||!q||sameBody(p,q))return intersects(a,b,p??q)
 const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z
 const mx=p.x-q.x,my=p.y-q.y,mz=p.z-q.z,dr=q.radius-p.radius
 const x=a.x-p.x,y=a.y-p.y,z=a.z-p.z,r=p.radius+1e-6
 let poly=[[0,0],[1,0],[1,1],[0,1]]
 for(const [A,B,C] of [[dy,my,y],[-dy,q.height-p.height-my,p.height-y]]){
  const next=[]
  let [t,u]=poly.at(-1),h=A*t+B*u+C
  for(const [v,w] of poly){
   const k=A*v+B*w+C
   if((h<0)!==(k<0))next.push([t+(v-t)*h/(h-k),u+(w-u)*h/(h-k)])
   if(k>=0)next.push([v,w])
   t=v;u=w;h=k
  }
  if(!next.length)return false
  poly=next
 }
 const A=dx*dx+dz*dz,B=mx*mx+mz*mz-dr*dr,C=dx*mx+dz*mz
 const D=x*dx+z*dz,E=x*mx+z*mz-r*dr
 const hit=(t,u)=>(x+dx*t+mx*u)**2+(z+dz*t+mz*u)**2<=(r+dr*u)**2
 const det=A*B-C*C
 if(det>0){
  const t=(C*E-B*D)/det,u=(C*D-A*E)/det,h=y+dy*t+my*u
  if(t>=0&&t<=1&&u>=0&&u<=1&&h>=0&&h<=p.height+(q.height-p.height)*u&&hit(t,u))return true
 }
 let [t,u]=poly.at(-1)
 for(const [v,w] of poly){
  if(hit(v,w))return true
  const i=v-t,j=w-u,k=A*i*i+B*j*j+2*C*i*j
  if(k>0){
   const s=-((A*t+C*u+D)*i+(B*u+C*t+E)*j)/k
   if(s>0&&s<1&&hit(t+s*i,u+s*j))return true
  }
  t=v;u=w
 }
 return false
}

function nearby(a,b,p,q=p){
 const r=Math.max(p.radius,q.radius)+1e-6
 for(const axis of ['x','z']){
  if(Math.max(p[axis],q[axis])+r<Math.min(a[axis],b[axis]-b.radius)||
     Math.min(p[axis],q[axis])-r>Math.max(a[axis],b[axis]+b.radius))return false
 }
 return Math.max(p.y+p.height,q.y+q.height)>=Math.min(a.y,b.y)&&Math.min(p.y,q.y)<=Math.max(a.y,b.y+b.height)
}

export function coverCache(limit=256){
 const pairs=new Map(),views=new Map()
 let bodies=new Map()
 const counts={hits:0,computed:0,sightReused:0,sightComputed:0,invalidated:0,clears:0,creatureTests:0}
 function remove(key){if(pairs.delete(key))counts.invalidated++}
 function crosses(entry,p,q){
  const eye=entry.value.eye
  return nearby(eye,entry.target,p??q,q??p)&&entry.points.some(end=>swept(eye,end,p,q))
 }
 function change(id,p,q){
  if(sameBody(p,q))return
  for(const [key,e] of views)if(e.from===id||e.to===id)views.delete(key)
  for(const [key,e] of pairs){
   if(e.from===id||e.to===id||crosses(e,p,q))remove(key)
  }
 }
 function sync(next){
  for(const [id,p] of bodies)change(id,p,next.get(id))
  for(const [id,p] of next)if(!bodies.has(id))change(id,null,p)
  bodies=next
 }
 function path(id,points){
  let p=bodies.get(id)
  if(!p)return
  for(const q of points){change(id,p,q);p=q}
  // Keep the live snapshot at its rendered position until sync advances it.
 }
 function view(from,to,clear,reuse,count=5,points){
  const key=from+':'+to,old=views.get(key)
  if(reuse||old?.count===count){counts.sightReused++;return reuse??old.record}
  const a=bodies.get(from),b=bodies.get(to)
  const record=sight(a,b,clear.bundle?.(a,b)??clear,count,points)
  counts.sightComputed++
  if(views.size>=limit)views.delete(views.keys().next().value)
  views.set(key,{from,to,count,record})
  return record
 }
 function get(from,to,clear,reuse,count=5,eligible=()=>true){
  const a=bodies.get(from),b=bodies.get(to)
  if(!a||!b||from===to)return null
  const key=from+':'+to,old=pairs.get(key)
  const ids=new Set()
  for(const id of bodies.keys())if(id!==from&&id!==to&&eligible(id))ids.add(id)
  if(old){
   let valid=old.count===count
   for(const [id,p] of bodies)if(old.ids.has(id)!==ids.has(id)&&crosses(old,p,p)){valid=false;break}
   if(valid){old.ids=ids;counts.hits++;return old.value}
   remove(key)
  }
  const points=samples(b),ray=clear.bundle?.(a,b)??clear
  const record=view(from,to,ray,reuse,count,points)
  const others=[]
  for(const id of ids){
   const p=bodies.get(id)
   if(nearby(record.eye,b,p))others.push(p)
  }
  counts.creatureTests+=others.length
  const answer=evaluateSight(record,points,ray,others)
  const value=Object.freeze({...answer,eye:Object.freeze({...answer.eye})})
  if(pairs.size>=limit)pairs.delete(pairs.keys().next().value)
  pairs.set(key,{from,to,count,target:b,points,value,ids})
  counts.computed++
  return value
 }
 function peek(from,to,a,b,count=5){
  if(!sameBody(a,bodies.get(from))||!sameBody(b,bodies.get(to)))return null
  const key=from+':'+to,pair=pairs.get(key),sight=views.get(key)
  if(pair?.count===count)return pair.value.sees
  return sight?.count===count?sight.record.sees:null
 }
 return {sync,path,get,view,peek,stats:()=>({...counts,entries:pairs.size}),clear(){pairs.clear();views.clear();bodies=new Map();counts.clears++}}
}
