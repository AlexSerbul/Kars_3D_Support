import {roomAt,undergroundAt} from './rooms.mjs'

// The same straight wall can border several different pairs of rooms.
// Split its visual pieces at room boundaries, without changing collision.
export function wallSections(map,a,b,y,shell){
 const dx=b.x-a.x,dz=b.y-a.y,length=Math.hypot(dx,dz)
 if(!length)return []
 const u=dx/length,v=dz/length,cuts=[0,length]
 const add=t=>{if(t>.0001&&t<length-.0001)cuts.push(t)}
 const rooms=map.rooms??[]
 for(const r of shell?[...rooms,...shell.roofs,...shell.decks]:rooms){
  if(r.orphan||r.top!=null&&(y<r.y||y>=r.top))continue
  let last=r.points.at(-1)
  for(const p of r.points){
   const x=p.x-a.x,z=p.y-a.y,s=x*u+z*v,d=x*v-z*u
   if(Math.abs(d)<.0001)add(s)
   const prev=(last.x-a.x)*v-(last.y-a.y)*u
   if(prev*d<0)add(s+((last.x-p.x)*u+(last.y-p.y)*v)*d/(d-prev))
   last=p
  }
 }
 cuts.sort((a,b)=>a-b)
 const spans=[]
 for(let i=1;i<cuts.length;i++){
  const from=cuts[i-1],to=cuts[i]
  if(to-from<.0001)continue
  const t=(from+to)/2
  const side=k=>roomAt(map,{x:a.x+t*u+k*v,y,z:a.y+t*v-k*u})
  const left=side(-.6),right=side(.6)
  const sides=undergroundAt(map,y)||left&&right?[left,right]:null
  const outer=!!shell&&!(left&&right)&&boundary(shell,a.x+t*u,a.y+t*v,v,-u)
  const old=spans.at(-1)
  if(old&&(old.outer??false)===outer&&old.sides?.[0]===sides?.[0]&&old.sides?.[1]===sides?.[1])old.to=to
  else spans.push(outer?{from,to,sides,outer}:{from,to,sides})
 }
 return spans
}

export function covered(sides,status){
 return !!sides&&status?.get(sides[0])===0&&status.get(sides[1])===0
}
// Classify only the wall skin. A roof spans open atria where a deck alone
// would label an internal gallery partition as the outside of a building.
export function envelope(objects,y,rise,groups){
 const roofs=[],decks=[]
 for(const o of objects){
  if(!o.points?.length)continue
  if(o.roof&&Math.abs(o.y-y-rise)<.05)roofs.push(o)
  else if((o.kind==='Floor'||o.kind==='Foundation')&&Math.abs(o.y-y)<.05)decks.push(o)
 }
 return {roofs,decks,groups}
}
// Adjacent pieces of a ceiling must appear together. Use the perimeter,
// keeping cutouts in the actual geometry. A corner alone is not a join.
export function ceilingGroups(objects){
 const groups=new Map(),active=[]
 const tiles=[]
 for(const o of objects){
  if(o.kind!=='Floor'||!o.id||!o.points?.length)continue
  let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity
  for(const p of o.points){
   x0=Math.min(x0,p.x);x1=Math.max(x1,p.x)
   z0=Math.min(z0,p.y);z1=Math.max(z1,p.y)
  }
  tiles.push({o,x0,x1,z0,z1})
 }
 for(const tile of tiles.sort((a,b)=>a.x0-b.x0)){
  let set=new Set([tile.o.id])
  groups.set(tile.o.id,set)
  for(let i=active.length-1;i>=0;i--){
   const t=active[i]
   if(t.x1<tile.x0-.001){active[i]=active.at(-1);active.pop();continue}
   if(t.z1<tile.z0-.001||tile.z1<t.z0-.001||Math.abs(t.o.y-tile.o.y)>.001)continue
   let prev=groups.get(t.o.id)
   if(prev===set||!sharesEdge(tile.o.points,t.o.points))continue
   if(prev.size>set.size)[prev,set]=[set,prev]
   for(const id of prev){groups.set(id,set);set.add(id)}
  }
  active.push(tile)
 }
 // One material batch key per connected deck, even for a facade
 // spanning many slabs. The identity of each pickable slab stays intact.
 for(const [id,set] of groups)groups.set(id,set.values().next().value)
 return groups
}
function sharesEdge(a,b){
 for(let i=0;i<a.length;i++){
  const p=a[i],q=a[(i+1)%a.length]
  const dx=q.x-p.x,dz=q.y-p.y,len=Math.hypot(dx,dz)
  if(len<.001)continue
  const along=r=>((r.x-p.x)*dx+(r.y-p.y)*dz)/len
  const near=r=>Math.abs((r.x-p.x)*dz-(r.y-p.y)*dx)<=len*.001
  for(let j=0;j<b.length;j++){
   const r=b[j],s=b[(j+1)%b.length]
   if(!near(r)||!near(s))continue
   const u=along(r),v=along(s)
   if(Math.min(len,Math.max(u,v))-Math.max(0,Math.min(u,v))>.001)return true
  }
 }
 return false
}
function boundary(shell,x,z,nx,nz){
 function has({points},d){
  const u=x+nx*d,v=z+nz*d
  let hit=false,q=points.at(-1)
  for(const p of points){
   if((p.y>v)!==(q.y>v)&&u<(q.x-p.x)*(v-p.y)/(q.y-p.y)+p.x)hit=!hit
   q=p
  }
  return hit
 }
 for(const group of [shell.roofs,shell.decks]){
  const a=group.find(r=>has(r,.6)),b=group.find(r=>has(r,-.6))
  if(a&&b)return false
  if(a||b)return shell.groups?.get((a||b).id)??(a||b).id??true
 }
 return false
}
