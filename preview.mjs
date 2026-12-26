import * as T from './three.module.js'
import {dress,release} from './models.mjs'

// Local only. Never register a preview as a pawn, pick target or shadow caster.
export function miniaturePreview(v){
 let pawn,heading,key,disposed=false
 function clear(){
  if(!pawn)return
  release(pawn)
  pawn.removeFromParent()
  for(const m of pawn.children.slice(0,3))m.material.dispose()
  pawn.children[2].geometry.dispose()
  for(const m of heading.children){m.geometry.dispose();m.material.dispose()}
  pawn=heading=key=null
  v.invalidate()
 }
 function show(t,p,yaw=-(t?.rotation||0)*Math.PI/180){
  if(disposed||!game.user.isGM||!t||t.team===3||![p?.x,p?.y,p?.z,yaw,t.height,t.diameter].every(Number.isFinite)){
   clear();return false
  }
  const h=t.height*(t.small?2/3:1),d=v.miniDiameter(t)
  const next=JSON.stringify([t.id,h,d,t.model,t.pose,t.rotation])
  if(next!==key){
   clear()
   key=next
   pawn=new T.Group()
   const cylinder=new T.CylinderGeometry(.5,.5,1,32)
   for(const [b,y,color] of [[.06,.03,0x1c2025],[.04,.08,0xf4bf69],[.9,.55,0xe6dfc8]]){
    const m=new T.Mesh(cylinder,new T.MeshStandardMaterial({color,depthWrite:false}))
    m.position.y=h*y;m.scale.set(d,h*b,d);pawn.add(m)
   }
   heading=new T.Group()
   const mark=()=>new T.MeshBasicMaterial({color:0x63ffeb,side:T.DoubleSide,depthWrite:false})
   const ring=new T.Mesh(new T.RingGeometry(.57,.61,48),mark())
   ring.rotation.x=-Math.PI/2
   const arrow=new T.BufferGeometry()
   arrow.setAttribute('position',new T.Float32BufferAttribute([-.18,0,.66,0,0,.96,.18,0,.66],3))
   heading.add(ring,new T.Mesh(arrow,mark()))
   heading.scale.setScalar(d);heading.position.y=.08
   pawn.add(heading)
   dress(pawn,{...t,height:h,ghost:true},()=>v.invalidate())
   v.space.add(pawn)
  }
  pawn.position.set(p.x,p.y,-p.z)
  pawn.userData.facingYaw=heading.rotation.y=yaw
  const model=pawn.children.find(o=>o.userData.figure)
  if(model)model.rotation.y=yaw+model.userData.offsetYaw
  v.invalidate()
  return true
 }
 return {show,clear,dispose(){clear();disposed=true}}
}