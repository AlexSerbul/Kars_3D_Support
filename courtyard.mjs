// Plane and witnesses are derived from the authored room, never from
// camera state. An intersection with the rim alone has no visible area.
function inside(points,x,z){
 let hit=false,a=points.at(-1)
 for(const b of points){
  const dx=b.x-a.x,dz=b.y-a.y
  if(Math.abs(dx*(z-a.y)-dz*(x-a.x))<1e-7&&
   (x-a.x)*(x-b.x)+(z-a.y)*(z-b.y)<=0)return false
  if((a.y>z)!==(b.y>z)&&x<a.x+(z-a.y)*dx/dz)hit=!hit
  a=b
 }
 return hit
}
export function courtOpenings(map){
 const result=[]
 for(const r of map.rooms??[]){
  if(r.orphan||r.openTop!==true||!r.group||!(r.top>r.y)||!(r.points?.length>=3))continue
  const xs=r.points.map(p=>p.x),zs=r.points.map(p=>p.y)
  const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,d=Math.max(...zs)-z
  const witnesses=[]
  function add(u,v){
   if(!inside(r.points,u,v))return
   for(const h of [.25,.65])witnesses.push({x:u,y:r.y+h*(r.top-r.y),z:v})
  }
  for(const u of [.5,.1,.9,.3,.7])for(const v of [.5,.1,.9,.3,.7])add(x+w*u,z+d*v)
  // Include narrow wings of concave courtyards missed by the lattice.
  let a=r.points.at(-1)
  for(const b of r.points){
   const dx=b.x-a.x,dz=b.y-a.y,k=.1/(Math.hypot(dx,dz)||1)
   for(const s of [k,-k])add((a.x+b.x)/2-s*dz,(a.y+b.y)/2+s*dx)
   a=b
  }
  result.push({from:'outside',to:r.group,top:r.top,polygon:r.points,witnesses})
 }
 return result
}
export function throughTop(a,b,p){
 if((a.y>p.top)===(b.y>p.top)||a.y===p.top||b.y===p.top)return
 const t=(p.top-a.y)/(b.y-a.y)
 if(inside(p.polygon,a.x+t*(b.x-a.x),a.z+t*(b.z-a.z)))return t
}