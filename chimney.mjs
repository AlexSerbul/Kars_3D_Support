import {particleWeather,particleMist} from './grim.mjs'
import * as T from './three.module.js'
import {shade} from './shroud.mjs'
import {rgb} from './relief.mjs'

// A closed course profile and a recessed flue. Work in local feet relative
// to the mantel, then follow the hearth's GLB transform, including scale.
export function shaft(height,limit=height){
 const xyz=[],uv=[],colors=[]
 const neck=Math.min(1.45,height*.37),cap=Math.min(.56,height*.39)
 const courses=[
  [1.75,.92,0,1],[1.75,.92,neck*.25,.93],
  [1,.78,neck,1],[1,.78,height-cap,1],
  [1.13,.87,height-cap*.86,.64],[1.13,.87,height-cap*.53,.84],
  [1.21,.98,height-cap*.39,1.17],[1.21,.98,height-.045,.95],
  [1.16,.93,height,1.19],[.62,.44,height,.85],
  [.56,.38,height-.08,.27],[.56,.38,height-cap,.055]
 ]
 if(limit<height){
  // Cut the original profile at the selected floor. Keep its taper and
  // close the cut without moving the chimney crown down to this level.
  const i=courses.findIndex(c=>c[2]>=limit)
  const a=courses[i-1],b=courses[i],t=(limit-a[2])/(b[2]-a[2])
  courses.splice(i,Infinity,a.map((v,j)=>v+(b[j]-v)*t))
 }
 const corners=[[-1,1],[1,1],[1,-1],[-1,-1]]
 function vertex(j,i){
  const [w,d,y,gain]=courses[j],[x,z]=corners[i%4]
  xyz.push(x*w,y,z*d)
  uv.push(i*2,y+(j>=9?.6:0))
  colors.push(gain,gain,gain)
 }
 for(let j=0;j<courses.length-1;j++)for(let i=0;i<4;i++){
  vertex(j,i);vertex(j,i+1);vertex(j+1,i+1)
  vertex(j,i);vertex(j+1,i+1);vertex(j+1,i)
 }
 for(const i of [0,1,2,0,2,3])vertex(courses.length-1,i)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.computeVertexNormals()
 return g
}
let serial=0
function plume(){
 const pts=[],uv=[],seq=[],idx=[]
 for(let i=0;i<21;i++){
  const k=i*4
  for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
   pts.push(0,0,0);uv.push(x,y);seq.push(i/21)
  }
  idx.push(k,k+1,k+2,k,k+2,k+3)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 g.setAttribute('sequence',new T.Float32BufferAttribute(seq,1))
 g.setIndex(idx)
 g.boundingSphere=new T.Sphere(new T.Vector3(1,4,0),7)
 const mat=new T.ShaderMaterial({
  transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
  uniforms:{...particleWeather,time:{value:0},phase:{value:(serial++*.382)%1}},
  vertexShader:`
 ${particleMist}
   attribute float sequence;
   uniform float time,phase;
   varying vec3 puff,world;
   void main(){
    float cycle=sequence+time*.201+phase;
    float t=fract(cycle),id=sequence*158.+floor(cycle)*13.;
    float radius=(.44+1.25*t)*(.91+.19*sin(id));
    vec3 p=vec3(2.9*t*t+.43*t*sin(time*1.35+5.*t)+.21*sin(id),7.8*t,.36*sin(5.*t-time)*t+.11*cos(id));
    vec4 mv=modelViewMatrix*vec4(p,1.);
    mv.xy+=uv*radius*length(modelViewMatrix[0].xyz);
    puff=vec3(uv,t);
    world=cameraPosition+mv.xyz*mat3(viewMatrix);
    transmissionAtEdge=clearAir(world);
    gl_Position=projectionMatrix*mv;
   }`,
  fragmentShader:`
 varying float transmissionAtEdge;
   varying vec3 puff,world;
   void main(){
    float t=puff.z;
    vec2 p=puff.xy;
    float d=length(p)+.12*sin(p.x*5.+7.*t)*sin(p.y*6.-5.*t);
    float a=(1.-smoothstep(.17,.94,d))*smoothstep(0.,.06,t)*(1.-smoothstep(.18,1.,t));
    a*=transmissionAtEdge;
    if(a<.01)discard;
    if((volumeCount>0||karsInterior)&&visibilityAt(world*vec3(1.,1.,-1.)).r<.5)discard;
    vec3 ash=mix(vec3(.118,.107,.099),vec3(.55,.54,.52),smoothstep(0.,.61,t+.12*p.y));
    gl_FragColor=linearToOutputTexel(vec4(ash,.31*a));
   }`
 })
 shade(mat,false)
 const mesh=new T.Mesh(g,mat)
 mesh.name='Hearth smoke'
 mesh.userData.karsEffect=true;mesh.userData.fireReach=0
 mesh.raycast=()=>{}
 mesh.visible=false
 return mesh
}
export function chimney(f,root,ghost){
 const h=f.chimney?.height
 if(f.asset!=='Open hearth'||!Number.isFinite(h)||h<1||h>100)return
 const color=rgb(f.chimney.color)
 const material=new T.MeshStandardMaterial({vertexColors:true,color:color??0x937f6b,roughness:.87})
 Object.assign(material.userData,{detail:'stack',layer:1,paint:color})
 const body=new T.Mesh(shaft(h),material)
 body.position.set(0,3.68*.3048,-.15*.3048)
 body.scale.setScalar(.3048)
 root.add(body)
 const mesh=ghost?null:plume()
 if(mesh){mesh.position.y=h;body.add(mesh)}
 let shown=h
 function cut(y){
  body.updateWorldMatrix(true,false)
  const e=body.matrixWorld.elements
  const end=Math.max(0,Math.min(h,(y-e[13])/e[5]))
  body.visible=end>0
  if(end>0&&Math.abs(end-shown)>.00001){
   body.geometry.dispose()
   body.geometry=shaft(h,end)
   shown=end
  }
  return end>=h
 }
 return {body,mesh,cut,dispose(){
  body.removeFromParent();material.dispose();body.geometry.dispose()
  mesh?.material.dispose();mesh?.geometry.dispose()
 }}
}
