import {terrainHeight,cliff,slope} from './terrain.mjs'
import {infill} from './roofs.js'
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
 const [w,d,h]=sizes[f.asset]??[0,0,0],r=(f.roll??0)*Math.PI/180
 return {w,d:Math.abs(d*Math.cos(r))+Math.abs(h*Math.sin(r)),h:Math.abs(h*Math.cos(r))+Math.abs(d*Math.sin(r)),original:h}
}
export function geometry(map){
 const faces=new Map(map.terrain?.faces?.map(f=>[f.cell,f]))
 const edges=[],floors=[],flights=[],bins=new Map()
 function bin(x,z){return Math.floor(x/10)+':'+Math.floor(z/10)}
 function edge(a,b,r,base,top,type='solid'){
  const value={a,b,r,base,top,type}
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
   floors.push({y:o.y,noWalk:o.noWalk,poly:polygon(o),cuts})
   for(const cut of cuts)cut.forEach((a,i)=>edge(a,cut[(i+1)%cut.length],0,o.y,o.y+.1,'void'))
  }
  if(o.stairs)flights.push(o.stairs.stops)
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
 for(const d of map.doors)if(!d.open)edge(d.hinge,d.closed,0,d.hinge.y,d.hinge.y+d.height,'door')
 for(const f of map.fixtures){
  if(f.rail)for(const {p,q,post} of railRuns(map.objects,f,map.fixtures)){
   if(!post)edge(p,q,.1,Math.min(p.y,q.y)-1.26,Math.max(p.y,q.y)+.1,'rail')
  }
  if(!f.mount||!Object.hasOwn(sizes,f.asset))continue
  const {w,d,h}=footprint(f),{center:p,heading:r,scale:s}=f.mount
  const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>({
   x:p.x+s*(a*w*Math.cos(r)-b*d*Math.sin(r))/2,y:p.y,z:p.z+s*(a*w*Math.sin(r)+b*d*Math.cos(r))/2}))
  points.forEach((a,i)=>edge(a,points[(i+1)%4],0,p.y,p.y+(f.height??h*s),'prop'))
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
 function clear(a,b,sight=false){
  for(const e of edges){
   if(e.type==='void'||(sight&&e.type==='glass'))continue
   const dy=b.y-a.y
   if(Math.min(a.y,b.y)>e.top||Math.max(a.y,b.y)<e.base)continue
   const t=dy?(e.base-a.y)/dy:0,u=dy?(e.top-a.y)/dy:1
   if(segmentGap(mix(a,b,Math.max(0,Math.min(t,u))),mix(a,b,Math.min(1,Math.max(t,u))),e.a,e.b)<=e.r+eps)return false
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
   if(e.base>=Math.max(a.y,b.y)+h||e.top<=Math.min(a.y,b.y))continue
   // Furniture transforms from Unity can drift by fractions of a board pixel.
   if(segmentGap(a,b,e.a,e.b)<r+e.r-(e.type==='prop'?.01:eps))return false
  }
  return !others.some(t=>t.y<Math.max(a.y,b.y)+h&&t.y+t.height>Math.min(a.y,b.y)&&pointGap(t,a,b)<r+t.radius-eps)
 }
 function landings(stops,r=2.5){
  const at=(p,q,y)=>{
   const scale=(r+.55)/flat(p,q)
   return {x:p.x+(p.x-q.x)*scale,z:p.z+(p.z-q.z)*scale,y}
  }
  return [at(stops[0],stops[1],Math.floor(stops[0].y)),at(stops.at(-1),stops.at(-2),stops.at(-1).y)]
 }
 function plan(a,b,r=2.5,h=5,others=[]){
  const valid=(x,y)=>walk(x,y,r,h,others)
  function horizontal(start,end){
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
     const q={x:(Math.round(p.x/1.25)+x)*1.25,y:p.y,z:(Math.round(p.z/1.25)+z)*1.25}
     q.y=surface(q)
     if(q.y===null||flat(p,q)<eps||Math.abs(q.y-p.y)>1.01||!valid(p,q))continue
     push(q,node.g+length(p,q),node)
    }
   }
   return null
  }
  if((Math.abs(a.y-b.y)<=1.01||map.terrain?.samples&&terrainHeight(map.terrain,a)===a.y&&terrainHeight(map.terrain,b)===b.y)&&surface(a)===a.y&&surface(b)===b.y)return horizontal(a,b)
  for(const stops of flights){
   const first=stops[0],last=stops.at(-1)
   const [low,high]=landings(stops,r)
   const chain=[low,...stops,high]
   function attach(p){
    const i=stops.findIndex(t=>length(p,t)<.09)
    if(i>=0)return {index:i+1,path:[p]}
    const index=p.y===last.y?chain.length-1:0
    const path=horizontal(p,chain[index])
    return path?{index,path}:null
   }
   const left=attach(a),right=attach(b)
   if(!left||!right)continue
   const run=chain.slice(Math.min(left.index,right.index)+1,Math.max(left.index,right.index))
   if(left.index>right.index)run.reverse()
   return [...left.path,...run,...right.path.reverse()]
  }
  return null
 }
 return {surface,walk,clear,plan,edges,landings}
}
export function actions(legs,speed){
 const result=[]
 for(const leg of legs){
  if(!['step','stride'].includes(leg.mode)||speed<=0||leg.mode==='step'&&speed<10)return null
  let prior=result.at(-1)
  if(!prior||prior.mode!==leg.mode)result.push(prior={mode:leg.mode,path:[leg.path[0]]})
  for(const p of leg.path.slice(1)){
   let start=prior.path.at(-1)
   const max=leg.mode==='step'?5:speed
   while(pathLength(prior.path)+length(start,p)>max+eps){
    if(leg.mode==='step')return null
    const remaining=max-pathLength(prior.path)
    if(remaining>eps)prior.path.push(mix(start,p,remaining/length(start,p)))
    start=prior.path.at(-1)
    result.push(prior={mode:leg.mode,path:[start]})
   }
   prior.path.push(p)
  }
 }
 return result.filter(x=>pathLength(x.path)>eps)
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
 if(action.mode==='step')return null
 const path=action.path
 if(inside(path[0]))return 0
 let walked=0
 const total=pathLength(path)
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],d=length(a,b),n=Math.ceil(d/.1)
  if(walked+5>total+eps)return null
  for(let j=1;j<=n;j++){
   if(!inside(mix(a,b,j/n)))continue
   let lo=(j-1)/n,hi=j/n
   for(let k=0;k<14;k++){
    const m=(lo+hi)/2
    if(inside(mix(a,b,m)))hi=m
    else lo=m
   }
   const when=walked+hi*d+5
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
