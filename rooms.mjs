export function roomAt(map,p){
 return map.rooms?.find(r=>{
  if(r.orphan||p.y<r.y||p.y>=r.top)return false
  let hit=false
  r.points.forEach((a,i)=>{const b=r.points[(i+1)%r.points.length]
   if((a.y>p.z)!=(b.y>p.z)&&p.x<a.x+(b.x-a.x)*(p.z-a.y)/(b.y-a.y))hit=!hit
  })
  return hit
 })?.group??null
}
export function portalGraph(map){
 const resolve=id=>id==='outside'?id:map.rooms?.find(r=>!r.orphan&&r.id===id)?.group
 return (map.portals??[]).filter(p=>!p.orphan&&!p.disabled).map(p=>{
  const from=resolve(p.fromOverride??p.from),to=resolve(p.toOverride??p.to)
  const leaves=p.opening?map.doors.filter(d=>d.opening===p.opening):[]
  const closed=leaves.length>0&&leaves.every(d=>!d.open)
  return {id:p.id,from,to,ambiguous:!from||!to||from===to,transmitsLight:!closed,window:!!p.window}
 })
}
export function zonesAt(map,p){
 return (map.zones??[]).filter(o=>{
  const xs=o.points.map(q=>q.x),zs=o.points.map(q=>q.y)
  const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,d=Math.max(...zs)-z
  const a=2*(p.x-x)/w-1,b=2*(p.z-z)/d-1,c=2*(p.y-o.y)/o.rise-1
  if(Math.abs(c)>1)return false
  return o.shape==='Box'?Math.abs(a)<=1&&Math.abs(b)<=1:a*a+b*b+(o.shape==='Sphere'?c*c:0)<=1
 })
}

// The GM sets discovery explicitly. An observer on the exposed side can
// see the leaf. The camera never counts as an observer.
export function concealed(map,d,eyes,userId){
 if(!d.secret||d.open||d.revealed?.includes(userId)||map.doors.some(other=>other.opening===d.opening&&other.open))return false
 if(!eyes.length||!['from','to'].includes(d.secretSide))return true
 const p=map.portals?.find(p=>p.opening===d.opening)
 if(!p)return true
 const [a,b]=p.points
 return !eyes.some(eye=>{
  const sign=(eye.x-a.x)*(b.y-a.y)-(eye.z-a.y)*(b.x-a.x)
  return eye.y>=p.y-1&&eye.y<p.y+p.height&&(d.secretSide==='from'?sign<0:sign>0)
 })
}
