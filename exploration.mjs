import {roomAt,portalGraph} from './rooms.mjs'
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
export function discover(map,body,clear,count=5){
 const origin=roomAt(map,body)??'outside',found=new Set([origin])
 const index=new Map(map.portals?.map(p=>[p.id,p]))
 const portals=portalGraph(map).filter(g=>!g.ambiguous&&g.transmitsLight).map(g=>({...index.get(g.id),...g}))
 const rays=new Map()
 for(const eye of eyes(body).slice(0,count)){
  const usable=portals.filter(p=>!p.window||windowGap(eye,p.points,p.y,p.height)<=10+1e-7)
  for(const end of usable){
   const [a,b]=end.points
   samples:for(const t of [.5,.1,.9,.3,.7])for(const h of [.5,.15,.85]){
    if(found.has(end.from)&&found.has(end.to))break samples
    const point={x:a.x+(b.x-a.x)*t,y:end.y+end.height*h,z:a.y+(b.y-a.y)*t}
    const hits=[]
    for(const p of usable){
     const at=crossing(eye,point,p)
     if(at===-1){hits.length=0;break}
     if(at!=null)hits.push({p,at})
    }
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
