import {isProp} from './environment.mjs'
import {taper} from './leader.mjs'
import * as T from './three.module.js'
import {propModel} from './models.mjs'
import {crownLine} from './tree-size.mjs'

// Ordinary, unmodified forest instances in outdoor Play only. Keep all mesh
// attributes, GLB transforms, alpha-tested leaves, lighting and shadow flags.
// Render only coverage before lighting a dense outdoor grove. Keep the
// original vertex program and early fragment logic including alpha test,
// trunk taper and camera cutaways. Normal color draws still use LEQUAL.
// The depth twins share geometry, transforms and texture resources, but
// never participate in shadow, picking or gameplay passes.
function coverage(part){
 const src=part.material
 if(src.transparent||!src.depthWrite||src.depthFunc!==T.LessEqualDepth)return null
 const mat=src.clone()
 mat.colorWrite=false
 mat.customProgramCacheKey=()=>src.customProgramCacheKey()+'-coverage1'
 mat.onBeforeCompile=(shader,renderer)=>{
  src.onBeforeCompile(shader,renderer)
  const cut=shader.fragmentShader.indexOf('#include <roughnessmap_fragment>')
  if(cut>shader.fragmentShader.indexOf('#include <alphatest_fragment>')&&cut>0)
   shader.fragmentShader=shader.fragmentShader.slice(0,cut)+'gl_FragColor=vec4(0.);}'
 }
 const mesh=new T.InstancedMesh(part.geometry,mat,0)
 mesh.instanceMatrix=part.instanceMatrix
 mesh.boundingSphere=part.boundingSphere
 mesh.matrixAutoUpdate=false
 mesh.renderOrder=-20
 mesh.visible=false
 mesh.raycast=()=>{}
 return mesh
}

export function woodland({scene,dirty,apply,invalidate,visible}){
 const cells=new Map()
 let lastEye=null,parked=false
 // A complete Play grove may wait off-scene while Build uses editable props.
 function park(value){
  if(parked===value)return
  parked=value;lastEye=null
  for(const c of cells.values())for(const m of c.parts){
   for(const part of [m,m.userData.preDepth])if(part){
    if(value)part.removeFromParent()
    else scene.add(part)
   }
  }
 }
 function complete(){
  for(const c of cells.values())if(c.pending||!c.parts.length)return false
  return true
 }
 function add(spec,f,level,zone=0){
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
     // Draw order changes with the frustum. Keep instance IDs in lockstep
     // with the matrices, without mutating the shared GLB template.
     const groups=Float32Array.from(rows,r=>r.zone)
     const geometry=src.geometry.clone()
     geometry.setAttribute('karsGroup',new T.InstancedBufferAttribute(groups.slice(),1))
     const part=new T.InstancedMesh(geometry,src.material.clone(),rows.length)
     if(isProp(spec.id))part.userData.hosts=rows.map(r=>r.id)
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
      if(source.includes('pointLight.distance==0.||')||start<0||direct<start)return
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
     // In forest batches, coverage earns its cost on alpha-tested leaves.
     // Keep the full pass for other scenery, including dense interiors.
     const depth=spec.category==='forest'&&!material.alphaTest?null:coverage(part)
     if(depth){part.userData.preDepth=depth;scene.add(depth)}
     if(!src.geometry.boundingBox)src.geometry.computeBoundingBox()
     const box=src.geometry.boundingBox
     const matrix=new T.Matrix4()
     const bounds=rows.map((_,i)=>{
      part.getMatrixAt(i,matrix)
      return box.clone().applyMatrix4(matrix).expandByScalar(.015)
     })
     part.userData.clip={hosts:part.userData.hosts?.slice(),bounds,groups,base:part.instanceMatrix.array.slice(),mask:new Int8Array(rows.length).fill(-1),
      order:Uint32Array.from(rows,(_,i)=>i),upper:cell.upper.includes(part),leader:upper&&src.material.name==='leader',draw:rows.length}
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
  cell.rows.push({id:f.id,matrix,zone,limit:crownLine(spec.tree,scale,p.y)})
 }
 function frame(eye){
  if(parked)return
  let changed=false
  for(const c of cells.values()){
   const show=visible(c)
   if(c.show!==show){changed=true;c.show=show}
   if(eye!==lastEye&&c.upper.length){
    let n=0
    while(n<c.limits.length&&c.limits[n]<=eye)n++
    if(n!==c.count){
     changed=true;c.count=n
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
  if(parked||!cells.size)return
  pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  clip.setFromProjectionMatrix(pv)
  for(const cell of cells.values()){
   for(const part of cell.parts){
    const depth=part.userData.preDepth
    if(depth)depth.visible=!!cell.show&&part.visible&&cells.size>=12&&part.count>0
   }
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
    const depth=part.userData.preDepth
    if(depth){depth.count=draw;depth.visible=part.visible&&cells.size>=12&&draw>0}
    if(!changed)continue
    let front=0,back=draw
    const out=part.instanceMatrix.array,zone=part.geometry.attributes.karsGroup
    let lo=n,hi=-1,zones=false
    for(let i=0;i<n;i++){
     const index=a.mask[i]?front++:back++
     if(a.order[index]===i)continue
     a.order[index]=i
     lo=Math.min(lo,index);hi=Math.max(hi,index)
     const start=index*16
     if(a.hosts)part.userData.hosts[start/16]=a.hosts[i]
     if(zone.array[index]!==a.groups[i]){zone.array[index]=a.groups[i];zones=true}
     for(let j=0;j<16;j++)out[start+j]=a.base[16*i+j]
    }
    // The shadow tail stays ordered, even while the color pass is empty.
    // Preserve pending changes from a culled draw until Three consumes them.
    if(hi>=lo){
     const attr=part.instanceMatrix
     if(attr.updateRanges.length){
      for(const r of attr.updateRanges){
       lo=Math.min(lo,r.start/16)
       hi=Math.max(hi,(r.start+r.count)/16-1)
      }
      attr.clearUpdateRanges()
     }
     attr.addUpdateRange(16*lo,16*(hi-lo+1))
     attr.needsUpdate=true
    }
    if(zones)zone.needsUpdate=true
   }
  }
 }
 // The reveal pass runs before the main view culls instances. Compact only
 // boxes touching the miniature's crop, using original (unsorted by camera)
 // matrices. Never draw the whole forest again or include a depth twin.
 function* occluders(frustum){
  if(parked)return
  for(const c of cells.values())if(c.show)for(const m of c.parts){
   if(!m.visible)continue
   const a=m.userData.clip
   let count=0
   for(let i=0,n=a.upper?c.count:a.bounds.length;i<n;i++){
    if(!a.groups[i]||!frustum.intersectsBox(a.bounds[i]))continue
    if(!a.proxy){
     const g=new T.BufferGeometry()
     g.setAttribute('position',m.geometry.attributes.position)
     g.setIndex(m.geometry.index)
     g.setAttribute('karsGroup',new T.InstancedBufferAttribute(new Float32Array(a.groups.length),1))
     a.proxy=new T.InstancedMesh(g,m.material,a.groups.length)
     a.proxy.frustumCulled=false
     a.proxy.matrixAutoUpdate=false
    }
    // Negative IDs identify arbitrary GLB extents to the atlas shader.
    a.proxy.geometry.attributes.karsGroup.array[count]=-a.groups[i]
    for(let j=0;j<16;j++)a.proxy.instanceMatrix.array[16*count+j]=a.base[16*i+j]
    count++
   }
   if(count){
    a.proxy.count=count
    a.proxy.geometry.attributes.karsGroup.needsUpdate=true
    a.proxy.instanceMatrix.needsUpdate=true
    yield a.proxy
   }
  }
 }
 function clear(){
  for(const c of cells.values())for(const m of c.parts){
   const depth=m.userData.preDepth
   if(depth){depth.removeFromParent();depth.dispose();depth.material.dispose()}
   const proxy=m.userData.clip.proxy
   if(proxy){proxy.geometry.dispose();proxy.dispose()}
   m.removeFromParent();m.dispose();m.material.dispose();m.geometry.dispose()
  }
  cells.clear();lastEye=null;parked=false
 }
 function stats(){
  if(parked)return {instances:0,cut:0,batches:0}
  let instances=0,cut=0,batches=0
  for(const c of cells.values()){
   instances+=c.limits?.length??c.rows.length
   if(c.limits&&c.upper.length)cut+=c.limits.length-c.count
   batches+=c.parts.length
  }
  return {instances,cut,batches}
 }
 function ready(count){
  if(parked)return true
  for(const c of cells.values()){
   if(count){count.total++;if(c.pending)count.pending++}
   else if(c.pending)return false
  }
  return true
 }
 // Picking uses the actual drawn members, never a coverage/depth twin.
 function* scenery(){
  if(parked)return
  for(const c of cells.values())if(c.show)for(const m of c.parts)
   if(m.userData.hosts&&m.visible&&m.count)yield m
 }
 return {add,clear,frame,stats,ready,occluders,park,complete,scenery}
}
