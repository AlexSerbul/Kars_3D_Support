import {roomAt,portalGraph,undergroundAt} from './rooms.mjs'
import {courtOpenings,throughTop} from './courtyard.mjs'
import {eyes} from './spatial.mjs'

function windowGap(p,[a,b],y,h){
 const dx=b.x-a.x,dz=b.y-a.y
 const t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.z-a.y)*dz)/(dx*dx+dz*dz||1)))
 return Math.hypot(p.x-a.x-t*dx,p.z-a.y-t*dz,Math.max(y-p.y,0,p.y-y-h))
}
function insideAperture(p,s,y){
 if(!p.vertices?.length)return true
 const [u,v]=p.points,x=v.x-u.x,z=v.y-u.y
 const along=q=>((q.x-u.x)*x+(q.z-u.y)*z)/(x*x+z*z)
 let hit=false,a=p.vertices.at(-1)
 for(const b of p.vertices){
  if((a.y>y)!==(b.y>y)&&s<along(a)+(y-a.y)*(along(b)-along(a))/(b.y-a.y))hit=!hit
  a=b
 }
 return hit
}
function crossing(a,b,p){
 const [u,v]=p.points,x=v.x-u.x,z=v.y-u.y,dx=b.x-a.x,dz=b.z-a.z
 const det=dx*z-dz*x
 if(Math.abs(det)<1e-8)return
 const t=((u.x-a.x)*z-(u.y-a.z)*x)/det,s=((u.x-a.x)*dz-(u.y-a.z)*dx)/det
 const y=a.y+t*(b.y-a.y)
 if(t>=0&&t<=1.00001&&s>=0&&s<=1&&y>=p.y&&y<=p.y+p.height)return insideAperture(p,s,y)?t:-1
}
// A stairwell connects rooms only where an authored tread lies inside
// a corresponding slab cut. Sight still needs a clear physical ray.
function stairOpenings(map){
 const result=[]
 for(const {stairs:s} of map.objects??[]){
  if(!s?.cuts?.length)continue
  const floor=map.objects.find(o=>o.id===s.slab&&o.kind==='Floor')
  if(!floor)continue
  for(const c of s.cuts){
   const points=c.points??[{x:c.west,y:c.south},{x:c.east,y:c.south},{x:c.east,y:c.north},{x:c.west,y:c.north}]
   const aperture={rooms:[{group:true,points,y:-Infinity,top:Infinity}]}
   for(const t of s.stops){
    if(!roomAt(aperture,t))continue
    const low={...t,y:floor.y-.5},high={...t,y:floor.y+.5}
    const below=roomAt(map,low)
    // An open-air landing has no room record. Never interpret an
    // unassigned underground void as an outdoor source of sight.
    const above=roomAt(map,high)??(map.undergroundFloors?.length&&!undergroundAt(map,high.y)?'outside':null)
    if(below&&above&&below!==above)result.push({aperture,low,high,below,above,y:floor.y})
   }
  }
 }
 return result
}
function seeStairs(origin,found,body,eye,openings,clear){
 for(const {aperture,low,high,below,above,y} of openings){
  const up=origin===below,other=up?above:below
  if((!up&&origin!==above)||found.has(other))continue
  if(up&&eye.y<y)continue
  const target=up?high:low
  // On a tread the eye can already be upstairs while the feet are below.
  const start=up?body:eye
  if(start.y===target.y)continue
  const k=(y-start.y)/(target.y-start.y)
  if(k<0||k>1)continue
  const hit={x:start.x+k*(target.x-start.x),z:start.z+k*(target.z-start.z),y}
  if(!roomAt(aperture,hit))continue
  if(up&&(!roomAt(aperture,body)||!roomAt(aperture,eye)||!clear(body,eye,true)))continue
  if(clear(eye,target,true))found.add(other)
 }
}
export function apertures(map){
 const index=new Map(map.portals?.map(p=>[p.id,p]))
 const list=portalGraph(map).filter(g=>!g.ambiguous&&g.transmitsLight).map(g=>({...index.get(g.id),...g}))
 Object.defineProperty(list,"courts",{value:courtOpenings(map)})
 Object.defineProperty(list,"stairs",{value:stairOpenings(map)})
 return list
}
// Every eye-to-sample segment lies in the strip about the center ray.
// Include the crossing test's small allowance beyond the portal plane.
function candidates(eye,end,usable){
 if(usable.length<10)return usable
 const [a,b]=end.points
 const dx=(a.x+b.x)/2-eye.x,dz=(a.y+b.y)/2-eye.z
 const side=p=>(p.x-eye.x)*dz-(p.y-eye.z)*dx
 const width=Math.max(Math.abs(side(a)),Math.abs(side(b)))*1.00002+1e-7
 return usable.filter(p=>{
  const lo=side(p.points[0]),hi=side(p.points[1])
  return Math.min(lo,hi)<=width&&Math.max(lo,hi)>=-width
 })
}
export function discover(map,body,clear,count=5,portals=apertures(map)){
 const origin=roomAt(map,body)??'outside',found=new Set([origin])
 if(origin==='outside'&&map.undergroundFloors?.length&&undergroundAt(map,body.y))return new Set()
 const rays=new Map()
 const courts=portals.courts??courtOpenings(map)
 function addTops(eye,point,hits){
  for(const p of courts){
   const at=throughTop(eye,point,p)
   if(at!=null)hits.push({p,at})
  }
 }
 for(const eye of eyes(body).slice(0,count)){
  if(portals.stairs?.length)seeStairs(origin,found,body,eye,portals.stairs,clear)
  const usable=portals.filter(p=>!p.window||windowGap(eye,p.points,p.y,p.height)<=10+1e-7)
  for(const end of courts){
   if(found.has(end.to)||eye.y<=end.top)continue
   witness:for(const point of end.witnesses){
    if(throughTop(eye,point,end)==null||roomAt(map,point)!==end.to)continue
    const hits=[]
    addTops(eye,point,hits)
    for(const p of usable){
     const at=crossing(eye,point,p)
     if(at===-1)continue witness
     if(at!=null)hits.push({p,at})
    }
    let room=origin
    for(const {p} of hits.sort((a,b)=>a.at-b.at)){
     if(room!==p.from&&room!==p.to)continue witness
     room=room===p.from?p.to:p.from
    }
    if(room===end.to&&hits.at(-1).p===end&&clear(eye,point,true)){
     found.add(room);break
    }
   }
  }
  for(const end of usable){
   if(found.has(end.from)&&found.has(end.to))continue
   const [a,b]=end.points,near=candidates(eye,end,usable)
   samples:for(const t of [.5,.1,.9,.3,.7])for(const h of [.5,.15,.85]){
    if(found.has(end.from)&&found.has(end.to))break samples
    const point={x:a.x+(b.x-a.x)*t,y:end.y+end.height*h,z:a.y+(b.y-a.y)*t}
    const hits=[]
    for(const p of near){
     const at=crossing(eye,point,p)
     if(at===-1){hits.length=0;break}
     if(at!=null)hits.push({p,at})
    }
    if(hits.length&&courts.length)addTops(eye,point,hits)
    let room=origin
    for(const {p} of hits.sort((a,b)=>a.at-b.at)){
     if(room!==p.from&&room!==p.to)break
     room=room===p.from?p.to:p.from
     if(p!==end)continue
     if(!rays.has(end)){
      const target={x:(a.x+b.x)/2,z:(a.y+b.y)/2,radius:Math.hypot(a.x-b.x,a.y-b.y)/2}
      rays.set(end,clear.bundle?.(body,target)??clear)
     }
     if(rays.get(end)(eye,point,true))found.add(room)
     break
    }
   }
  }
 }
 return found
}
export function knowledge(map,observers,clear,memory={},policy={},discoveries){
 const bright=new Set(['outside']),known=new Set(memory.rooms??[])
 const tokens={...memory.tokens}
 for(const [id,shape] of observers){
  const seen=new Set(tokens[id]??[])
  for(const room of discoveries?.get(id)??discover(map,shape,clear)){
   if(policy[room]==='hide')continue
   bright.add(room);seen.add(room)
  }
  tokens[id]=[...seen]
  for(const room of seen)known.add(room)
 }
 const states=new Map()
 for(const r of map.rooms??[]){
  if(r.orphan)continue
  const key=r.group
  states.set(key,policy[key]==='hide'?0:bright.has(key)?2:known.has(key)||policy[key]==='reveal'?1:0)
 }
 return {states,memory:{rooms:[...known],tokens}}
}
