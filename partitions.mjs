import {roomAt,undergroundAt} from './rooms.mjs'

// The same straight wall can border several different pairs of rooms.
// Split its visual pieces at room boundaries, without changing collision.
export function wallSections(map,a,b,y){
 const dx=b.x-a.x,dz=b.y-a.y,length=Math.hypot(dx,dz)
 if(!length)return []
 const u=dx/length,v=dz/length,cuts=[0,length]
 const add=t=>{if(t>.0001&&t<length-.0001)cuts.push(t)}
 for(const r of map.rooms??[]){
  if(r.orphan||y<r.y||y>=r.top)continue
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
  const old=spans.at(-1)
  if(old&&old.sides?.[0]===sides?.[0]&&old.sides?.[1]===sides?.[1])old.to=to
  else spans.push({from,to,sides})
 }
 return spans
}

export function covered(sides,status){
 return !!sides&&status?.get(sides[0])===0&&status.get(sides[1])===0
}