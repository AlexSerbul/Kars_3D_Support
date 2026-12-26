import * as T from './three.module.js'

// Keep the sun's original PCF target as the public map. Only the static
// snapshot is additional. Native depth shaders handle both sets of casters.
export function shadowCache(renderer,sun){
 const gl=renderer.getContext(),sm=renderer.shadowMap
 const pass=new T.Scene(),pixel=new T.WebGLRenderTarget(1,1)
 pass.matrixWorldAutoUpdate=false
 pass.overrideMaterial=new T.MeshBasicMaterial({visible:false})
 const seed=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial())
 seed.geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,0],3))
 seed.geometry.setDrawRange(0,0)
 seed.frustumCulled=false;seed.castShadow=true
 let snapshot,read,write,valid=false,dynamic=false
 const stats={bakes:0,restores:0}
 function clear(){
  valid=false;dynamic=false;read=write=null
  snapshot?.dispose();snapshot=null
  pixel.dispose()
 }
 function mark(pawn){
  if(!pawn)valid=false
  dynamic=pawn
 }
 renderer.domElement.addEventListener('webglcontextrestored',clear)
 // Runs after Three clears the live shadow target and before any pawn.
 // Only READ_FRAMEBUFFER changes and is immediately restored.
 seed.onBeforeShadow=()=>{
  const {width:w,height:h}=snapshot
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,read)
  gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,write)
  stats.restores++
 }
 function draw(scene,cam,pawns){
  if(!sm.needsUpdate||!dynamic||!sm.enabled||!sun.castShadow||!pawns.size||sm.type!==T.PCFShadowMap)return
  const shadow=sun.shadow,live=shadow.map
  if(!live||renderer.getRenderTarget()||live.samples)return
  if(snapshot&&(snapshot.width!==live.width||snapshot.height!==live.height))clear()
  const roots=pass.children
  try{
   renderer.setRenderTarget(pixel)
   if(!valid){
    const skip=new Set(pawns.values())
    for(const o of scene.children)if(!skip.has(o))roots.push(o)
    scene.updateMatrixWorld()
    shadow.map=snapshot??null
    renderer.render(pass,cam)
    snapshot=shadow.map
    shadow.map=live
    roots.length=0
    renderer.setRenderTarget(live)
    write=gl.getParameter(gl.FRAMEBUFFER_BINDING)
    renderer.setRenderTarget(snapshot)
    read=gl.getParameter(gl.FRAMEBUFFER_BINDING)
    renderer.setRenderTarget(pixel)
    if(!read||!write){sm.needsUpdate=true;return}
    valid=true;stats.bakes++
   }
   roots.push(sun,seed)
   for(const pawn of pawns.values()){pawn.updateMatrixWorld();roots.push(pawn)}
   sm.needsUpdate=true
   renderer.render(pass,cam)
  }finally{
   shadow.map=live
   roots.length=0
   renderer.setRenderTarget(null)
  }
 }
 return {mark,draw,clear,stats}
}