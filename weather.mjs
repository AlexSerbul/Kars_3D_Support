import * as T from './three.module.js'
import {floorChanges,undergroundAt} from './rooms.mjs'
import {terrainHeight} from './terrain.mjs'

// World-space exposure belongs to the physical scene, independent of
// cutaways, explored areas and which player currently has sight.
const field={value:null},rect={value:new T.Vector4()},state={value:new T.Vector3()}
let source,signature,prepared,firstOutdoor=-Infinity
function shelters(map){
 const spans=[]
 for(const r of map.rooms??[])if(!r.orphan&&r.points?.length>=3&&Number.isFinite(r.top))
  spans.push([r.points,r.top,r.openTop===true])
 for(const o of map.objects??[])if(o.points?.length>=3&&(o.roof||(o.kind==='Floor'&&o.y>0)))
  spans.push([o.points,o.y,false])
 return spans.sort((a,b)=>a[1]-b[1]||Number(a[2])-Number(b[2]))
}
function relief(map){
 const t=map.terrain
 return t?.samples&&(t.faces?.length||t.samples.some(h=>h!==0))?t:null
}
export function weatherField(map,spans=shelters(map),t=relief(map)){
 if(!spans.length&&!t)return null
 let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity
 function include(x,z){
  x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z)
 }
 for(const [points] of spans)for(const p of points)include(p.x,p.y)
 if(t?.samples){include(t.west,t.south);include(t.west+t.w,t.south+t.h)}
 if(!Number.isFinite(x0))include(0,0)
 x0=Math.floor(x0)-7;z0=Math.floor(z0)-7
 const w=Math.ceil(x1)+7-x0,h=Math.ceil(z1)+7-z0
 const nx=Math.min(1024,w*3),nz=Math.min(1024,h*3),dx=w/nx,dz=h/nz
 const data=new Uint16Array(nx*nz*2),half=T.DataUtils.toHalfFloat
 const faces=t?.faces?.length?new Map(t.faces.map(f=>[f.cell,f])):undefined
 if(t?.samples)for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  data[2*(i+j*nx)]=half(terrainHeight(t,{x:x0+dx*(i+.5),z:z0+dz*(j+.5)},faces)??0)
 }
 // Scan concave room footprints only at build time. Leave half a texel
 // on the sheltered side for wall contacts and slanted cut edges.
 for(const [points,top,open] of spans){
  const value=open?0:half(Math.max(0,top+1024))
  for(let j=0;j<nz;j++){
   const z=z0+(j+.5)*dz,xs=[]
   let a=points.at(-1)
   for(const b of points){
    if((a.y>z)!==(b.y>z))xs.push((a.x+(b.x-a.x)*(z-a.y)/(b.y-a.y)-x0)/dx)
    a=b
   }
   xs.sort((a,b)=>a-b)
   for(let k=0;k+1<xs.length;k+=2)
    for(let i=Math.floor(xs[k]);i<Math.ceil(xs[k+1]);i++)data[2*(i+j*nx)+1]=value
  }
 }
 // Negative G holds the open-air distance to shelter. Use both
 // directions to ease the transition outside a porch, never into it.
 if(spans.length){
  const dist=new Float32Array(nx*nz),diag=Math.hypot(dx,dz)
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   const k=i+j*nx
   if(!data[k*2+1])dist[k]=Math.min(6,i?dist[k-1]+dx:6,j?dist[k-nx]+dz:6,
    j&&i?dist[k-nx-1]+diag:6,j&&i+1<nx?dist[k-nx+1]+diag:6)
  }
  for(let j=nz-1;j>=0;j--)for(let i=nx-1;i>=0;i--){
   const k=i+j*nx
   if(data[k*2+1])continue
   dist[k]=Math.min(dist[k],i+1<nx?dist[k+1]+dx:6,j+1<nz?dist[k+nx]+dz:6,
    j+1<nz&&i?dist[k+nx-1]+diag:6,j+1<nz&&i+1<nx?dist[k+nx+1]+diag:6)
   data[k*2+1]=half(-dist[k])
  }
 }else{
  const clear=half(-6)
  for(let i=1;i<data.length;i+=2)data[i]=clear
 }
 return {data,nx,nz,x0,z0,w,h}
}
export function releaseWeather(){
 field.value?.dispose();field.value=null;source=signature=prepared=null
 state.value.x=0
}
export function prepareWeather(map){
 source=map
 firstOutdoor=undergroundAt(map,-Infinity)?(floorChanges(map?.undergroundFloors)[0]??Infinity):-Infinity
 setWeather(map?.weather)
}
export function setWeather(weather){
 const strength=weather?.mist
 state.value.x=Number.isFinite(strength)?Math.min(1,Math.max(0,strength)):0
 if(!state.value.x||!source||prepared===source)return
 const spans=shelters(source),t=relief(source)
 const key=JSON.stringify([spans,t?.samples&&[t.west,t.south,t.w,t.h,t.samples,t.faces]])
 if(key===signature){prepared=source;return}
 const mask=weatherField(source,spans,t)
 if(!mask){
  rect.value.set(0,0,0,0)
  field.value?.dispose();field.value=null;signature=key;prepared=source
  return
 }
 const {data,nx,nz,x0,z0,w,h}=mask
 const tex=new T.DataTexture(data,nx,nz,T.RGFormat,T.HalfFloatType)
 tex.minFilter=tex.magFilter=T.LinearFilter
 tex.needsUpdate=true
 field.value?.dispose();field.value=tex;signature=key;prepared=source
 rect.value.set(x0,z0,1/w,1/h)
}
export function weatherFrame(now,night,limit=Infinity){
 state.value.y=night
 state.value.z=now*.0001
 return state.value.x>0&&limit>firstOutdoor
}
export function weatherShader(shader,figure=false){
 Object.assign(shader.uniforms,{weatherMap:field,weatherBounds:rect,weatherState:state})
 shader.fragmentShader=`
 uniform highp sampler2D weatherMap;
 uniform vec4 weatherBounds;
 uniform vec3 weatherState;
 float bankHash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
 }
 float bankNoise(vec2 p){
  vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
  return mix(mix(bankHash(i),bankHash(i+vec2(1,0)),u.x),
   mix(bankHash(i+vec2(0,1)),bankHash(i+1.),u.x),u.y);
 }
 vec3 bankMist(vec3 c,vec3 world,float distanceToEye){
  vec2 uv=(world.xz-weatherBounds.xy)*weatherBounds.zw;
  float ground=0.,exposure=1.;
  if(weatherBounds.z>0.&&all(greaterThanEqual(uv,vec2(0)))&&all(lessThan(uv,vec2(1)))){
   ivec2 p=ivec2(uv*vec2(textureSize(weatherMap,0)));
   float ceiling=texelFetch(weatherMap,p,0).g;
   vec2 filtered=textureLod(weatherMap,uv,0.).rg;
   ground=filtered.r;
   exposure=ceiling>0.?step(ceiling-1024.,world.y+.001):smoothstep(0.,5.8,-filtered.g);
  }
  float h=max(0.,world.y-ground);
  vec3 result=c;
  if(h<22.&&exposure>0.){
   vec2 a=world.xz*mat2(.92,.392,-.392,.92);
   float t=weatherState.z;
   float drift=bankNoise(a*vec2(.026,.052)-vec2(t*.12,t*.051));
   float bank=bankNoise(a*vec2(.054,.158)+vec2(t*.07,drift*1.6));
   float body=.65*drift+.35*bank;
   float height=1.-smoothstep(0.,6.+16.*body,h);
   float density=(.09+.58*smoothstep(.16,.88,body))*height;
   float falloff=.52+.48*smoothstep(6.,70.,distanceToEye);
   vec3 veil=mix(vec3(.54,.685,.8),vec3(.069,.106,.159),weatherState.y);
   result=mix(c,veil,density*exposure*falloff*weatherState.x*${figure?'.46':'1.'});
  }
  return result;
 }
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(weatherState.x>0.){
  vec3 weatherPoint=(cameraPosition-vViewPosition*mat3(viewMatrix))*vec3(1.,1.,-1.);
  if(!grimBelow(weatherPoint.y))outgoingLight=bankMist(outgoingLight,weatherPoint,length(vViewPosition));
 }
 #include <opaque_fragment>`)
}
