import {taper} from './leader.mjs'
import * as T from './three.module.js'
import {propModel} from './models.mjs'
import {crownLine} from './tree-size.mjs'

// Ordinary, unmodified forest instances in outdoor Play only. Keep all mesh
// attributes, GLB transforms, alpha-tested leaves, lighting and shadow flags.
export function woodland({scene,dirty,apply,invalidate,visible}){
 const cells=new Map()
 let lastEye=null
 function add(spec,f,level){
  const {center:p,scale,heading}=f.mount
  const key=[spec.id,level].join('|')
  let cell=cells.get(key)
  if(!cell){
   cell={pending:true,level,sides:null,rows:[],upper:[],parts:[],count:0}
   cells.set(key,cell)
   propModel(spec).then(model=>{
    if(cells.get(key)!==cell)return
    if(!model)throw Error('Missing '+spec.id)
    const rows=cell.rows
    rows.sort((a,b)=>a.limit===b.limit?0:a.limit-b.limit)
    cell.limits=rows.map(r=>r.limit)
    model.scene.updateMatrixWorld(true)
    model.scene.traverse(src=>{
     if(!src.isMesh)return
     const part=new T.InstancedMesh(src.geometry,src.material.clone(),rows.length)
     part.name=spec.label+'/'+src.material.name
     part.castShadow=part.receiveShadow=true
     for(let i=0;i<rows.length;i++)part.setMatrixAt(i,new T.Matrix4().multiplyMatrices(rows[i].matrix,src.matrixWorld))
     part.computeBoundingSphere()
     part.matrixAutoUpdate=false
     apply(part)
     // The native point-light attenuation reaches exactly zero at its range.
     // Keep the original shading inside that range plus a small precision margin.
     // Zero range means unlimited. Leave unmatched Three chunks untouched.
     const material=part.material,prev=material.onBeforeCompile
     material.onBeforeCompile=function(shader,renderer){
      prev.call(this,shader,renderer)
      const source=T.ShaderChunk.lights_fragment_begin
      const start=source.indexOf('getPointLightInfo( pointLight,')
      const direct=source.indexOf('RE_Direct( directLight,',start)
      if(start<0||direct<start)return
      const end=source.indexOf(';',direct)+1
      if(end>direct)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',source.slice(0,start)+
       'if(pointLight.distance==0. || distance(pointLight.position,geometryPosition)<pointLight.distance+0.01){\n'+source.slice(start,end)+'\n}\n'+source.slice(end))
     }
     material.customProgramCacheKey=()=> 'forest-range'
     scene.add(part);cell.parts.push(part)
     const upper=spec.tree?.upper.includes(src.material.name)
     if(upper&&src.material.name==='leader'){
      cell.leader=taper(part,spec)
      material.customProgramCacheKey=()=> 'kars-forest-range-leader-1'
     }
     else if(upper)cell.upper.push(part)
     if(!src.geometry.boundingBox)src.geometry.computeBoundingBox()
     const box=src.geometry.boundingBox
     const matrix=new T.Matrix4()
     const bounds=rows.map((_,i)=>{
      part.getMatrixAt(i,matrix)
      return box.clone().applyMatrix4(matrix).expandByScalar(.015)
     })
     part.userData.clip={bounds,base:part.instanceMatrix.array.slice(),mask:new Int8Array(rows.length).fill(-1),
      upper:cell.upper.includes(part),leader:upper&&src.material.name==='leader',draw:rows.length}
     // Always include off-camera casters. They occupy the tail of the same buffer.
     part.onBeforeShadow=()=>{part.count=rows.length}
     part.onAfterShadow=()=>{part.count=part.userData.clip.draw}
    })
    cell.count=rows.length;if(cell.leader)cell.leader.value=cell.count;cell.rows=null;lastEye=null
    dirty();invalidate()
   }).catch(e=>console.warn('Forest model failed',e)).finally(()=>{
    cell.pending=false
    if(cells.get(key)===cell)invalidate()
   })
  }
  const matrix=new T.Matrix4().makeRotationY(heading).scale(new T.Vector3().setScalar(scale/.3048))
  matrix.setPosition(p.x,p.y,-p.z)
  cell.rows.push({matrix,limit:crownLine(spec.tree,scale,p.y)})
 }
 function frame(eye){
  let changed=false
  for(const c of cells.values()){
   const show=visible(c)
   if(c.show!==show){changed=true;c.show=show}
   if(eye!==lastEye&&c.upper.length){
    let n=0
    while(n<c.limits.length&&c.limits[n]<=eye)n++
    if(n!==c.count){
     c.count=n
    }
   }
   for(const m of c.parts)m.visible=show
  }
  lastEye=eye
  if(changed)dirty()
 }
 const clip=new T.Frustum(),pv=new T.Matrix4()
 const before=scene.onBeforeRender
 scene.onBeforeRender=function(renderer,world,camera,...args){
  before.call(this,renderer,world,camera,...args)
  if(!cells.size)return
  pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  clip.setFromProjectionMatrix(pv)
  for(const cell of cells.values()){
   if(!cell.show||!cell.limits)continue
   if(cell.projected===cell.count&&cell.pv?.equals(pv))continue
   cell.projected=cell.count
   if(!cell.pv)cell.pv=new T.Matrix4()
   cell.pv.copy(pv)
   for(const part of cell.parts){
    const a=part.userData.clip, n=a.mask.length
    let draw=0,whole=0,changed=false
    for(let i=0;i<n;i++){
     const hit=(!a.upper||i<cell.count)&&clip.intersectsBox(a.bounds[i])?1:0
     if(hit!==a.mask[i]){a.mask[i]=hit;changed=true}
     draw+=hit
     if(i<cell.count)whole+=hit
    }
    if(a.leader)cell.leader.value=whole
    part.count=a.draw=draw
    if(!changed)continue
    let front=0,back=draw
    const out=part.instanceMatrix.array
    for(let i=0;i<n;i++){
     let start=(a.mask[i]?front++:back++)*16
     for(let j=0;j<16;j++)out[start+j]=a.base[16*i+j]
    }
    part.instanceMatrix.needsUpdate=true
   }
  }
 }
 function clear(){
  for(const c of cells.values())for(const m of c.parts){
   m.removeFromParent();m.dispose();m.material.dispose()
  }
  cells.clear();lastEye=null
 }
 function stats(){
  let instances=0,cut=0,batches=0
  for(const c of cells.values()){
   instances+=c.limits?.length??c.rows.length
   if(c.limits&&c.upper.length)cut+=c.limits.length-c.count
   batches+=c.parts.length
  }
  return {instances,cut,batches}
 }
 function ready(){
  for(const c of cells.values())if(c.pending)return false
  return true
 }
 return {add,clear,frame,stats,ready}
}
