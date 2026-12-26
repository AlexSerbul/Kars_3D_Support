import {legacyName} from './legacy.mjs'
import {crossesLocked,undergroundAt} from './rooms.mjs'
import {rules} from './rules.mjs'
import {airspace} from './flight.mjs'
import {terrainHeight,cliff,slope} from './terrain.mjs'
import {infill,roofBlocker} from './roofs.js'
import {railRuns} from './rails.js'
// Continuous geometry in feet. Search nodes are internal only. Routes start
// and end at the requested coordinates and smooth across unobstructed edges.
import {pathLength,intersects} from './spatial.mjs'
const eps=.0005
export const length=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z,a.y-b.y)
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t})
export function pointGap(p,a,b){
 const x=b.x-a.x,z=b.z-a.z
 return flat(p,mix(a,b,Math.max(0,Math.min(1,((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1)))))
}
const cross=(p,q,r)=>(q.x-p.x)*(r.z-p.z)-(q.z-p.z)*(r.x-p.x)
function segmentGap(a,b,c,d){
 if(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)return 0
 return Math.min(pointGap(a,c,d),pointGap(b,c,d),pointGap(c,a,b),pointGap(d,a,b))
}
// Allocation-free capsule intersection for repeated sight / effect rays.
// Match segmentGap including tangencies, vertical rays and zero-length leaves.
function within(x,z,u,v,w,h,r2){
 const dx=w-u,dz=h-v
 const t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz||1)))
 const a=x-u-dx*t,b=z-v-dz*t
 return a*a+b*b<=r2
}
function blocks(a,b,lo,hi,e){
 const x=a.x+(b.x-a.x)*lo,z=a.z+(b.z-a.z)*lo
 const u=a.x+(b.x-a.x)*hi,v=a.z+(b.z-a.z)*hi
 const p=e.a.x,q=e.a.z,s=e.b.x,t=e.b.z
 const dx=u-x,dz=v-z,du=s-p,dv=t-q
 const l=dx*(q-z)-dz*(p-x),r=dx*(t-z)-dz*(s-x)
 const f=du*(z-q)-dv*(x-p),g=du*(v-q)-dv*(u-p)
 if(l*r<0&&f*g<0)return true
 const r2=(e.r+eps)**2
 if(l*r>0&&Math.min(l*l,r*r)>r2*(dx*dx+dz*dz))return false
 if(f*g>0&&Math.min(f*f,g*g)>r2*(du*du+dv*dv))return false
 return within(x,z,p,q,s,t,r2)||within(u,v,p,q,s,t,r2)||within(p,q,x,z,u,v,r2)||within(s,t,x,z,u,v,r2)
}
function inside(p,poly){
 let hit=false
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[i],b=poly[j]
  if((a.z>p.z)!==(b.z>p.z)&&p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x)hit=!hit
 }
 return hit
}
const polygon=o=>o.points.map(p=>({x:p.x,y:o.y,z:p.y}))
const sizes={'Round pillar':[2,2,10],'Square pillar':[2,2,10],Table:[5,3,3],Shelf:[4,1.4,6],Bed:[4,7,2.5],Chest:[3,1.8,2],Chair:[1.8,1.8,3.25]}
export function footprint(f){
 const [w,d,h]=sizes[legacyName(f)??f.asset]??[0,0,0],r=(f.roll??0)*Math.PI/180
 return {w,d0:d,d:Math.abs(d*Math.cos(r))+Math.abs(h*Math.sin(r)),h:Math.abs(h*Math.cos(r))+Math.abs(d*Math.sin(r)),original:h}
}
export function ceilingLids(map){
 // Invisible underground lids participate in sight, never camera picking.
 // An open top, floor cut or stairwell retains the authored aperture.
 return (map.rooms??[]).filter(r=>!r.orphan&&!r.openTop&&undergroundAt(map,r.y)).map(r=>{
  const slabs=map.objects.filter(o=>o.kind==='Floor'&&Math.abs(o.y-r.top)<eps)
  // A ceiling belongs only to the outer top of a group. A real floor
  // still blocks below even where two room volumes share an open span.
  const holes=map.rooms.filter(q=>!q.orphan&&q!==r&&q.group===r.group&&q.y<=r.top+eps&&q.top>r.top+eps).map(polygon)
  for(const o of map.objects){
   if(o.kind==='FloorCut'&&slabs.some(s=>s.id===o.floorOwner))holes.push(polygon(o))
   if(o.stairs&&slabs.some(s=>s.id===o.stairs.slab))for(const c of o.stairs.cuts??[]){
    holes.push(c.points?polygon(c):[[c.west,c.south],[c.west,c.north],[c.east,c.north],[c.east,c.south]].map(([x,z])=>({x,z})))
   }
  }
  return {y:r.top,poly:polygon(r),holes}
 })
}
export function geometry(map){
 const faces=new Map(map.terrain?.faces?.map(f=>[f.cell,f]))
 const blockedByRoof=roofBlocker(map.objects)
 const lids=ceilingLids(map)
 const edges=[],floors=[],flights=[],entries=new Map(),widths=new Map(),bins=new Map()
 function bin(x,z){return Math.floor(x/10)+':'+Math.floor(z/10)}
 function edge(a,b,r,base,top,type='solid',foundation){
  const value={a,b,r,base,top,type,left:Math.min(a.x,b.x)-r-eps,right:Math.max(a.x,b.x)+r+eps,front:Math.min(a.z,b.z)-r-eps,back:Math.max(a.z,b.z)+r+eps}
  if(foundation!=null)value.foundation=foundation
  edges.push(value)
  for(let x=Math.floor((Math.min(a.x,b.x)-r)/10);x<=Math.floor((Math.max(a.x,b.x)+r)/10);x++)
   for(let z=Math.floor((Math.min(a.z,b.z)-r)/10);z<=Math.floor((Math.max(a.z,b.z)+r)/10);z++){
    const k=x+':'+z
    if(!bins.has(k))bins.set(k,[])
    bins.get(k).push(value)
   }
 }
 for(const o of map.objects){
  if(['Floor','Foundation'].includes(o.kind)){
   const cuts=map.objects.filter(c=>c.kind==='FloorCut'&&c.floorOwner===o.id).map(polygon)
   for(const s of map.objects.filter(s=>s.stairs?.slab===o.id))for(const c of s.stairs.cuts){
    if(c.points)cuts.push(c.points.map(p=>({x:p.x,z:p.y,y:o.y})))
    else cuts.push([[c.west,c.south],[c.west,c.north],[c.east,c.north],[c.east,c.south]].map(([x,z])=>({x,z,y:o.y})))
   }
   const poly=polygon(o),base=o.y-(o.depth>0?o.depth:.5)
   const solid=o.kind==='Foundation'&&o.depth>0
   floors.push({base,y:o.y,noWalk:o.noWalk,poly,cuts,solid})
   if(solid)poly.forEach((a,i)=>edge(a,poly[(i+1)%poly.length],0,base,o.y-eps,'foundation',o.id))
   for(const cut of cuts)cut.forEach((a,i)=>edge(a,cut[(i+1)%cut.length],0,o.y,o.y+.1,'void'))
  }
  if(o.stairs){
   flights.push(o.stairs.stops)
   if(o.entry?.foundationId&&o.stairs.slab===o.entry.foundationId)entries.set(o.stairs.stops,o)
   widths.set(o.stairs.stops,o.width??o.stairs.steps?.[0]?.depth)
  }
  if(o.roof&&o.openings?.length)for(const {u,v,lo,hi,A,B,glass} of infill(o).strips){
   edge({x:u.x,y:lo,z:u.y},{x:v.x,y:hi,z:v.y},.5,Math.min(lo,hi),Math.max(A,B),glass?'glass':'solid')
  }
  if(o.kind!=='Wall')continue
  let offset=0
  const pts=polygon(o)
  if(o.closed)pts.push(pts[0])
  for(let j=1;j<pts.length;j++){
   const a=pts[j-1],b=pts[j],len=flat(a,b)
   if(len<eps)continue
   let last=0
   const at=s=>mix(a,b,s/len)
   function solid(lo,hi){
    if(hi<=lo)return
    const r=Math.min(.5,(hi-lo)/2)
    edge(at(lo+(lo>0?r:0)),at(hi-(hi<len?r:0)),r,o.y,o.y+o.rise)
   }
   for(const opening of [...o.openings].sort((u,v)=>u.distance-v.distance)){
    const lo=opening.distance-offset-opening.width/2,hi=lo+opening.width
    if(lo<last||hi>len)continue
    solid(last,lo)
    const sill=opening.window?3:0
    if(sill)edge(at(lo),at(hi),0,o.y,o.y+sill)
    if(opening.window)edge(at(lo),at(hi),0,o.y+sill,o.y+sill+opening.height,'glass')
    if(sill+opening.height<o.rise)edge(at(lo),at(hi),0,o.y+sill+opening.height,o.y+o.rise)
    last=hi
   }
   solid(last,len);offset+=len
  }
 }
 function doors(list){
  for(let i=edges.length-1;i>=0;i--)if(edges[i].type==='door')edges.splice(i,1)
  for(const group of bins.values())for(let i=group.length-1;i>=0;i--)if(group[i].type==='door')group.splice(i,1)
  for(const d of list)if(!d.open)edge(d.hinge,d.closed,0,d.hinge.y,d.hinge.y+d.height,'door')
 }
 doors(map.doors)
 for(const f of map.fixtures){
  if(f.rail)for(const {p,q,post} of railRuns(map.objects,f,map.fixtures)){
   if(!post)edge(p,q,.1,Math.min(p.y,q.y)-1.26,Math.max(p.y,q.y)+.1,'rail')
  }
  // Seats retain their mounting footprint but do not obstruct movement.
  const asset=legacyName(f)??f.asset
  if(!f.mount||!Object.hasOwn(sizes,asset))continue
  const {w,d,h}=footprint(f),{center:p,heading:r,scale:s}=f.mount
  const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>({
   x:p.x+s*(a*w*Math.cos(r)-b*d*Math.sin(r))/2,y:p.y,z:p.z+s*(a*w*Math.sin(r)+b*d*Math.cos(r))/2}))
  points.forEach((a,i)=>edge(a,points[(i+1)%4],0,p.y,p.y+(f.height??h*s),asset==='Chair'?'seat':'prop'))
 }
 function surface(p){
  let y=null
  const t=map.terrain
  y=terrainHeight(t,p,faces)
  for(const f of floors){
   if(f.noWalk||f.y>p.y+1.01||!inside(p,f.poly)||f.cuts.some(c=>inside(p,c)))continue
   y=Math.max(y??-Infinity,f.y)
  }
  return y
 }
 function bundle(a,b){
  const x0=Math.min(a.x-a.radius,b.x-b.radius),x1=Math.max(a.x+a.radius,b.x+b.radius)
  const z0=Math.min(a.z-a.radius,b.z-b.radius),z1=Math.max(a.z+a.radius,b.z+b.radius)
  const r=Math.max(a.radius,b.radius)
  const dx=b.x-a.x,dz=b.z-a.z
  const length=Math.hypot(dx,dz)
  const near=[]
  const low=b.height?Math.min(a.y,b.y):-Infinity,high=b.height?Math.max(a.y+a.height,b.y+b.height):Infinity
  for(const e of edges){
   if(e.left>x1||e.right<x0||e.front>z1||e.back<z0||e.base>high||e.top<low||e.type==='void')continue
   const limit=length*(r+e.r+eps)
   const u=(e.a.x-a.x)*dz-(e.a.z-a.z)*dx,v=(e.b.x-a.x)*dz-(e.b.z-a.z)*dx
   if(Math.max(u,v)>=-limit&&Math.min(u,v)<=limit)near.push(e)
  }
  const fn=(u,v,sight)=>test(u,v,sight,near)
  fn.glass=!!lids.length||near.some(e=>e.type==='glass')
  return fn
 }
 clear.plan=plan
 clear.rays=0
 clear.bundle=bundle
 function clear(a,b,sight=false){
  // Reuse the collision index for dense eye and area queries.
  const x0=Math.floor(Math.min(a.x,b.x)/10),x1=Math.floor(Math.max(a.x,b.x)/10)
  const z0=Math.floor(Math.min(a.z,b.z)/10),z1=Math.floor(Math.max(a.z,b.z)/10)
  let near=edges
  if((x1-x0+1)*(z1-z0+1)<edges.length/2){
   near=new Set()
   for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++)
    for(const e of bins.get(x+':'+z)??[])near.add(e)
  }
  return test(a,b,sight,near)
 }
 function test(a,b,sight,near){
  clear.rays++
  if(blockedByRoof?.(a,b))return false
  if(sight&&a.y!==b.y)for(const lid of lids){
   const t=(lid.y-a.y)/(b.y-a.y)
   if(t<=0||t>=1)continue
   const hit=mix(a,b,t)
   if(inside(hit,lid.poly)&&!lid.holes.some(poly=>inside(hit,poly)))return false
  }
  for(const e of near){
   if(e.type==='void'||(sight&&e.type==='glass'))continue
   const dy=b.y-a.y
   if(Math.min(a.y,b.y)>e.top||Math.max(a.y,b.y)<e.base)continue
   if(Math.min(a.x,b.x)>e.right||Math.max(a.x,b.x)<e.left||Math.min(a.z,b.z)>e.back||Math.max(a.z,b.z)<e.front)continue
   const t=dy?(e.base-a.y)/dy:0,u=dy?(e.top-a.y)/dy:1
   if(blocks(a,b,Math.max(0,Math.min(t,u)),Math.min(1,Math.max(t,u)),e))return false
  }
  for(const f of floors){
   const t=(f.y-a.y)/(b.y-a.y)
   if(t>0&&t<1){
    const hit=mix(a,b,t)
    if(inside(hit,f.poly)&&!f.cuts.some(c=>inside(hit,c)))return false
   }
  }
  return true
 }
 function walk(a,b,r,h,others=[]){
  const t=map.terrain
  const follows=t?.samples&&Math.abs(a.y-terrainHeight(t,a,faces))<.01&&Math.abs(b.y-terrainHeight(t,b,faces))<.01
  if(Math.abs(a.y-b.y)>1.01&&!follows)return false
  const n=Math.max(1,Math.ceil(flat(a,b)))
  const nearby=new Set()
  for(let i=0;i<=n;i++){
   const p=mix(a,b,i/n),y=surface(p)
   if(y===null||Math.abs(y-p.y)>1.01)return false
   if(floors.some(f=>f.solid&&p.y<f.y-eps&&p.y+h>f.base+eps&&inside(p,f.poly)&&!f.cuts.some(c=>inside(p,c))))return false
   if(t?.samples&&y===terrainHeight(t,p,faces)&&(cliff(t,p.x,p.z,faces)||slope(t,p.x,p.z)>(t.walkLimit??60)))return false
   if(i%5===0||i===n){
    const width=Math.ceil((r+5)/10)
    for(let x=-width;x<=width;x++)for(let z=-width;z<=width;z++){
     const group=bins.get(bin(p.x+x*10,p.z+z*10))
     if(group)for(const e of group)nearby.add(e)
    }
   }
  }
  for(const e of nearby){
   if(e.type==='seat')continue
   if(e.base>=Math.max(a.y,b.y)+h||e.top<=Math.min(a.y,b.y))continue
   // Furniture transforms from Unity can drift by fractions of a board pixel.
   if(segmentGap(a,b,e.a,e.b)<r+e.r-(e.type==='prop'?.01:eps))return false
  }
  return !others.some(t=>t.y<Math.max(a.y,b.y)+h&&t.y+t.height>Math.min(a.y,b.y)&&pointGap(t,a,b)<r+t.radius-eps)
 }
 function landings(stops,r=2.5,h=5){
  const at=(p,q,y)=>{
   const point=extra=>mix({...p,y},{...q,y},-(r+.55+extra)/flat(p,q))
   const nominal=point(0)
   // At a stair mouth the parallel trim may still overlap a nominal
   // landing. Extend along the flight axis until a full-size token fits.
   if(!walk(nominal,nominal,r,h))for(let extra=.25;extra<=r;extra+=.25){
    const next=point(extra)
    if(Math.abs((surface(next)??Infinity)-y)<eps&&walk(next,next,r,h))return next
   }
   return nominal
  }
  return [at(stops[0],stops[1],entries.get(stops)?.y??Math.floor(stops[0].y)),at(stops.at(-1),stops.at(-2),stops.at(-1).y)]
 }
 // Only an authored stair chain can use the nominal square between
 // wall centrelines. The approach and departure still use full walk().
 function stairClear(a,b,stops,r,h,others){
  if(widths.get(stops)<2*r-eps)return false
  const top=stops.at(-1),low=Math.min(a.y,b.y),high=Math.max(a.y,b.y)+h
  for(const e of edges){
   if(e.type==='seat'||e.base>=high-eps||e.top<=low+eps||e.type==='void')continue
   if(e.type==='foundation'&&entries.get(stops)?.stairs.slab===e.foundation)continue
   const gap=segmentGap(a,b,e.a,e.b)
   if(gap>=r+e.r-eps)continue
   if(e.type==='solid'){
    if(gap>=r-eps)continue
    // A riser flush with the upper landing can support the last
    // tread. Never allow the centre to cross a wall below its top.
    if(Math.abs(e.top-top.y)<eps&&pointGap(top,e.a,e.b)<=.55&&gap>=e.r-eps)continue
   }
   return false
  }
  for(const t of others)if(t.y<high&&t.y+t.height>low&&pointGap(t,a,b)<r+t.radius-eps)return false
  for(const f of floors){
   if(f.base>=high-eps||f.y<=low+eps)continue
   for(let i=0,n=Math.max(1,Math.ceil(flat(a,b)*2));i<=n;i++){
    const p=mix(a,b,i/n)
    if(f.y>p.y+eps&&f.base<p.y+h-eps&&inside(p,f.poly)&&!f.cuts.some(c=>inside(p,c)))return false
   }
  }
  return true
 }
 let air
 function flight(){return air??=airspace(map,edges,floors,p=>terrainHeight(map.terrain,p,faces),{inside,mix,gap:segmentGap,length})}
 function plan(a,b,r=2.5,h=5,others=[],mode='walk',blocked=[]){
  const denied=new Set(blocked)
  const locked=blocked.length?map.rooms.filter(q=>denied.has(q.group)):[]
  const legal=(u,v)=>!locked.length||!crossesLocked(locked,[u,v],()=>true)
  if(mode==='fly')return flight().plan(a,b,r,h,others,legal)
  // A native correction midway through a tread animation has a real
  // interpolated elevation. Accept only points along the authored path.
  function stairIndex(chain,p){
   for(let i=0;i<chain.length;i++){
    const a=chain[i],b=chain[i+1]
    if(length(a,p)<.06)return i
    if(!b)continue
    const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z
    const t=((p.x-a.x)*x+(p.y-a.y)*y+(p.z-a.z)*z)/(x*x+y*y+z*z)
    if(t>0&&t<1&&length(mix(a,b,t),p)<.06)return i+t
   }
   return null
  }
  const chainFor=stops=>{const [lo,hi]=landings(stops,r,h);return [lo,...stops,hi]}
  const grounded=p=>Math.abs((surface(p)??Infinity)-p.y)<.01||flights.some(stops=>stairIndex(chainFor(stops),p)!==null)
  if(!grounded(a)||!grounded(b))return null
  const valid=(x,y)=>legal(x,y)&&walk(x,y,r,h,others)
  function horizontal(start,end){
   const path=search(start,end)
   if(!path)return null
   const result=[start]
   for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],n=Math.ceil(length(a,b))
    let prev=a
    for(let j=1;j<n;j++){
     const p=mix(a,b,j/n)
     p.y=surface(p)
     if(p.y==null)return null
     if(Math.abs(p.y-prev.y)>.0005){
      if(result.at(-1)!==prev)result.push(prev)
      result.push(p)
     }
     prev=p
    }
    if(Math.abs(b.y-prev.y)>.0005&&prev!==result.at(-1))result.push(prev)
    result.push(b)
   }
   return result
  }
  function search(start,end){
   if(!valid(start,start)||!valid(end,end))return null
   if(valid(start,end))return [start,end]
   const open=[],best=new Map()
   const push=(p,g,parent)=>{const key=p.x+':'+p.z
    if((best.get(key)??Infinity)<=g)return
    best.set(key,g)
    const node={p,g,parent,key,f:g+length(p,end)}
    let i=open.length
    while(i&&open[i-1].f<node.f)i--
    open.splice(i,0,node)
   }
   push(start,0,null)
   for(let tries=0;open.length&&tries<3500;tries++){
    const node=open.pop(),p=node.p
    if(node.g>best.get(node.key))continue
    if(valid(p,end)){
     const chain=[end]
     for(let cursor=node;cursor;cursor=cursor.parent)chain.push(cursor.p)
     chain.reverse()
     const path=[start]
     for(let i=0;i<chain.length-1;){
      let j=chain.length-1
      while(j>i+1&&!valid(chain[i],chain[j]))j--
      path.push(chain[j]);i=j
     }
     return path
    }
    for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
     const q={x:Math.round(p.x)+x,y:p.y,z:Math.round(p.z)+z}
     q.y=surface(q)
     if(q.y===null||flat(p,q)<eps||Math.abs(q.y-p.y)>1.01||!valid(p,q))continue
     push(q,node.g+length(p,q),node)
    }
   }
   return null
  }
  if((Math.abs(a.y-b.y)<=1.01||map.terrain?.samples&&terrainHeight(map.terrain,a)===a.y&&terrainHeight(map.terrain,b)===b.y)&&surface(a)===a.y&&surface(b)===b.y){
   const direct=horizontal(a,b)
   if(direct||!entries.size||Math.abs(a.y-b.y)<eps)return direct
  }
  for(const stops of flights){
   const first=stops[0],last=stops.at(-1)
   const [low,high]=landings(stops,r,h)
   const chain=[low,...stops,high]
   function attach(p){
    const i=stairIndex(chain,p)
    if(i!=null)return {index:i,path:[p]}
    const index=p.y===last.y?chain.length-1:0
    const path=horizontal(p,chain[index])
    return path?{index,path}:null
   }
   const left=attach(a),right=attach(b)
   if(!left||!right)continue
   const run=chain.slice(Math.floor(Math.min(left.index,right.index))+1,Math.ceil(Math.max(left.index,right.index)))
   if(left.index>right.index)run.reverse()
   const crossing=[left.path.at(-1),...run,right.path.at(-1)]
   if(crossing.length>1&&crossing.some((p,i)=>i&&!stairClear(crossing[i-1],p,stops,r,h,others)))continue
   const result=[...left.path,...run,...right.path.reverse()]
   if(result.every((p,i)=>!i||legal(result[i-1],p)))return result
  }
  return null
 }
 return {surface,walk,clear,plan,flight,edges,landings,doors}
}
// Accumulate unrounded distance across pins. Only the displayed movement
// debit rounds up to a whole foot. Split at the exact last affordable point.
export function actions(legs,speed,fly=0){
 if(!rules)return legs.filter(l=>pathLength(l.path)>eps)
 return partition(legs,speed,fly,rules)
}

// Only the local display reads a pending allowance. Never give these
// boundaries to travel, route sharing, reactions or budget accounting.
export function advisory(t,legs,speed,fly,provider=rules){
 if(!provider?.initialAllowance)return null
 const active=legs.filter(l=>pathLength(l.path)>eps)
 if(!active.length)return null
 const initial=provider.initialAllowance(t,active[0].mode)
 if(!Number.isFinite(initial?.allowance)||initial.allowance<=eps||
    typeof initial.label!=='string'||!initial.label.trim())return null
 const moves=partition(active,speed,fly,provider,initial.allowance)
 if(!moves?.length)return null
 return moves.map((move,i)=>({
  point:move.path.at(-1),cost:move.cost,
  label:i?provider.modeLabels[move.mode]:initial.label.trim()
 }))
}

function partition(legs,speed,fly,provider,firstLimit){
 const result=[]
 for(const leg of legs){
  const mode=leg.mode,normal=provider.limit(mode,speed,fly)
  if(!Number.isFinite(normal)||normal<=0)return null
  let prior=result.at(-1)
  const begin=start=>result.push(prior={mode,path:[start],spent:0})
  if(prior?.mode!==mode)begin(leg.path[0])
  let max=result.length===1?(firstLimit??normal):normal
  for(const p of leg.path.slice(1)){
   let start=prior.path.at(-1)
   const rate=provider.rate(mode,p.y>start.y+eps,p.y<start.y-eps&&flat(start,p)<eps)
   if(!Number.isFinite(rate)||rate<=0)return null
   while(prior.spent+length(start,p)*rate>max+eps){
    if(!provider.repeatable(mode))return null
    const remaining=(max-prior.spent)/rate
    if(remaining>eps)prior.path.push(mix(start,p,remaining/length(start,p)))
    prior.spent=max
    start=prior.path.at(-1)
    begin(start)
    max=normal
   }
   prior.spent+=length(start,p)*rate
   prior.path.push(p)
  }
 }
 return result.filter(x=>pathLength(x.path)>eps).map(x=>({...x,cost:Math.ceil(x.spent-eps)}))
}

export function atDistance(path,feet){
 for(let i=1;i<path.length;i++){
  const d=length(path[i-1],path[i])
  if(d&&feet<=d)return mix(path[i-1],path[i],Math.max(0,feet/d))
  feet-=d
 }
 return path.at(-1)
}

// Once entered, distance accumulates outside reach too.
export function trigger(action,inside){
 if(!rules?.provokes(action.mode))return null
 const path=action.path
 if(inside(path[0]))return 0
 let walked=0
 const total=pathLength(path)
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],d=length(a,b),n=Math.ceil(d/.1)
  if(walked+rules.triggerFeet>total+eps)return null
  for(let j=1;j<=n;j++){
   if(!inside(mix(a,b,j/n)))continue
   let lo=(j-1)/n,hi=j/n
   for(let k=0;k<14;k++){
    const m=(lo+hi)/2
    if(inside(mix(a,b,m)))hi=m
    else lo=m
   }
   const when=walked+hi*d+rules.triggerFeet
   return when>total+eps?null:Math.min(when,total)
  }
  walked+=d
 }
 return null
}

// Sweep a foot point through expanded cylinders only at execution. The
// preview, shared path and advisory markers never contain unseen blockers.
export function contactPath(start,points,blockers){
 if(!blockers.length)return points
 const expanded=blockers.map(b=>({...b,y:b.y-start.height+eps,
  height:b.height+start.height-2*eps,radius:b.radius+start.radius-eps}))
 for(let i=0;i<points.length;i++){
  const a=points[i-1]??start,b=points[i]
  const hit=p=>expanded.some(o=>intersects(a,p,o))
  if(!hit(b))continue
  let lo=0,hi=1
  for(let j=0;j<20;j++){
   const u=(lo+hi)/2
   if(hit(mix(a,b,u)))hi=u
   else lo=u
  }
  // Allow for rounding to a native board pixel.
  const clipped=points.slice(0,i),d=length(a,b)
  if(lo*d>.08)clipped.push(mix(a,b,lo-.04/d))
  return clipped
 }
 return points
}

// Try the exact click first. A wall, a closed door or an unknown room
// between the click and a candidate is not a valid correction.
export function nearby(geo,from,end,others,locked,known,levelAt){
 if(!known(end)||geo.walk(end,end,from.radius,from.height,others))return null
 const height=Math.min(1,from.height/2)
 const clicked={...end,y:end.y+height}
 const candidates=[]
 const limit=Math.ceil(from.radius*2+3)
 for(let x=-limit;x<=limit;x++)for(let z=-limit;z<=limit;z++){
  const d=x*x+z*z
  if(!d||d>limit*limit)continue
  const p={...end,x:end.x+x,z:end.z+z}
  const surface=geo.surface(p)
  if(surface==null||Math.abs(surface-end.y)>.01||levelAt(surface)!==levelAt(end.y))continue
  p.y=surface
  if(!known(p)||!geo.walk(p,p,from.radius,from.height,others))continue
  if(!geo.clear(clicked,{...p,y:p.y+height}))continue
  candidates.push({d,p,bias:length(from,p)})
 }
 candidates.sort((a,b)=>a.d-b.d||a.bias-b.bias)
 for(const {p} of candidates){
  const path=geo.plan(from,p,from.radius,from.height,others,'walk',locked)
  if(path)return path
 }
 return null
}
export function approachPoints(from,d){
 const a=d.hinge,b=d.closed,width=Math.hypot(b.x-a.x,b.z-a.z)
 if(!width)return []
 const dx=(b.x-a.x)/width,dz=(b.z-a.z)/width
 const side=Math.sign((from.x-a.x)*dz-(from.z-a.z)*dx)
 if(!side)return []
 const points=[]
 for(let depth=1;depth<=4;depth++){
  const gap=side*(from.radius+depth)
  for(let i=0;i<=Math.ceil(width);i++){
   const offset=width*i/Math.ceil(width)
   points.push({x:a.x+dx*offset+dz*gap,y:a.y,z:a.z+dz*offset-dx*gap})
  }
 }
 return points.sort((p,q)=>length(from,p)-length(from,q))
}
