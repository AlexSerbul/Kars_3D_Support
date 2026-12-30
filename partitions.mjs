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
export function envelope(objects,y,rise){
 const roofs=[],decks=[]
 for(const o of objects){
  if(!o.points?.length)continue
  if(o.roof&&Math.abs(o.y-y-rise)<.05)roofs.push(o)
  else if((o.kind==='Floor'||o.kind==='Foundation')&&Math.abs(o.y-y)<.05)decks.push(o)
 }
 return {roofs,decks}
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
  if(a||b)return group===shell.roofs?((a||b).id??true):true
 }
 return false
}
