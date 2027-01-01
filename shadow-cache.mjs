import * as T from './three.module.js'

// Static occluders share the original light projection and PCF format.
// Refresh the depth and packed color together, then add the moving casters.
export function shadowCache(renderer,sun){
 const gl=renderer.getContext(),sm=renderer.shadowMap
 const pass=new T.Scene(),seed=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial())
 const pixel=new T.WebGLRenderTarget(1,1)
 pass.matrixWorldAutoUpdate=false
 pass.overrideMaterial=new T.MeshBasicMaterial({visible:false})
 seed.geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,0],3))
 seed.geometry.setDrawRange(0,0)
 seed.frustumCulled=false;seed.castShadow=true
 const snapshots=new Map()
 let valid=false,dynamic=false
 const stats={bakes:0,restores:0,reused:0}
 // A point light cannot see moving casters beyond all six far planes.
 // Compare only rigid meshes in its conservative cube, including doors.
 // A departure, removal, edit or re-entry refreshes the atlas immediately.
 const bounds=new T.Sphere(),world=new T.Vector3()
 function unchanged(light,actors){
  const entry=snapshots.get(light.shadow.camera)
  if(!light.isPointLight||light.shadow.autoUpdate||!(light.distance>0)||!entry)return false
  light.getWorldPosition(world)
  const history=entry.history??=[]
  let same=entry.center?.equals(world)&&!entry.unknown&&!light.shadow.needsUpdate,index=0
  entry.unknown=false
  if(!entry.center)entry.center=world.clone()
  else entry.center.copy(world)
  function caster(m){
   if(!m.castShadow)return
   if(!m.isMesh||m.isSkinnedMesh||m.isInstancedMesh||m.morphTargetInfluences||
      m.customDistanceMaterial||Array.isArray(m.material)||m.material.alphaTest||m.material.displacementMap){
    entry.unknown=true;same=false;return
   }
   const g=m.geometry
   if(!g.boundingSphere)g.computeBoundingSphere()
   bounds.copy(g.boundingSphere).applyMatrix4(m.matrixWorld)
   const c=bounds.center,far=light.distance+bounds.radius+.01
   if(Math.abs(c.x-world.x)>far||Math.abs(c.y-world.y)>far||Math.abs(c.z-world.z)>far)return
   const old=history[index]??={matrix:new T.Matrix4()}
   if(old.mesh!==m||old.geometry!==g||old.material!==m.material||old.version!==m.material.version||
      old.visible!==m.material.visible||old.vertices!==g.attributes.position?.version||
      old.indices!==g.index?.version||old.mask!==m.layers.mask||!old.matrix.equals(m.matrixWorld)){
    same=false
    old.mesh=m;old.geometry=g;old.material=m.material;old.version=m.material.version
    old.visible=m.material.visible;old.matrix.copy(m.matrixWorld)
    old.vertices=g.attributes.position?.version;old.indices=g.index?.version;old.mask=m.layers.mask
   }
   index++
  }
  for(const root of actors)root.traverseVisible(caster)
  if(history.length!==index){history.length=index;same=false}
  return same
 }
 function clear(){
  valid=dynamic=false
  for(const entry of snapshots.values())entry.target.dispose()
  snapshots.clear();pixel.dispose()
 }
 function mark(moving){
  if(!moving)valid=false
  dynamic=moving
 }
 renderer.domElement.addEventListener('webglcontextrestored',clear)
 // Three clears a point-light atlas once before all six faces. Restore the
 // whole atlas before face zero only. Later faces must retain earlier draws.
 seed.onBeforeShadow=(_r,_mesh,_cam,shadowCamera)=>{
  const entry=snapshots.get(shadowCamera)
  if(!entry||entry.copied)return
  const {width:w,height:h}=entry.target
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,entry.read)
  gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,entry.write)
  entry.copied=true
  stats.restores++
 }
 function draw(scene,cam,pawns,leaves,lamps){
  if(!sm.needsUpdate||!dynamic||!sm.enabled||!sun.castShadow||sm.type!==T.PCFShadowMap||renderer.getRenderTarget())return
  const lights=[sun,...lamps.children.filter(l=>l.castShadow)]
  if(lights.some(l=>!l.shadow.map||l.shadow.map.samples)){for(const l of lights)l.shadow.needsUpdate=true;return}
  if(snapshots.size!==lights.length||lights.some(l=>{
   const e=snapshots.get(l.shadow.camera)
   return !e||e.live!==l.shadow.map||e.range!==l.distance
  }))clear()
  const roots=pass.children
  if(!valid)scene.updateMatrixWorld()
  const actors=[...pawns.values(),...leaves.values()].filter(m=>{
   for(let p=m;p;p=p.parent)if(!p.visible)return false
   return true
  })
  if(!valid){
   for(const l of lights)l.shadow.needsUpdate=true
   for(const m of actors)m.visible=false
   const originals=lights.map(l=>l.shadow.map)
   try{
    for(const l of lights)l.shadow.map=snapshots.get(l.shadow.camera)?.target??null
    roots.push(...scene.children)
    renderer.setRenderTarget(pixel)
    renderer.render(pass,cam)
    for(const [i,l] of lights.entries()){
     const target=l.shadow.map,live=originals[i]
     renderer.setRenderTarget(live)
     const write=gl.getParameter(gl.FRAMEBUFFER_BINDING)
     renderer.setRenderTarget(target)
     const read=gl.getParameter(gl.FRAMEBUFFER_BINDING)
     snapshots.set(l.shadow.camera,{target,live,read,write,range:l.distance})
     if(!read||!write)return
    }
    valid=true;stats.bakes++
   }finally{
    roots.length=0;for(const m of actors)m.visible=true
    for(const [i,l] of lights.entries()){l.shadow.map=originals[i];l.shadow.needsUpdate=true}
    renderer.setRenderTarget(null)
    sm.needsUpdate=true
   }
  }
  for(const e of snapshots.values())e.copied=false
  try{
   for(const m of actors)m.updateWorldMatrix(true,true)
   for(const l of lights){
    l.shadow.needsUpdate=!unchanged(l,actors)
    if(!l.shadow.needsUpdate)stats.reused++
   }
   roots.push(...lights,seed,...actors)
   renderer.setRenderTarget(pixel)
   renderer.render(pass,cam)
  }finally{roots.length=0;renderer.setRenderTarget(null)}
 }
 return {mark,draw,clear,stats}
}
