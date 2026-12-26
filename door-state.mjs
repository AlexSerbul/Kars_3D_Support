import {roomAt} from './rooms.mjs'
const namespace='kars-3d-support'
const marker='playDoor'
// A double opening has two physical leaves, one interaction and one
// authoritative state. Never pair unrelated doors by proximity.
export function leavesFor(map,d){
 if(!d?.double||!d.opening)return [d]
 const pair=map.doors.filter(x=>x.double&&x.opening===d.opening)
 return pair.length===2?pair:[d]
}
export function sides(map,d){
 const group=leavesFor(map,d)
 if(group.length===1)return leafSides(map,d)
 const pair=leafSides(map,group[0]),other=leafSides(map,group[1])
 if(pair&&other&&pair.every(g=>other.includes(g)))return pair
}
function leafSides(map,d){
 if(!d?.opening||d.secret||d.locked||!map.rooms?.length)return
 const portals=map.portals?.filter(p=>p.opening===d.opening&&!p.disabled&&!p.orphan)
 if(portals?.length!==1||portals[0].window)return
 const portal=portals[0]
 const resolve=id=>id!=='outside'&&map.rooms.find(r=>!r.orphan&&r.id===id)?.group
 const from=resolve(portal.fromOverride??portal.from),to=resolve(portal.toOverride??portal.to)
 if(!from||!to||from===to)return
 const a=d.hinge,b=d.closed,x=b.x-a.x,z=b.z-a.z,w=Math.hypot(x,z)
 if(!w)return
 // An authored connection alone cannot authorize an unrelated opening.
 const groups=[-.7,.7].map(r=>{
  const at={x:(a.x+b.x)/2+r*z/w,y:a.y+.1,z:(a.z+b.z)/2-r*x/w}
  const hits=new Set(map.rooms.map(room=>roomAt({rooms:[room]},at)).filter(Boolean))
  return hits.size===1?[...hits][0]:null
 })
 if(groups.includes(from)&&groups.includes(to))return groups
}
export function tagged(wall){
 const tag=wall.flags?.[namespace]?.[marker]
 return tag?.version===1&&typeof tag.leaf==='string'?tag:null
}
function stamp(scene,map,d,pair){
 return {version:1,scene:scene.id,leaf:d.id,revision:map.revision,
  binding:JSON.stringify([d.opening,d.hinge,d.closed,d.swung,d.height,d.open,pair])}
}
function matches(wall,tag){
 const data=tagged(wall)
 return data?.scene===tag.scene&&data.revision===tag.revision&&data.leaf===tag.leaf&&data.binding===tag.binding&&
  wall.door===1&&(wall.ds===0||wall.ds===1)&&![wall.move,wall.light,wall.sight,wall.sound].some(Boolean)&&
  wall.c.every(n=>n<0)
}
export function backing(scene,d){
 const map=scene.getFlag(namespace,'scene'),hit=map?.doors.find(l=>l.id===d.id)
 const leaf=hit&&leavesFor(map,hit)[0],pair=leaf&&sides(map,leaf)
 if(!pair)return
 const walls=scene.walls.filter(w=>tagged(w)?.leaf===leaf.id)
 if(walls.length===1&&matches(walls[0],stamp(scene,map,leaf,pair)))return walls[0]
}
export function applyDoors(scene,map){
 for(const d of map.doors??[]){
  const group=leavesFor(map,d)
  if(group[0]!==d)continue
  const wall=scene.walls?.size&&backing(scene,d)
  const open=wall?wall.ds===1:group.some(x=>x.open)
  for(const leaf of group)leaf.open=open
 }
 return map
}
// Native Wall.ds is the only player write. The active GM binds off-map,
// nonblocking door documents to a specific scene, revision and aperture.
const preparing=new WeakMap()
export function prepare(scene,active,publish){
 if(!active())return
 const job=preparing.get(scene)
 if(job){job.repeat=true;return}
 const state={repeat:false}
 preparing.set(scene,state)
 async function run(){
  do{
   state.repeat=false
   if(!active())break
   const map=scene.getFlag(namespace,'scene')
   if(!map)break
   const valid=()=>active()&&scene.getFlag(namespace,'scene')?.revision===map.revision
   const effective=applyDoors(scene,structuredClone(map))
   if(effective.doors.some((d,i)=>d.open!==map.doors[i].open)){
    await publish(scene,effective,map.revision)
    state.repeat=true
    continue
   }
   const old=new Set(scene.walls.filter(tagged)),create=[],update=[]
   for(const [i,d] of map.doors.entries()){
    if(leavesFor(map,d)[0]!==d)continue
    const pair=sides(map,d)
    if(!pair)continue
    const existing=[...old].find(w=>tagged(w).leaf===d.id)
    const tag=stamp(scene,map,d,pair)
    if(existing)old.delete(existing)
    if(existing&&matches(existing,tag))continue
    const x=-32000-i*4
    const data={c:[x,-32000,x+1,-32000],door:1,ds:d.open?1:0,move:0,light:0,sight:0,sound:0,
     flags:{[namespace]:{[marker]:tag}}}
    if(existing)update.push({...data,_id:existing.id})
    else create.push(data)
   }
   if(old.size&&valid())await scene.deleteEmbeddedDocuments('Wall',[...old].map(w=>w.id))
   if(update.length&&valid())await scene.updateEmbeddedDocuments('Wall',update)
   if(create.length&&valid())await scene.createEmbeddedDocuments('Wall',create)
  }while(state.repeat)
 }
 run().catch(e=>{console.warn('Kars door preparation failed',e);ui.notifications.warn('Doors without a GM are unavailable on this scene.')})
  .finally(()=>preparing.delete(scene))
}