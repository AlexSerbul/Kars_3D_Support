import {breachHit,cutWidth} from './breach.mjs'
import {catalog} from './environment.mjs'
import {legacyName} from './legacy.mjs'
import {cellarDecks,crossesLocked,undergroundAt} from './rooms.mjs'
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
// Retain sight edges as for seats. Full-size beds also have the sleep tag.
const yieldingTags=new Set(['seat','bench','bush','shrub','thicket','undergrowth','bedroll','sleeping-bag','litter','fungi'])
const yieldingProps=new Set(['Chair','Open bedroll','Autumn litter','Stacked leather hides','Hemp coil'])
const overlapsToken=(p,r,h,t)=>p.y<t.y+t.height-eps&&p.y+h>t.y+eps&&flat(p,t)<r+t.radius-eps
const sizes={'Round pillar':[2,2,10],'Square pillar':[2,2,10],Table:[5,3,3],Shelf:[4,1.4,6],Bed:[4,7,2.5],Chest:[3,1.8,2],Chair:[1.8,1.8,3.25]}
// The inspector and routing use one default. Missing models and pure lights
// have no footprint. Movement overrides never create or remove sight edges.
function sightFootprint(asset,spec){
 return Object.hasOwn(sizes,asset)||spec?.collision!=='none'&&spec?.mount==='ground'&&
  !spec.tags.some(k=>['floor','floor-decor','grass','foliage'].includes(k))
}
export function blocksMovement(f){
 if(f.rail)return f.blocksMovement!==false
 const asset=legacyName(f)??f.asset,spec=catalog.get(f.asset)
 if(!f.mount||!spec&&!Object.hasOwn(sizes,asset))return null
 if(typeof f.blocksMovement==='boolean')return f.blocksMovement
 return sightFootprint(asset,spec)&&!yieldingProps.has(asset)&&!spec?.tags.some(tag=>yieldingTags.has(tag))
}
export function footprint(f){
 const spec=legacyName(f)?null:catalog.get(f.asset),[x,y,z]=spec?.physicalSizeFeetXYZ??[0,0,0]
 // The crosshead is above the walking lane. Use the foot for walking clearance.
 if(spec?.tags.includes('brace')&&spec.tags.includes('auto-fit'))return {w:z,d0:z,d:z,h:y,original:y}
 const [w,d,h]=sizes[legacyName(f)??f.asset]??[x,z,y],r=(f.roll??0)*Math.PI/180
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
 const volumes=new Map(),corners=[],edges=[],floors=[],flights=[],entries=new Map(),widths=new Map(),bins=new Map()
 function addVolume(box){
  const dx=Math.abs(box.c)*box.w+Math.abs(box.s)*box.d,dz=Math.abs(box.c)*box.d+Math.abs(box.s)*box.w
  for(let x=Math.floor((box.x-dx)/10);x<=Math.floor((box.x+dx)/10);x++)
   for(let z=Math.floor((box.z-dz)/10);z<=Math.floor((box.z+dz)/10);z++){
    const k=x+':'+z
    if(!volumes.has(k))volumes.set(k,[])
    volumes.get(k).push(box)
   }
 }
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
   for(const t of o.stairs.steps??[]){
    const c=Math.cos(t.angle??0),s=Math.sin(t.angle??0)
    addVolume({x:t.x,z:t.z,c,s,w:t.width/2,d:t.depth/2,base:o.stairStyle==='stone'||(o.stairs.filled??o.filled)?o.y:t.y-1,top:t.y,step:true})
    // Tight turns around a stair mouth often fit between grid nodes.
    if(t===o.stairs.steps[0]||t===o.stairs.steps.at(-1)){
     const along=(t===o.stairs.steps[0]?-1:1)*t.width/2
     for(const side of [-t.depth/2,t.depth/2])corners.push({x:t.x+c*along-s*side,z:t.z+s*along+c*side,y:t.y})
    }
   }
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
    const cut=opening.type==='breach'
    const width=cut?cutWidth(o,opening,offset,len):opening.width
    const lo=opening.distance-offset-width/2,hi=lo+width
    if(lo<last-(cut?1e-6:0)||hi>len)continue
    solid(last,lo)
    if(cut){
     edge(at(lo),at(hi),.5,o.y,o.y+o.rise,'breach')
     edges.at(-1).cut={rows:opening.breach.profile,lo:opening.distance-width/2,width}
     last=hi
     continue
    }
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
  for(const d of list)if(!d.open){
   edge(d.hinge,d.closed,0,d.hinge.y,d.hinge.y+d.height,'door')
   if(d.bars===true)edges.at(-1).bars=true
  }
 }
 doors(map.doors)
 for(const f of map.fixtures){
  if(f.rail)for(const {p,q,post} of railRuns(map.objects,f,map.fixtures)){
   if(!post)edge(p,q,.1,Math.min(p.y,q.y)-1.26,Math.max(p.y,q.y)+.1,blocksMovement(f)?'rail':'seat')
  }
  const asset=legacyName(f)??f.asset
  const spec=catalog.get(f.asset),tags=spec?.tags??[]
  const passable=!blocksMovement(f),sight=sightFootprint(asset,spec)
  if(!f.mount||f.rail||passable&&!sight)continue
  let {w,d,h}=footprint(f)
  const {center:p,heading:r=0,scale:s=1}=f.mount
  if(!tags.includes('log')&&(tags.includes('tree')||tags.includes('trees')))w=d=Math.min(2.4,Math.min(w,d)*.17)
  if(!w||!d||!h)continue
  const box={x:p.x,z:p.z,c:Math.cos(r),s:Math.sin(r),w:w*s/2,d:d*s/2,base:p.y,top:p.y+(f.height??h*s)}
  if(!passable)addVolume(box)
  const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>({
   x:p.x+s*(a*w*Math.cos(r)-b*d*Math.sin(r))/2,y:p.y,z:p.z+s*(a*w*Math.sin(r)+b*d*Math.cos(r))/2}))
  points.forEach((a,i)=>{
   edge(a,points[(i+1)%4],0,p.y,box.top,passable?'seat':'prop')
   if(!passable)edges.at(-1).box=box
   if(!sight)edges.at(-1).movementOnly=true
  })
 }
 const decks=cellarDecks(map).map(polygon)
 const excavated=p=>decks.some(poly=>inside(p,poly))
 // Below grade the authored underground level owns its walking surface.
 // A tunnel may extend beyond the building, under intact terrain. Keep
 // its roof intact for above-ground navigation at the same coordinates.
 const underground=map.undergroundFloors?.some(f=>f.y<0&&f.underground)
 const below=p=>underground&&p.y<0&&undergroundAt(map,p.y)&&floors.some(f=>
  f.y<0&&f.y<=p.y+1.01&&inside(p,f.poly)&&!f.cuts.some(c=>inside(p,c)))
 function surface(p){
  let y=null
  const t=map.terrain
  if(!excavated(p)&&!below(p))y=terrainHeight(t,p,faces)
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
  fn.glass=!!lids.length||near.some(e=>e.type==='glass'||e.bars)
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
   if(e.movementOnly||e.type==='void'||(sight&&(e.type==='glass'||e.bars)))continue
   const dy=b.y-a.y
   if(Math.min(a.y,b.y)>e.top||Math.max(a.y,b.y)<e.base)continue
   if(Math.min(a.x,b.x)>e.right||Math.max(a.x,b.x)<e.left||Math.min(a.z,b.z)>e.back||Math.max(a.z,b.z)<e.front)continue
   if(e.cut){if(breachHit(e,a,b))return false;continue}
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
 const onTerrain=p=>!excavated(p)&&!below(p)&&Math.abs(p.y-(terrainHeight(map.terrain,p,faces)??Infinity))<.11
 // A walkable slab wins a height tie for display. The movement tolerance
 // alone would drape the guide beneath a floor on a shallow hillside.
 const guideOnTerrain=p=>onTerrain(p)&&!floors.some(f=>
  !f.noWalk&&Math.abs(f.y-p.y)<=eps&&inside(p,f.poly)&&!f.cuts.some(c=>inside(p,c)))
 function overlaps(box,p,r,h){
  if(p.y>=box.top-eps||p.y+h<=box.base+eps)return false
  const x=p.x-box.x,z=p.z-box.z
  const u=Math.abs(x*box.c+z*box.s)-box.w,v=Math.abs(z*box.c-x*box.s)-box.d
  return u<0&&v<0||Math.max(0,u)**2+Math.max(0,v)**2<(r-eps)**2
 }
 // Only the actual start grants exemptions. Search nodes cannot acquire
 // new ones and later routes share no mutable collision state.
 function departure(a,b,r,h,fly){
  const skip=new Set(),radius=fly?r:Math.max(0,r-.01)
  for(let x=Math.floor((a.x-r)/10);x<=Math.floor((a.x+r)/10);x++)
   for(let z=Math.floor((a.z-r)/10);z<=Math.floor((a.z+r)/10);z++){
    const key=x+':'+z
    for(const box of volumes.get(key)??[]){
     if(box.step||!overlaps(box,a,radius,h))continue
     if(overlaps(box,b,radius,h))return null
     skip.add(box)
    }
    // Brushing a wall is insufficient. Only a centre embedded in the
    // wall can leave that segment. Closed doors remain authoritative.
    for(const e of bins.get(key)??[]){
     if(e.type!=='solid'||!e.r||a.y>=e.top||a.y+h<=e.base||pointGap(a,e.a,e.b)>=e.r)continue
     if(b.y<e.top&&b.y+h>e.base&&pointGap(b,e.a,e.b)<r+e.r-eps)return null
     skip.add(e)
    }
   }
  return skip
 }
 function walk(a,b,r,h,others=[],skip){
  const t=map.terrain
  const follows=t?.samples&&onTerrain(a)&&onTerrain(b)
  if(Math.abs(a.y-b.y)>1.01&&!follows)return false
  const n=a===b?0:Math.max(1,Math.ceil(flat(a,b)*2))
  const nearby=new Set(),boxes=new Set()
  let low=Infinity,high=-Infinity
  const left=Math.min(a.x,b.x)-r,right=Math.max(a.x,b.x)+r,front=Math.min(a.z,b.z)-r,back=Math.max(a.z,b.z)+r
  // Visit just the swept strip. A long diagonal must not scan every
  // occupied cell of a rectangular map on each line-of-sight shortcut.
  for(let x=Math.floor(left/10);x<=Math.floor(right/10);x++){
   const at=x=>a.z+(b.z-a.z)*Math.min(1,Math.max(0,(x-a.x)/(b.x-a.x)))
   const z1=b.x===a.x?a.z:at(10*x-r),z2=b.x===a.x?b.z:at(10*x+10+r)
   for(let z=Math.floor((Math.min(z1,z2)-r)/10);z<=Math.floor((Math.max(z1,z2)+r)/10);z++){
    const key=x+':'+z
    for(const box of volumes.get(key)??[])if(!skip?.has(box))boxes.add(box)
    for(const e of bins.get(key)??[])if(e.type!=='seat'&&e.right>=left&&e.left<=right&&e.front<=back&&e.back>=front&&!skip?.has(e.box??e))nearby.add(e)
   }
  }
  let prior
  const cuts=follows?[...nearby].filter(e=>e.cut):[]
  for(let i=0;i<=n;i++){
   const p=mix(a,b,n?i/n:0),y=surface(p)
   if(y===null||!follows&&Math.abs(y-p.y)>1.01)return false
   const terrain=t?.samples&&terrainHeight(t,p,faces)
   if(follows){
    if(terrain==null||Math.abs(y-terrain)>.01)return false
    p.y=y
    for(const e of cuts)if(breachHit(e,prior??p,p,Math.max(0,r-eps),h))return false
    prior=p
   }
   low=Math.min(low,p.y);high=Math.max(high,p.y+h)
   for(const box of boxes)if(overlaps(box,p,box.step?r:Math.max(0,r-.01),h))return false
   if(floors.some(f=>f.solid&&p.y<f.y-eps&&p.y+h>f.base+eps&&inside(p,f.poly)&&!f.cuts.some(c=>inside(p,c))))return false
   if(y===terrain){
    // Points on the far border belong to the last authored cell.
    const x=Math.min(p.x,t.west+t.w-eps),z=Math.min(p.z,t.south+t.h-eps)
    if(cliff(t,x,z,faces)||slope(t,x,z)>(t.walkLimit??60))return false
   }
  }
  for(const e of nearby){
   if(e.base>=high||e.top<=low)continue
   if(e.cut){if(!follows&&breachHit(e,a,b,Math.max(0,r-eps),h))return false;continue}
   // Furniture transforms from Unity can drift by fractions of a board pixel.
   if(segmentGap(a,b,e.a,e.b)<r+e.r-(e.type==='prop'?.01:eps))return false
  }
  return !others.some(t=>t.y<high&&t.y+t.height>low&&pointGap(t,a,b)<r+t.radius-eps)
 }
 function landings(stops,r=2.5,h=5){
  const at=(p,q,y)=>{
   const point=extra=>{
    const v=mix({...p,y},{...q,y},-(r+.55+extra)/flat(p,q))
    // A raised entry meets the sampled ground, not the nominal grid plane.
    if(entries.has(stops)&&p===stops[0]){
     const height=terrainHeight(map.terrain,v,faces)
     if(height!=null&&Math.abs(height-y)<=1.01&&surface(v)===height)v.y=height
    }
    return v
   }
   const nominal=point(0)
   // At a stair mouth the parallel trim may still overlap a nominal
   // landing. Extend along the flight axis until a full-size token fits.
   if(!walk(nominal,nominal,r,h))for(let extra=.25;extra<=r;extra+=.25){
    const next=point(extra)
    if(Math.abs((surface(next)??Infinity)-next.y)<eps&&walk(next,next,r,h))return next
   }
   return nominal
  }
  return [at(stops[0],stops[1],entries.get(stops)?.y??Math.floor(stops[0].y)),at(stops.at(-1),stops.at(-2),stops.at(-1).y)]
 }
 // Only an authored stair chain can use the nominal square between
 // wall centrelines. The approach and departure still use full walk().
 function stairClear(a,b,stops,r,h,others,skip){
  if(widths.get(stops)<2*r-eps)return false
  const top=stops.at(-1),low=Math.min(a.y,b.y),high=Math.max(a.y,b.y)+h
  for(const e of edges){
   if(e.type==='seat'||e.base>=high-eps||e.top<=low+eps||e.type==='void'||skip.has(e.box??e))continue
   if(e.type==='foundation'&&entries.get(stops)?.stairs.slab===e.foundation)continue
   if(e.right<Math.min(a.x,b.x)-r||e.left>Math.max(a.x,b.x)+r||e.front>Math.max(a.z,b.z)+r||e.back<Math.min(a.z,b.z)-r)continue
   if(e.cut){if(breachHit(e,a,b,Math.max(0,r-eps),h))return false;continue}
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
 // The native token centre is rounded to a board pixel after a move.
 // Retain the transverse coordinate within one rounding tolerance.
 const axes=new Map()
 for(const stops of entries.keys()){
  const origin=stops[0],top=stops.at(-1),len=flat(origin,top)
  if(len>eps)axes.set(stops,{origin,x:-(top.z-origin.z)/len,z:(top.x-origin.x)/len,half:widths.get(stops)/2})
 }
 function lateral(axis,p){return (p.x-axis.origin.x)*axis.x+(p.z-axis.origin.z)*axis.z}
 function *entryAlternatives(p,r){
  for(const [stops,axis] of axes){
   const offset=lateral(axis,p),room=axis.half-r
   if(room<=0||Math.abs(offset)>axis.half+.04)continue
   const mid={x:p.x-axis.x*offset,y:p.y,z:p.z-axis.z*offset}
   if(!stops.some(q=>length(q,mid)<.06))continue
   const center=Math.max(-room,Math.min(room,offset))
   for(let i=0;i<=Math.min(12,Math.ceil(room*2));i++){
    for(const delta of i?[i*.5,-i*.5]:[0]){
     const d=center+delta
     if(Math.abs(d)>room||Math.abs(d-offset)<eps)continue
     yield {x:mid.x+axis.x*d,y:p.y,z:mid.z+axis.z*d}
    }
   }
   yield mid
   return
  }
 }
 let air
 function flight(){
  if(!air){
   // Keep intact ground above an underground room solid even when
   // flight within the room no longer collides with the ground plane.
   const caps=underground?lids.filter(l=>l.y===0).map(l=>({y:0,base:-.001,poly:l.poly,cuts:l.holes})):[]
   air=airspace(map,edges,caps.length?floors.concat(caps):floors,
    p=>excavated(p)||below(p)?null:terrainHeight(map.terrain,p,faces),{inside,mix,gap:segmentGap,length})
  }
  return air
 }
 function plan(a,b,r=2.5,h=5,others=[],mode='walk',blocked=[],work={left:7000}){
  const denied=new Set(blocked)
  const locked=blocked.length?map.rooms.filter(q=>denied.has(q.group)):[]
  const legal=(u,v)=>!locked.length||!crossesLocked(locked,[u,v],()=>true)
  if(others.some(t=>b.y<t.y+t.height&&b.y+h>t.y&&flat(b,t)<r+t.radius-eps))return null
  // Allies may cross a route but cannot share its destination.
  others=others.filter(t=>!t.passThrough&&!overlapsToken(a,r,h,t))
  const skip=departure(a,b,r,h,mode==='fly')
  if(!skip)return null
  if(mode==='fly')return flight().plan(a,b,r,h,others,legal,skip)
  // A native correction midway through a tread animation has a real
  // interpolated elevation. Accept only points along the authored path.
  // A generated entry is straight. Project onto its grade for the step
  // index, retaining lateral offset for movement along and across treads.
  function stairIndex(stops,p){
   const chain=chainFor(stops),axis=axes.get(stops)
   if(axis){
    const shift=lateral(axis,p)
    if(Math.abs(shift)>axis.half-r+.04)return null
    p={x:p.x-axis.x*shift,y:p.y,z:p.z-axis.z*shift}
   }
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
  const chains=new Map()
  function chainFor(stops){
   if(!chains.has(stops)){
    const [lo,hi]=landings(stops,r,h)
    const chain=[lo,...stops,hi]
    chains.set(stops,chain)
   }
   return chains.get(stops)
  }
  const grounded=p=>Math.abs((surface(p)??Infinity)-p.y)<.11||flights.some(stops=>stairIndex(stops,p)!==null)
  if(!grounded(a)||!grounded(b))return null
  const valid=(x,y)=>legal(x,y)&&walk(x,y,r,h,others,skip)
  const sameBand=(u,v)=>Math.abs(u.y-v.y)<=1.01||map.terrain?.samples&&onTerrain(u)&&onTerrain(v)
  // PlaneGeometry changes slope at cell boundaries and the u=v diagonal.
  // Keep true crests and hollows; an evenly sampled chord can miss them
  // and leave a redirected token hovering above or buried under the grade.
  function grade(result,a,b){
   const t=map.terrain,x=a.x-t.west,z=a.z-t.south,dx=b.x-a.x,dz=b.z-a.z
   const knots=[]
   function crossings(start,delta){
    const end=start+delta
    for(let i=Math.floor(Math.min(start,end))+1;i<Math.max(start,end);i++)knots.push((i-start)/delta)
   }
   crossings(x,dx);crossings(z,dz);crossings(x-z,dx-dz)
   knots.sort((a,b)=>a-b)
   let last=0,prev=0,q=a
   for(const k of [...knots,1]){
    if(k<1&&(k-prev<1e-8||1-k<1e-8))continue
    const v=k===1?b:mix(a,b,k)
    if(v!==b)v.y=terrainHeight(t,v,faces)
    const y=result.at(-1).y
    if(prev>last&&Math.abs(q.y-y-(v.y-y)*(prev-last)/(k-last))>1e-6){
     result.push(q);last=prev
    }
    q=v;prev=k
   }
   result.push(b)
  }
  function horizontal(start,end){
   if(!sameBand(start,end))return null
   const path=search(start,end)
   if(!path)return null
   const result=[start]
   for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],n=Math.ceil(length(a,b))
    if(map.terrain?.samples&&onTerrain(a)&&onTerrain(b)){grade(result,a,b);continue}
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
   // Try a coarse outdoor lattice before spending the shared budget on
   // one-foot cells. Every segment still passes the full swept walk test.
   if(flat(start,end)>32&&onTerrain(start)&&onTerrain(end)){
    const far=searchGrid(start,end,3,650)
    if(far)return far
   }
   return searchGrid(start,end,1,3500)
  }
  function searchGrid(start,end,stride,cap){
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
   for(let tries=0;open.length&&tries<cap&&work.left-- > 0;tries++){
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
    // Refine only near exposed stair corners. Retain coarse edges there,
    // both to leave the fine grid and to avoid penalising open approaches.
    const tight=corners.some(c=>Math.abs(c.y-p.y)<1.1&&flat(p,c)<r+1.7)
    for(let step=stride;step>=(stride===1&&tight?.25:stride);step/=4)
    for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
     const q={x:(Math.round(p.x/step)+x)*step,y:p.y,z:(Math.round(p.z/step)+z)*step}
     if((best.get(q.x+':'+q.z)??Infinity)<=node.g+flat(p,q))continue
     q.y=surface(q)
     if(q.y===null||flat(p,q)<eps||!valid(p,q))continue
     push(q,node.g+length(p,q),node)
    }
   }
   return null
  }
  if(sameBand(a,b)&&Math.abs((surface(a)??Infinity)-a.y)<.11&&Math.abs((surface(b)??Infinity)-b.y)<.11){
   const direct=horizontal(a,b)
   if(direct||!entries.size||Math.abs(a.y-b.y)<eps)return direct
  }
  // Search authored flights as a small graph. Each landing connects to
  // other reachable mouths on its storey, never by a straight vertical hop.
  // Reuse the same bounded horizontal search across connected flights.
  const queue=[[a]],seen=new Set()
  for(const route of queue){
   const from=route.at(-1)
   for(const stops of flights){
    const chain=chainFor(stops),last=chain.length-1
    const start=stairIndex(stops,from),goal=stairIndex(stops,b)
    for(const i of start==null?[0,last]:[start]){
     if(start==null&&goal==null&&seen.has(chain[last-i]))continue
     const approach=start==null?horizontal(from,chain[i]):[from]
     if(!approach)continue
     for(const j of goal==null?[0,last]:[goal]){
      const axis=axes.get(stops)
      if(i===j&&(!axis||start==null||goal==null))continue
      if(goal==null&&seen.has(chain[j]))continue
      const run=chain.slice(Math.floor(Math.min(i,j))+1,Math.ceil(Math.max(i,j)))
      if(i>j)run.reverse()
      const end=goal==null?chain[j]:b
      if(axis&&run.length){
       const left=lateral(axis,approach.at(-1)),right=lateral(axis,end)
       for(let k=0;k<run.length;k++){
        const offset=left+(right-left)*(k+1)/(run.length+1)
        const p=run[k]
        if(Math.abs(offset)>eps)run[k]={x:p.x+axis.x*offset,y:p.y,z:p.z+axis.z*offset}
       }
      }
      const crossing=[approach.at(-1),...run,end]
      if(crossing.some((p,k)=>k&&(!legal(crossing[k-1],p)||!stairClear(crossing[k-1],p,stops,r,h,others,skip))))continue
      const path=[...route,...approach.slice(1),...run,end]
      if(goal!=null)return path
      seen.add(end)
      const exit=horizontal(end,b)
      if(exit)return [...path,...exit.slice(1)]
      queue.push(path)
     }
    }
   }
  }
  return null
 }
 return {surface,guideOnTerrain,walk,clear,plan,flight,edges,landings,doors,entryAlternatives}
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
 const expanded=blockers.filter(t=>!overlapsToken(start,start.radius,start.height,t)).map(b=>({...b,y:b.y-start.height+eps,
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
 if(!known(end))return null
 const height=Math.min(1,from.height/2)
 const clicked={...end,y:end.y+height}
 const candidates=[],work={left:3500}
 for(const p of geo.entryAlternatives(end,from.radius)){
  if(!known(p)||!geo.clear(clicked,{...p,y:p.y+height}))continue
  const path=geo.plan(from,p,from.radius,from.height,others,'walk',locked,work)
  if(path)return path
 }
 if(geo.walk(end,end,from.radius,from.height,others))return null
 const limit=Math.ceil(from.radius*2+3)
 for(let x=-limit;x<=limit;x++)for(let z=-limit;z<=limit;z++){
  const d=x*x+z*z
  if(!d||d>limit*limit)continue
  const p={...end,x:end.x+x,z:end.z+z}
  const surface=geo.surface(p)
  if(surface==null||Math.abs(surface-end.y)>Math.sqrt(d)*1.74+.01||levelAt(surface)!==levelAt(end.y))continue
  p.y=surface
  if(!known(p)||!geo.walk(p,p,from.radius,from.height,others))continue
  if(!geo.clear(clicked,{...p,y:p.y+height}))continue
  candidates.push({d,p,bias:length(from,p)})
 }
 candidates.sort((a,b)=>a.d-b.d||a.bias-b.bias)
 for(const {p} of candidates){
  const path=geo.plan(from,p,from.radius,from.height,others,'walk',locked,work)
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
