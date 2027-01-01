import {baseShape} from './base-choice.mjs'
import * as T from './three.module.js'
import {applyTokenBase} from './token-base.mjs'
import {dress,release} from './models.mjs'
import {clone} from './SkeletonUtils.js'

// A move uses the already authorized, fitted figure. Only the transform
// hierarchy is private. Keep the transparent shader linked between gestures.
const materials=new WeakMap()
const trim=new T.MeshStandardMaterial({color:0xf4bf69,transparent:true,opacity:.36,depthWrite:false})
const bevel=new T.MeshStandardMaterial({vertexColors:true,transparent:true,opacity:.36,depthWrite:false})
const ink=new T.MeshBasicMaterial({color:0x63ffeb,side:T.DoubleSide,depthWrite:false})
const figure=p=>p?.children.find(c=>c.userData.figure)
function translucent(source){
 let mat=materials.get(source)
 if(!mat){
  mat=source.clone()
  mat.transparent=true;mat.opacity=.36
  materials.set(source,mat)
  function dispose(){
   source.removeEventListener('dispose',dispose)
   materials.delete(source);mat.dispose()
  }
  source.addEventListener('dispose',dispose)
 }
 return mat
}
// Compile together against the current scene lights, without an extra draw.
export function preparePreviews(renderer,scene,camera,pawns){
 if(!globalThis.game?.user?.isGM)return
 const batch=new T.Group()
 let baseGeometry
 for(const pawn of pawns.values()){
  if(pawn.userData.team===3)continue
  const group=figure(pawn)
  if(!group)continue
  baseGeometry??=pawn.children[0].geometry
  group.traverse(m=>{
   if(!m.isMesh||m.userData.tokenEffect||materials.has(m.material))return
   const sample=new T.Mesh(m.geometry,translucent(m.material))
   sample.isSkinnedMesh=m.isSkinnedMesh
   batch.add(sample)
  })
 }
 if(batch.children.length){
  const geometry=batch.children[0].geometry
  batch.add(new T.Mesh(baseGeometry,bevel),new T.Mesh(geometry,ink),new T.Mesh(geometry,trim))
  renderer.compile(batch,camera,scene)
 }
}
function borrow(source){
 const copy=clone(source)
 const effects=[]
 copy.traverse(m=>{
  if(m.userData.tokenEffect){effects.push(m);return}
  if(!m.isMesh)return
  delete m.userData.id
  m.castShadow=false
  m.material=translucent(m.material)
 })
 for(const fx of effects)fx.removeFromParent()
 return copy
}

// Local only. Never register a preview as a pawn, pick target or shadow caster.
export function miniaturePreview(v){
 let pawn,heading,key,source,disposed=false
 function clear(){
  if(!pawn)return
  if(source)figure(pawn)?.traverse(m=>m.skeleton?.dispose())
  else{release(pawn);pawn.children[2].geometry.dispose()}
  source=null
  pawn.removeFromParent()
  for(const m of pawn.children.slice(0,3))m.material.dispose()
  for(const m of heading.children){m.geometry.dispose()}
  pawn=heading=key=null
  v.invalidate()
 }
 function show(t,p,yaw=-(t?.rotation||0)*Math.PI/180){
  if(disposed||!game.user.isGM||!t||t.team===3||![p?.x,p?.y,p?.z,yaw,t.height,t.diameter].every(Number.isFinite)){
   clear();return false
  }
  const h=t.height*(t.small?2/3:1),d=v.miniDiameter(t)
  const next=JSON.stringify([t.id,h,d,baseShape(t.model?.base),t.model,t.pose,t.rotation])
  const live=t.id&&v.pawns.get(t.id)
  if(live&&(!live.visible||live.userData.team===3)){clear();return false}
  const ready=live?figure(live):undefined
  if(next!==key||source!==ready){
   clear()
   key=next;source=ready
   pawn=new T.Group()
   const cylinder=source?live.children[2].geometry:new T.CylinderGeometry(.5,.5,1,32)
   for(const [b,y,color] of [[.06,.03,0x1c2025],[.04,.08,0xf4bf69],[.9,.55,0xe6dfc8]]){
    const m=new T.Mesh(cylinder,new T.MeshStandardMaterial({color,depthWrite:false}))
    m.position.y=h*y;m.scale.set(d,h*b,d);pawn.add(m)
   }
   heading=new T.Group()
   const ring=new T.Mesh(new T.RingGeometry(.57,.61,48),ink)
   ring.rotation.x=-Math.PI/2
   const arrow=new T.BufferGeometry()
   arrow.setAttribute('position',new T.Float32BufferAttribute([-.18,0,.66,0,0,.96,.18,0,.66],3))
   heading.add(ring,new T.Mesh(arrow,ink))
   heading.scale.setScalar(d);heading.position.y=.08
   pawn.add(heading)
   if(source){
    applyTokenBase(pawn,{...t,height:h})
    for(let i=0;i<3;i++){
     const m=pawn.children[i]
     m.geometry=live.children[i].geometry
     m.visible=i<2&&live.children[i].visible
     m.material.transparent=true;m.material.opacity=.36
    }
    pawn.add(borrow(source))
   }else dress(pawn,{...t,height:h,ghost:true},()=>v.invalidate())
   pawn.traverse(m=>{if(m.isMesh)m.raycast=()=>{}})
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