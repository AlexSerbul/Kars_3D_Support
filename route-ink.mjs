import * as T from './three.module.js'
import {stroke,strokeMaterial} from './stroke.mjs'

// Geometry for display only. Keep each action independently disposable.
// At a shared turn both halves meet at the midpoint of the same arc.
export function rounded(points,previous,next){
 const result=[]
 for(let i=0;i<points.length;i++){
  const b=points[i],a=points[i-1]??previous,c=points[i+1]??next
  if(!a||!c||Math.abs(b.y-a.y)>1e-5||Math.abs(c.y-b.y)>1e-5){result.push(b);continue}
  const l=b.distanceTo(a),r=b.distanceTo(c)
  if(Math.min(l,r)<.01){result.push(b);continue}
  const cos=((b.x-a.x)*(c.x-b.x)+(b.z-a.z)*(c.z-b.z))/(l*r)
  if(cos>.999||cos<-.985){result.push(b);continue}
  const d=Math.min(1.35,.45*l,.45*r)
  const u=b.clone().lerp(a,d/l),w=b.clone().lerp(c,d/r)
  const half=Math.ceil(Math.acos(cos)*2)
  for(let j=i?0:half;j<=(i===points.length-1?half:2*half);j++){
   const t=j/(2*half)
   result.push(b.clone().multiplyScalar(2*t*(1-t)).addScaledVector(u,(1-t)**2).addScaledVector(w,t*t))
  }
 }
 return result
}

export function routeMaterial(){
 const mat=strokeMaterial()
 mat.defines.ROUTE_DASH=1
 return mat
}

// Accumulate the projected length in CSS pixels so short arc segments
// do not restart the black/white dash pattern. Match stroke near clipping.
export function routeLine(view,points,material,previous,next){
 const path=rounded(points,previous,next)
 const line=stroke(path,material)
 const geo=line.geometry
 const phase=new T.BufferAttribute(new Float32Array(geo.attributes.position.count),1)
 geo.setAttribute('phase',phase)
 const last=new T.Matrix4(),matrix=new T.Matrix4()
 const a=new T.Vector4(),b=new T.Vector4()
 let width=0,height=0
 const stop=view.beforeDraw(()=>{
  const cam=view.camera
  cam.updateMatrixWorld()
  matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
  if(width===innerWidth&&height===innerHeight&&last.equals(matrix))return
  width=innerWidth;height=innerHeight;last.copy(matrix)
  let pixels=0
  for(let i=1;i<path.length;i++){
   phase.array.fill(pixels%12,(i-1)*6,i*6)
   a.copy(path[i-1]).applyMatrix4(matrix)
   b.copy(path[i]).applyMatrix4(matrix)
   const da=a.z+a.w,db=b.z+b.w
   if(da<=0&&db<=0)continue
   if(da<0)a.lerp(b,da/(da-db))
   else if(db<0)b.lerp(a,db/(db-da))
   pixels+=Math.hypot((b.x/b.w-a.x/a.w)*width,(b.y/b.w-a.y/a.w)*height)*.5
  }
  phase.needsUpdate=true
 })
 geo.addEventListener('dispose',stop)
 return line
}
