import * as T from './three.module.js'

// Use only the presentation team. Unknown figures must never disclose disposition.
export function outlineColor(team,targeted,areaHit){
 if(areaHit)return 0xffffff
 if(!targeted)return null
 return team===0?0x449aff:team===2?0xff4141:0xffdc38
}

// One cropped ID buffer for the targeted figures. Draw the inner rim on the
// actual meshes against the existing world depth, including cutouts and fog.
// Never add proxies to the world, its pick lists, or the light/shadow passes.
const pass=new T.Scene(),materials=new Map(),box=new T.Box3(),projection=new T.Matrix4()
pass.matrixWorldAutoUpdate=false
const mask={value:null},origin={value:new T.Vector2()},radius={value:new T.Vector2()}
let buffer
function create(source){
 const cut=source.alphaTest>0||source.transparent
 const mat=new T.MeshBasicMaterial({side:source.side,map:cut?source.map:null,
  alphaMap:cut?source.alphaMap:null,alphaTest:cut?Math.max(.01,source.alphaTest):0,
  vertexColors:cut&&source.vertexColors, toneMapped:false})
 const identity={value:new T.Color()},tint={value:new T.Color()}
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{mask,origin,radius,identity,tint,edgePass})
  shader.fragmentShader=`
   uniform sampler2D mask;
   uniform vec2 origin,radius;
   uniform vec3 identity,tint;
   uniform bool edgePass;
   bool other(vec2 p){
    vec3 diff=abs(texture2D(mask,p).rgb-identity);
    return max(max(diff.r,diff.g),diff.b)>.0019;
   }
  `+shader.fragmentShader.replace('#include <opaque_fragment>',`
   if(!edgePass){gl_FragColor=vec4(identity,1.);return;}
   vec2 size=vec2(textureSize(mask,0));
   vec2 p=(gl_FragCoord.xy-origin)/size;
   vec2 d=radius/size;
   vec2 a=d*.707107,b=vec2(a.x,-a.y);
   if(other(p)||!(other(p+vec2(d.x,0.))||other(p-vec2(d.x,0.))||
      other(p+vec2(0.,d.y))||other(p-vec2(0.,d.y))||
      other(p+a)||other(p-a)||other(p+b)||other(p-b)))discard;
   gl_FragColor=vec4(tint,opacity);
  `)
 }
 return {source,mat,identity,tint}
}
const edgePass={value:false}
export function clearEdges(){
 for(const {mat} of materials.values())mat.dispose()
 materials.clear()
 buffer?.dispose();buffer=null
}
export function figureEdges(renderer,cam,pawns){
 const meshes=pass.children
 const canvas=renderer.domElement,w=canvas.width,h=canvas.height
 const auto=renderer.autoClear,prev=renderer.getRenderTarget(),shadow=renderer.shadowMap.enabled
 const clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha()
 box.makeEmpty()
 try{
  for(const pawn of pawns.values()){
   const color=pawn.userData.edge
   if(color==null||!pawn.visible||!pawn.parent?.visible||pawn.children[2].visible)continue
   const figure=pawn.children.find(c=>c.userData.figure)
   if(!figure)continue
   figure.traverseVisible(m=>{
    if(m.userData.wraith||!m.isMesh||!m.material.visible||!m.material.colorWrite||m.material.opacity<=0)return
    let entry=materials.get(m)
    if(entry?.source!==m.material){
     entry?.mat.dispose()
     materials.set(m,entry=create(m.material))
    }
    entry.identity.value.setHex(pawn.id%0xffffff+1,T.LinearSRGBColorSpace)
    entry.tint.value.set(color)
    entry.mat.opacity=m.material.opacity
    box.expandByObject(m)
    meshes.push(m);m.material=entry.mat
   })
  }
  for(const [m,item] of materials)if(m.material!==item.mat){
   item.mat.dispose();materials.delete(m)
  }
  if(!meshes.length){clearEdges();return}
  if(box.distanceToPoint(cam.position)<cam.near)box.setFromCenterAndSize(new T.Vector3(),new T.Vector3(2,2,2))
  else box.applyMatrix4(projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
  const dx=Math.max(1,2.4*w/innerWidth),dy=Math.max(1,2.4*h/innerHeight)
  const pad=Math.ceil(Math.max(dx,dy))+2
  const x=Math.max(0,Math.floor((box.min.x+1)*w/2)-pad),y=Math.max(0,Math.floor((box.min.y+1)*h/2)-pad)
  const width=Math.min(w,Math.ceil((box.max.x+1)*w/2)+pad)-x
  const height=Math.min(h,Math.ceil((box.max.y+1)*h/2)+pad)-y
  if(width<=0||height<=0)return
  if(!buffer||width>buffer.width||height>buffer.height){
   const rw=128*Math.ceil(Math.max(width,buffer?.width??0)/128)
   const rh=128*Math.ceil(Math.max(height,buffer?.height??0)/128)
   buffer?.dispose()
   buffer=new T.WebGLRenderTarget(rw,rh,{minFilter:T.NearestFilter,magFilter:T.NearestFilter})
  }
  origin.value.set(x,y);radius.value.set(dx,dy)
  buffer.viewport.set(-x,-y,w,h)
  renderer.shadowMap.enabled=false
  renderer.setClearColor(0,0)
  renderer.setRenderTarget(buffer)
  renderer.render(pass,cam)
  renderer.setRenderTarget(prev)
  renderer.autoClear=false
  mask.value=buffer.texture;edgePass.value=true
  for(const m of meshes){m.material.depthWrite=false;m.material.blending=T.CustomBlending;m.material.blendSrc=T.SrcAlphaFactor;m.material.blendDst=T.OneMinusSrcAlphaFactor}
  renderer.render(pass,cam)
 }finally{
  for(const m of meshes){m.material.depthWrite=true;m.material.blending=T.NormalBlending;m.material=materials.get(m).source}
  meshes.length=0
  mask.value=null;edgePass.value=false
  renderer.setRenderTarget(prev)
  renderer.setClearColor(clear,alpha)
  renderer.autoClear=auto;renderer.shadowMap.enabled=shadow
 }
}