// Emergency stand-ins only when the Editor files cannot be loaded.
// Never remove an obstacle or leave its linked light floating in a saved scene.
import * as T from './three.module.js'
import {footprint} from './navigation.mjs'
import {legacyName} from './legacy.mjs'
export function missingProp(item){
 const f={...item,asset:legacyName(item)},object=new T.Group()
 function piece(g,c,x,y,z,w,h,d,r){
  const m=new T.Mesh(g,new T.MeshStandardMaterial({color:c,roughness:.87}))
  m.position.set(x,y,z);m.scale.set(w,h,d)
  if(typeof r==='number')m.rotation.y=r
  else m.quaternion.copy(r)
  object.add(m)
 }
 const box=(...a)=>piece(new T.BoxGeometry(),...a),cyl=(...a)=>piece(new T.CylinderGeometry(.5,.5,1,16),...a)
 function build(){
 const x=0,y=0,z=0,r=0,s=1
 const roll=(f.roll??0)*Math.PI/180,shape=footprint(f)
 function part(c,a,b,localZ,w,h,l){
  const d=-localZ*Math.cos(roll)+(b-shape.original/2)*Math.sin(roll)
  const lift=shape.h/2+(b-shape.original/2)*Math.cos(roll)+localZ*Math.sin(roll)
  const rotation=roll?new T.Quaternion().setFromEuler(new T.Euler(roll,r,0,'YXZ')):r
  box(c,x+s*(a*Math.cos(r)+d*Math.sin(r)),y+lift*s,z+s*(d*Math.cos(r)-a*Math.sin(r)),s*w,s*h,s*l,rotation)
 }
 const dark=0x482920,oak=f.tint??0x875034,gold=0xe5ac52
 if(['Round pillar','Square pillar'].includes(f.asset)){
  const column=f.asset==='Round pillar'?cyl:box,h=(f.height??10*f.mount.scale)/f.mount.scale
  const cap=Math.min(.4*s,h*.25)
  column(oak,x,y+h/2,z,1.55*s,h-2*cap,1.55*s,r)
  for(const lift of [cap/2,h-cap/2])column(dark,x,y+lift,z,2*s,cap,2*s,r)
  return
 }
 if(f.asset==='Torch'){
   part(dark,0,0,.08,.46,.72,.16)
   part(dark,0,0,.35,.18,.19,.55)
   part(dark,0,.3,.58,.18,1.55,.18)
   part(gold,0,1.1,.58,.42,.5,.42)
   return
 }
 if(f.asset==='Table'||f.asset==='Chair'){
   const table=f.asset==='Table',w=table?5:1.8,d=table?3:1.8,h=table?3:1.65
   part(oak,0,h-.12,0,w,.24,d)
   for(const i of [-1,1])for(const j of [-1,1])part(dark,i*(w/2-.2),(h-.24)/2,j*(d/2-.2),.24,h-.24,.24)
   if(!table){
     for(const side of [-1,1])part(dark,side*.7,2.45,-.7,.2,1.7,.2)
     part(oak,0,3.16,-.7,w,.68,.22)
   }
 }else if(f.asset==='Bed'){
   part(dark,0,.55,.1,4,1.1,6.8)
   part(0x35535b,0,1.38,.1,3.82,.55,6.8)
   part(oak,0,1.25,-3.4,4,2.5,.2)
   part(0xf5ddbb,0,1.81,-2.45,3,.32,1.25)
 }else if(f.asset==='Chest'){
   part(oak,0,.74,0,2.9,1.48,1.7)
   part(0xa46437,0,1.74,0,3,.52,1.8)
   for(const i of [-1,1])part(dark,i,1,0,.18,2.04,1.84)
   part(gold,0,1.45,.89,.38,.48,.14)
 }else if(f.asset==='Shelf'){
   for(const i of [-1,1])part(dark,i*1.9,3,0,.2,6,1.4)
   part(dark,0,3,-.63,3.6,6,.14)
   for(let i=0;i<5;i++)part(oak,0,.1+i*1.45,.07,3.6,.2,1.26)
 }
}

 build()
 return {object,dispose(){object.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose()}})}}
}
