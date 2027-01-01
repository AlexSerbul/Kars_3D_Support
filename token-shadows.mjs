import * as T from './three.module.js'

// A fixed instance buffer avoids overwriting matrices still in use by the GPU.
// Small uniform batches also work on WebGL2's minimum vertex uniform budget.
const size=64
export function tokenShadows(scene){
 const batches=[],muted=[]
 let geometry,map
 function batch(){
  if(!geometry){
   geometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2)
   const canvas=document.createElement('canvas')
   canvas.width=canvas.height=128
   const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,64)
   // Feather from the center with a level tangent at both ends.
   for(let i=0;i<=32;i++){
    const r=i/32,alpha=.64*(1-r*r)**2
    gradient.addColorStop(r,'rgba(0,0,0,'+alpha+')')
   }
   ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128)
   map=new T.CanvasTexture(canvas)
  }
  const feet=new Float32Array(size*4),fade=new Float32Array(size)
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false})
  mat.onBeforeCompile=s=>{
   s.uniforms.feet={value:feet};s.uniforms.fade={value:fade}
   s.vertexShader='uniform vec4 feet['+size+'];uniform float fade['+size+'];varying float alphaFoot;\n'+s.vertexShader.replace('#include <begin_vertex>',
    'vec4 foot=feet[gl_InstanceID];vec3 transformed=position*foot.w+foot.xyz;alphaFoot=fade[gl_InstanceID];')
   s.fragmentShader='varying float alphaFoot;\n'+s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\ndiffuseColor.a*=alphaFoot;')
  }
  const mesh=new T.InstancedMesh(geometry,mat,size)
  mesh.name='Token contacts';mesh.frustumCulled=false;mesh.raycast=()=>{}
  scene.add(mesh)
  const b={mesh,feet,fade}
  batches.push(b)
  return b
 }
 function mute(m){if(m.castShadow){muted.push(m);m.castShadow=false}}
 function prepare(pawns,refresh){
  let count=0,b
  for(const p of pawns.values()){
   if(!p.visible||p.parent!==scene)continue
   if(refresh)p.traverse(mute)
   const base=p.children[0],alpha=base.material.opacity
   if(p.userData.ghost||alpha<=0)continue
   const i=count%size,j=i*4
   if(!i)b=batches[count/size]??batch()
   const {x,y,z}=p.position
   b.feet[j]=x;b.feet[j+1]=y+.018;b.feet[j+2]=z;b.feet[j+3]=base.scale.x*1.56
   b.fade[i]=alpha;b.mesh.count=i+1;b.mesh.visible=true
   count++
  }
 }
 function restore(){
  for(const b of batches)b.mesh.visible=false
  for(const m of muted)m.castShadow=true
  muted.length=0
 }
 function dispose(){
  restore()
  for(const {mesh} of batches){
   mesh.removeFromParent();mesh.material.dispose();mesh.dispose()
  }
  batches.length=0
  geometry?.dispose();map?.dispose();geometry=map=null
 }
 return {prepare,restore,dispose}
}
