// Authored elevations are stable across native level IDs, renames and
// camera cutaways. The first interval extends below the lowest floor.
export function undergroundAt(map,y){
 const floors=map?.undergroundFloors
 if(!floors?.length)return map?.underground===true
 const i=floors.findLastIndex(f=>f.y<=y)
 return floors[Math.max(0,i)].underground
}
export function hasUnderground(map){
 const floors=map?.undergroundFloors
 return floors?.length?floors.some(f=>f.underground):map?.underground===true
}
export function roomState(map,states,p){
 return states.get(roomAt(map,p))??(undergroundAt(map,p.y)?0:2)
}
// A saved fog interval can outlive its slab. It remains a privacy
// boundary, but empty air must not cut off a flying miniature.
function deckElevations(map){
 const ys=new Set([0])
 for(const o of map.objects)if(o.kind==='Floor'||o.kind==='Foundation')ys.add(o.y)
 return [...ys].sort((a,b)=>a-b)
}
// Match Build's physical floor selector, including raised foundations.
// Manual elevations only participate in Build, never in Play or fog.
export function draftBands(map){
 const levels=map.undergroundFloors?.length?map.undergroundFloors.map(f=>f.y):deckElevations(map)
 const manual=(map.buildHierarchy?.floors??[]).map(f=>f.y).filter(Number.isFinite)
 return [...new Set([...levels,...manual])].sort((a,b)=>a-b).slice(1)
}
export function playElevations(map){
 // Low raised foundations share the outdoor ground cutaway in Play.
 // Keep explicit slabs, basements and underground privacy boundaries.
 const ys=deckElevations(map)
 if(map.undergroundFloors?.length)return ys
 const slabs=new Set(map.objects.filter(o=>o.kind==='Floor').map(o=>o.y))
 return ys.filter(y=>y<=0||y>5||slabs.has(y))
}
export function floorChanges(floors){
 return (floors??[]).filter((f,i)=>i&&f.underground!==floors[i-1].underground).map(f=>f.y)
}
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
  const closed=leaves.length>0&&leaves.every(d=>!d.open&&d.bars!==true)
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

// Check every interval cut by room boundaries, including narrow slivers
// between one-foot planner samples and vertical crossings during flight.
export function crossesLocked(rooms,points,locked){
 for(const room of rooms??[]){
  if(room.orphan||!locked(room.group))continue
  const single={rooms:[room]}
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i]
   if(Math.min(a.y,b.y)>=room.top||Math.max(a.y,b.y)<room.y)continue
   const dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y
   const times=[0,1]
   if(dy)for(const h of [room.y,room.top]){
    const t=(h-a.y)/dy;if(t>0&&t<1)times.push(t)
   }
   let prev=room.points.at(-1)
   for(const q of room.points){
    const x=q.x-prev.x,z=q.y-prev.y,det=dx*z-dz*x
    if(det){
     const t=((prev.x-a.x)*z-(prev.y-a.z)*x)/det
     const u=((prev.x-a.x)*dz-(prev.y-a.z)*dx)/det
     if(t>0&&t<1&&u>=0&&u<=1)times.push(t)
    }
    prev=q
   }
   times.sort((a,b)=>a-b)
   if(roomAt(single,b))return true
   for(let j=1;j<times.length;j++){
    const t=(times[j]+times[j-1])/2
    if(roomAt(single,{x:a.x+t*dx,y:a.y+t*dy,z:a.z+t*dz}))return true
   }
  }
 }
 return false
}

// A floor cutaway is local to its building. Caller already filtered tokens
// by native visibility, detection and room exploration.
export function openSky(map,p,limit){
 if(limit<=0||undergroundAt(map,p.y)||roomAt(map,p)!=null)return false
 for(const o of map.objects){
  if(!['Floor','Foundation','Roof','Gable'].includes(o.kind)||!o.points?.length||o.y<limit-.001)continue
  let inside=false
  for(let i=0,j=o.points.length-1;i<o.points.length;j=i++){
   const a=o.points[i],b=o.points[j]
   if((a.y>p.z)!==(b.y>p.z)&&p.x<(b.x-a.x)*(p.z-a.y)/(b.y-a.y)+a.x)inside=!inside
  }
  if(inside)return false
 }
 return true
}

// A compiled stair from a negative level into a surface deck opts that
// deck into terrain replacement. Ordinary elevated decks are untouched.
export function cellarDecks(map){
 if(!map.terrain||!map.undergroundFloors?.some(f=>f.y<0&&f.underground))return []
 const ids=new Set(map.objects.filter(o=>o.y<0&&o.stairs?.slab).map(o=>o.stairs.slab))
 return map.objects.filter(o=>o.kind==='Floor'&&o.y===0&&ids.has(o.id))
}
