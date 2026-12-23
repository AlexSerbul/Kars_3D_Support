import {id} from './scene.mjs'
import {center,distance,flankGeometry} from './spatial.mjs'

export const tolerance=()=>game.settings.get(id,'tolerance')
export const reachOf=t=>t.actor.getReach?.({action:'attack'})??0
export function melee({body,allowed,clear}){
 const originals=new Map()
 function attach(t){
  if(originals.has(t)||!t.actor?.isOfType('creature'))return
  const {canFlank,distanceTo,onOppositeSides,isFlanking}=t
  // PF2e supplies the attack's actual reach, team rules, Gang Up and
  // ephemeral Off-Guard. Only replace the spatial tests for this board.
  const overrides={
   distanceTo(other,opts){
    if(this===other||!other?.document||!other.actor?.isOfType('creature')||this.document.width<1||other.document.width<1)return distanceTo.call(this,other,opts)
    return distance(body(this),body(other))
   },
   canFlank(other,ctx={}){
    if(!allowed(this)||!allowed(other))return false
    const reach=ctx.reach??reachOf(this)
    return canFlank.call(this,other,{...ctx,reach:reach+tolerance()})&&clear(center(body(this)),center(body(other)))
   },
   onOppositeSides(a,b,foe){
    if(![a,b,foe].every(allowed))return false
    if([a,b,foe].some(x=>x.document.width<1))return onOppositeSides.call(this,a,b,foe)
    return flankGeometry(body(a),body(b),body(foe))
   },
   isFlanking(other,ctx={}){
    if(!allowed(this)||!allowed(other))return false
    const ruling=other.document.getFlag(id,'flank')?.[this.id]
    if(typeof ruling==='boolean')return ruling
    return isFlanking.call(this,other,ctx)
   }
  }
  const previous=new Map()
  for(const [k,fn] of Object.entries(overrides)){
   previous.set(k,Object.getOwnPropertyDescriptor(t,k))
   t[k]=fn
  }
  originals.set(t,()=>{
   for(const [k,prior] of previous){
    if(t[k]!==overrides[k])continue
    if(prior)Object.defineProperty(t,k,prior)
    else delete t[k]
   }
  })
 }
 function update(tokens){
  for(const [t,restore] of originals)if(!tokens.includes(t)){restore();originals.delete(t)}
  for(const t of tokens)attach(t)
 }
 return {update}
}

import * as T from './three.module.js'
export function guides({v,body,allowed}){
 const layer=new T.Group()
 v.space.add(layer)
 let key=''
 const turquoise=new T.MeshBasicMaterial({color:0x21eed4,transparent:true,opacity:.46,side:T.DoubleSide,depthWrite:false})
 const boundary=new T.LineBasicMaterial({color:0x59ffe3})
 const range=new T.MeshBasicMaterial({color:0xf4e3b5,transparent:true,opacity:.75,side:T.DoubleSide,depthWrite:false})
 const fill=new T.MeshBasicMaterial({color:0xf4e3b5,transparent:true,opacity:.07,side:T.DoubleSide,depthWrite:false})
 function clear(){
  for(const m of layer.children)m.geometry.dispose()
  layer.clear();key=''
 }
 function mark(t,planning){
  const a=body(t)
  const r=a.radius+Math.max(0,reachOf(t)-5+tolerance())
  const draw=(inner,mat)=>{
   const m=new T.Mesh(new T.RingGeometry(inner,r,96).rotateX(-Math.PI/2),mat)
   m.position.set(a.x,a.y+.058,-a.z);layer.add(m)
  }
  draw(r-.045,range)
  if(planning)draw(0,fill)
 }
 function zones(t,tokens,geo){
  if(!t.actor.isOfType('creature'))return
  const mover=body(t),reach=reachOf(t)+tolerance()
  const units=tokens.filter(o=>o!==t)
  const others=units.map(body),cells=new Map(),step=.125
  for(const foe of units){
   if(!t.canFlank(foe,{reach:Infinity}))continue
   const allies=units.filter(u=>u.actor.isAllyOf(t.actor)&&u.canFlank(foe)).map(body)
   if(!allies.length)continue
   const f=body(foe),r=f.radius+mover.radius+reach-5
   for(let i=Math.floor((f.x-r)/step);i<=(f.x+r)/step;i++)
   for(let j=Math.floor((f.z-r)/step);j<=(f.z+r)/step;j++){
    const p={...mover,x:(i+.5)*step,z:(j+.5)*step,y:f.y}
    const d=Math.hypot(p.x-f.x,p.z-f.z)
    if(d>r||d<f.radius+p.radius)continue
    p.y=geo.surface(p)
    if(p.y==null||distance(p,f)>reach||!allies.some(a=>flankGeometry(p,a,f)))continue
    if(!geo.walk(p,p,p.radius,p.height,others)||!geo.clear(center(p),center(f)))continue
    cells.set([i,j,p.y].join(),[i,j,p.y])
   }
  }
  const faces=[],lines=[]
  for(const [i,j,y] of cells.values()){
   const corners=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([x,z])=>[x*step,y+.085,-z*step])
   for(const n of [0,1,2,2,3,0])faces.push(...corners[n])
   for(const [n,[dx,dz]] of [[0,-1],[1,0],[0,1],[-1,0]].entries()){
    if(!cells.has([i+dx,j+dz,y].join()))lines.push(...corners[n],...corners[(n+1)%4])
   }
  }
  if(!faces.length)return
  const mesh=values=>new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(values,3))
  layer.add(new T.Mesh(mesh(faces),turquoise),new T.LineSegments(mesh(lines),boundary))
 }
 return {clear,update(selected,hover,planning,geo){
  const tokens=canvas.tokens.placeables.filter(t=>allowed(t)&&v.pawns.get(t.id)?.visible&&t.actor.isOfType('creature'))
  const shown=tokens.filter(t=>t===selected||t===hover||game.user.targets.has(t))
  const next=JSON.stringify([planning,selected?.id,shown.map(t=>t.id),tolerance(),tokens.map(t=>[t.id,body(t),reachOf(t),t.actor.canAttack,t.actor.alliance])])
  if(key===next)return
  clear();key=next
  for(const t of (planning?tokens:shown))mark(t,planning)
  if(planning&&selected)zones(selected,tokens,geo)
  v.invalidate()
 }}
}
