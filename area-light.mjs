import {lampCapacity} from './light-pool.mjs'
import * as T from './three.module.js'

// Six radial depth views per origin, packed into one lazily allocated texture.
// The native area tests remain authoritative. This atlas only shades the scene.
const side=192,slots=10,layer=7
const V=T.Vector3
const faces=[new V(1,0,0),new V(-1,0,0),new V(0,1,0),new V(0,-1,0),new V(0,0,1),new V(0,0,-1)]
const camera=new T.PerspectiveCamera(90,1,.012,650)
camera.layers.set(layer)
const depth=new T.ShaderMaterial({
 side:T.DoubleSide,
 vertexShader:`
 varying vec3 offset;
 void main(){
  vec4 p=vec4(position,1.);
  #ifdef USE_INSTANCING
   p=instanceMatrix*p;
  #endif
  vec4 view=modelViewMatrix*p;
  offset=view.xyz;
  gl_Position=projectionMatrix*view;
 }`,
 fragmentShader:`
 varying vec3 offset;
 void main(){
  // Store the receiving plane, not the sampled radial distance. Near
  // grazing incidence a single depth texel can span several floor feet.
  vec3 n=normalize(cross(dFdx(offset),dFdy(offset)));
  if(n.z<0.)n=-n;
  float d=abs(dot(n,offset))/1024.;
  vec2 enc=n.xy/(abs(n.x)+abs(n.y)+abs(n.z));
  gl_FragColor=vec4(floor(d*255.)/255.,fract(d*255.),(round(enc*127.)+128.)/255.);
 }`
})
const white=new T.Color(0xffffff)
const uniforms={
 areaDepth:{value:null},areaCount:{value:0},
 areaCenters:{value:Array.from({length:slots},()=>new T.Vector4())},
 areaAxes:{value:Array.from({length:slots},()=>new T.Vector4())}
}
function lookup(name,texture,side,rows){return `
 float ${name}(int i,vec3 d,float bias){
  vec3 a=abs(d);
  float face;
  vec2 uv;
  if(a.x>=a.y&&a.x>=a.z){
   face=d.x>0.?0.:1.;
   uv=vec2(sign(d.x)*d.z,d.y)/max(a.x,.0001);
  }else if(a.y>=a.z){
   face=d.y>0.?2.:3.;
   uv=vec2(d.x,sign(d.y)*d.z)/a.y;
  }else{
   face=d.z>0.?4.:5.;
   uv=vec2(-sign(d.z)*d.x,d.y)/a.z;
  }
  vec3 viewRay=vec3(uv,-1.)*max(max(a.x,a.y),a.z);
  uv=clamp(uv*.5+.5,vec2(.5/${side}),vec2(1.-.5/${side}));
  uv=(uv+vec2(mod(face,3.),floor(face/3.)+float(i)*2.))/vec2(3.,${rows});
  vec4 plane=texture2D(${texture},uv);
  if(plane.r>.99)return 1.;
  vec2 axis=(plane.ba*255.-128.)/127.;
  vec3 n=normalize(vec3(axis,max(0.,1.-abs(axis.x)-abs(axis.y))));
  return step(abs(dot(n,viewRay)),1024.*(plane.r+plane.g/255.)+bias);
 }
`}
const visibility=`
 uniform sampler2D areaDepth;
 uniform int areaCount;
 uniform vec4 areaCenters[${slots}];
 uniform vec4 areaAxes[${slots}];
 ${lookup('transmission','areaDepth',side+'.',slots*2+'.')}
`
export function materialContact(shader){
 Object.assign(shader.uniforms,uniforms)
 shader.fragmentShader=visibility+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(areaCount>0){
  vec3 world=cameraPosition-vViewPosition*mat3(viewMatrix);
  for(int i=0;i<areaCount;i++){
   vec4 o=areaCenters[i],axis=areaAxes[i];
   vec3 d=world-o.xyz;
   float distanceToSource=length(d),reach=abs(o.w);
   float margin=reach-distanceToSource;
   if(axis.w<0.){
    if(d.y<-.06||d.y>axis.x+.025)continue;
    if(axis.w< -1.5)margin=.5*reach-max(abs(d.x),abs(d.z));
    else{
     float radial=length(d.xz);
     margin=reach-radial;
     if(axis.y>0.)margin=min(margin,radial-axis.y);
    }
   }else if(axis.w>0.){
    float along=dot(axis.xyz,d);
    if(axis.w<1.5)margin=min(margin,along*1.41421356-distanceToSource);
    else margin=min(min(along,reach-along),(axis.w-2.)-length(d-axis.xyz*along));
   }
   if(margin<0.)continue;
   // Allow the receiving surface itself, never a second face behind it.
   float bias=clamp(.025+distanceToSource*.005,.025,.17);
   if(transmission(i,d,bias)<.5)continue;
   vec3 tint=o.w<0.?vec3(1.,.025,.015):vec3(.88,.96,1.);
   float rim=1.-smoothstep(.04,.34,margin);
   outgoingLight=outgoingLight*(o.w<0.?vec3(1.,.68,.64):vec3(1.05))+tint*(.13+.55*rim);
  }
 }
 #include <opaque_fragment>`)
}

// Clip transparent shells, contact rings and aiming ribbons to the same map.
const clipped=new WeakSet()
export function clipArea(material,slot,ribbon=false){
 if(clipped.has(material))return
 clipped.add(material)
 const inject=shader=>{
  Object.assign(shader.uniforms,uniforms,{areaSlot:slot})
  shader.vertexShader='varying vec3 areaPos;\n'+shader.vertexShader.replace('void main(){','void main() {').replace('void main() {',`void main() {
   areaPos=(modelMatrix*vec4(${ribbon?'mix(position,other,corner.x)':'position'},1.)).xyz;`)
  shader.fragmentShader=visibility+'varying vec3 areaPos; uniform int areaSlot;\n'+shader.fragmentShader.replace('void main(){','void main() {').replace('void main() {',`void main() {
   if(areaSlot<0||areaSlot>=areaCount)discard;
   if(transmission(areaSlot,areaPos-areaCenters[areaSlot].xyz,.015)<.5)discard;`)
 }
 if(ribbon)inject(material)
 else material.onBeforeCompile=inject
}
let target,revision=0
const keys=[]
export function geometryChanged(){revision++}
export function blocker(mesh){mesh.layers.enable(layer)}
function capture(renderer,scene,index,origin,limit){
 if(!target){
  target=new T.WebGLRenderTarget(side*3,side*2*slots,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false})
  target.scissorTest=true
  uniforms.areaDepth.value=target.texture
 }
 drawFaces(renderer,scene,index,origin,limit,side,target,layer)
}
function drawFaces(renderer,scene,index,origin,limit,side,target,channel){
 const old=renderer.getRenderTarget(),bg=scene.background,mat=scene.overrideMaterial,shadow=renderer.shadowMap.enabled
 try{
  camera.layers.set(channel)
  scene.overrideMaterial=depth;scene.background=white
  renderer.shadowMap.enabled=false
  camera.position.copy(origin);camera.far=limit+3;camera.updateProjectionMatrix()
  for(let j=0;j<6;j++){
   const dir=faces[j]
   camera.up.set(0,dir.y?0:1,dir.y)
   camera.lookAt(origin.clone().add(dir))
   target.viewport.set(j%3*side,(index*2+(j>2?1:0))*side,side,side)
   target.scissor.copy(target.viewport)
   renderer.setRenderTarget(target)
   renderer.render(scene,camera)
  }
 }finally{
  renderer.setRenderTarget(old)
  renderer.shadowMap.enabled=shadow
  scene.overrideMaterial=mat;scene.background=bg
 }
}
export function projectAreas(renderer,scene){
 const groups=scene.children.filter(g=>g.userData.field&&g.visible&&g.children.length).reverse()
 groups.sort((a,b)=>b.userData.field.priority-a.userData.field.priority)
 const count=uniforms.areaCount.value=Math.min(slots,groups.length)
 for(let i=0;i<groups.length;i++){
  const g=groups[i],f=g.userData.field
  f.slot.value=i<slots?i:-1
  if(i>=count)continue
  const p=g.position,r=f.radius*g.scale.x
  uniforms.areaCenters.value[i].set(p.x,p.y,p.z,f.valid?r:-r)
  const u=new V(0,1,0).applyQuaternion(g.quaternion)
  uniforms.areaAxes.value[i].set(u.x,u.y,u.z,f.kind==='cone'?1:f.kind==='line'?2+(f.width??5)/2:0)
  let far=f.kind==='line'?Math.hypot(r,(f.width??5)/2):r
  if(['cylinder','cube','square','ring'].includes(f.kind)){
   const h=f.kind==='cube'?r:f.height??0
   uniforms.areaAxes.value[i].set(h,f.inner??0,0,['cube','square'].includes(f.kind)?-2:-1)
   far=Math.hypot(h,r)
  }
  const key=[revision,p.x,p.y,p.z,far].join(':')
  if(keys[i]!==key){
   capture(renderer,scene,i,p,far)
   keys[i]=key
  }
 }
}
// The two principal fires already have PCF maps. Smaller sources share a
// separate architecture pass so a third fire or candle can't illuminate
// the next room through a solid wall. Never use it for game visibility.
const lampLayer=8,lampSide=128,lampKeys=[]
const lampIndex={value:new Int32Array(lampCapacity+2)}
const lampDepth={value:null},lampRows={value:0}
let lampAtlas
export function barrier(mesh){mesh.layers.enable(lampLayer)}
export function lampShader(shader){
 shader.uniforms.karsLampDepth=lampDepth
 shader.uniforms.karsLampRows=lampRows
 shader.uniforms.karsLampIndex=lampIndex
 shader.fragmentShader=`
 uniform sampler2D karsLampDepth;
 uniform int karsLampRows;
 uniform int karsLampIndex[${lampCapacity+2}];
 ${lookup('lampReach','karsLampDepth','(float(textureSize(karsLampDepth,0).x)/3.)','float(karsLampRows)*2.')}
 `+shader.fragmentShader
}
export function releaseLampAtlas(){
 lampAtlas?.dispose()
 lampAtlas=null
 lampDepth.value=null
 lampRows.value=0
 lampKeys.length=0
}
export function projectLamps(renderer,scene,lamps,active){
 if(!active){if(lampAtlas)releaseLampAtlas();return}
 // The light pool reserves slots even for empty scenes. Allocate depth
 // storage only for emitters currently contributing to the frame.
 let rows=0,i=0
 for(const lamp of lamps){
  if(lamp.castShadow)i++
  else if(lamp.intensity&&lamp.distance>=0)rows++
 }
 if(rows>lampRows.value&&lampAtlas)releaseLampAtlas()
 let slot=-1
 for(const lamp of lamps){
  if(lamp.castShadow)continue
  const index=i++
  if(!lamp.intensity||lamp.distance<0)continue
  lampIndex.value[index]=++slot
  if(!lampAtlas){
   const size=Math.min(lampSide,Math.floor(renderer.capabilities.maxTextureSize/(rows*2)))
   lampAtlas=new T.WebGLRenderTarget(size*3,size*2*rows,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false})
   lampAtlas.scissorTest=true
   lampDepth.value=lampAtlas.texture
   lampRows.value=rows
  }
  const p=lamp.position,r=lamp.distance||650
  const key=[revision,p.x,p.y,p.z,r].join(':')
  if(lampKeys[slot]===key)continue
  drawFaces(renderer,scene,slot,p,r,lampAtlas.width/3,lampAtlas,lampLayer)
  lampKeys[slot]=key
 }
}
