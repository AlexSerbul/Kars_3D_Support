import {baseShape} from './base-choice.mjs'
import * as T from './three.module.js'

// Normalized footprint matches Support's cylinder, box and point-forward hex.
// +Y runs from the floor to the existing miniature foot plane.
const cache=new Map()
let vacant
const tau=2*Math.PI
function build(shape){
 const sides=shape==='square'?4:shape==='hex'?6:32
 const steps=shape==='round'?1:2
 const n=sides*steps
 const outline=Array.from({length:n},(_,i)=>{
  const a=tau*Math.floor(i/steps)/sides+(sides===4?Math.PI/4:0)
  const b=a+tau/sides,f=(i%steps)/steps,k=sides===4?Math.SQRT2:1
  return [k*((1-f)*Math.sin(a)+f*Math.sin(b)),k*((1-f)*Math.cos(a)+f*Math.cos(b))]
 })
 const pos=[],color=[],indices=[],paint=new T.Color()
 function point(x,y,z,hex,gain=1){
  paint.setHex(hex).multiplyScalar(gain)
  color.push(paint.r,paint.g,paint.b)
  pos.push(x,y,z)
  return pos.length/3-1
 }
 // Paired rows give the bevels independent normals. Keep the wear in
 // scattered patches instead of repeating it once per side.
 function ring(r,y,tint,wear=0){
  return outline.map(([x,z],i)=>{
   const a=tau*i/n
   const spot=Math.max(0,Math.cos(3*a+.7)+.48*Math.sin(7*a)-.64)
   const value=1+.063*Math.sin(4*a+.4)+.047*Math.cos(9*a)+wear*spot
   return point(x*r,y,z*r,tint,value)
  })
 }
 function band(a,b){
  for(let i=0;i<n;i++){
   const j=(i+1)%n
   indices.push(a[i],a[j],b[i],a[j],b[j],b[i])
  }
 }
 function bevel(...rows){
  let prev
  for(const row of rows){const next=ring(...row);if(prev)band(prev,next);prev=next}
  return prev
 }
 const sole=ring(.468,0,0x22222b),origin=point(0,0,0,0x22222b)
 for(let i=0;i<n;i++)indices.push(origin,sole[(i+1)%n],sole[i])
 const rim=bevel([.468,0,0x20212b],[.5,.14,0x35333b])
 bevel([.5,.14,0x292934],[.5,.32,0x34333c])
 bevel([.5,.32,0x514f56,.28],[.485,.45,0x383640])
 bevel([.485,.45,0x26232c],[.485,.55,0x22212c])
 bevel([.485,.55,0x91663d],[.485,.66,0xaf8247,.12])
 bevel([.485,.66,0xc59d61,.13],[.478,.71,0x997342])
 bevel([.478,.71,0x38343a],[.478,.78,0x43404b])
 bevel([.478,.78,0x515058,.14],[.454,.957,0x676066,.29],[.447,1,0x8b7861,.34])
 bevel([.447,1,0x5e5352,.22],[.424,1,0x46434a])
 bevel([.424,1,0x282830],[.415,.962,0x292933])
 bevel([.415,.962,0x292a34],[.401,1,0x373943])
 // Split the inset field along two oblique chords. Their low-contrast
 // value breaks give the stone broad planes without a noisy relief map.
 const cut=[0,.12,.34,.63,.90].map(v=>Math.round(v*n))
 function arc(i,j){return Array.from({length:j-i+1},(_,k)=>(i+k)%n)}
 function slate(loop,tint,mid){
  let x=0,z=0
  const rim=loop.map(i=>{
   const [u,v]=outline[i];x+=u;z+=v
   return point(u*.401,1,v*.401,tint,1-.084*u+.074*v+.052*Math.sin(8*u+5*v))
  })
  const c=point(.401*x/loop.length,1,.401*z/loop.length,mid)
  rim.forEach((p,i)=>indices.push(c,p,rim[(i+1)%rim.length]))
 }
 const [,a,b,c,d]=cut
 slate(arc(b,c),0x41434d,0x494955)
 slate([...arc(a,b),...arc(c,d)],0x484951,0x50515a)
 slate(arc(d,n+a),0x45454c,0x4a494e)
 const g=new T.BufferGeometry()
 g.userData.lowerEdge=[...sole,...rim]
 g.name='Worked iron and slate / '+shape
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('color',new T.Float32BufferAttribute(color,3))
 g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere()
 return g
}
export function tokenBaseGeometry(shape){
 const key=shape==='hex'||shape==='square'?shape:'round'
 if(!cache.has(key))cache.set(key,build(key))
 return cache.get(key)
}
function finish(m){
 if(m.userData.tokenBaseFinish)return
 m.vertexColors=true;m.color.setHex(0xffffff)
 m.roughness=.76;m.metalness=.16
 m.userData.tokenBaseFinish=true;m.needsUpdate=true
}
export function tokenBaseMaterial(){
 const m=new T.MeshStandardMaterial()
 finish(m);return m
}
export function applyTokenBase(pawn,t){
 const [base,slot]=pawn.children
 base.geometry=tokenBaseGeometry(baseShape(t.model?.base))
 base.scale.y=t.height*.1;base.position.y=0
 base.visible=t.model?.showBase!==false
 finish(base.material)
 slot.visible=false
 slot.geometry=vacant??=new T.BufferGeometry()
}
export function disposeTokenBases(){
 for(const g of cache.values())g.dispose()
 cache.clear();vacant?.dispose();vacant=undefined
}
