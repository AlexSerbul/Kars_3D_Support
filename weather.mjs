import * as T from './three.module.js'
import {floorChanges,undergroundAt} from './rooms.mjs'
import {terrainHeight} from './terrain.mjs'

// World-space exposure belongs to the physical scene, independent of
// cutaways, explored areas and which player currently has sight.
const field={value:null},rect={value:new T.Vector4()},state={value:new T.Vector3()}
let source,signature,prepared,firstOutdoor=-Infinity
const breaks={value:new Float32Array(64)},bands={value:0}
function shelters(map){
 const spans=[],walls=[],cuts=new Set()
 for(const r of map.rooms??[])if(!r.orphan&&r.points?.length>=3&&Number.isFinite(r.top)){
  spans.push([r.points,r.top,r.openTop?'sky':'room',r.y??0])
  cuts.add(r.y??0);cuts.add(r.top)
 }
 for(const o of map.objects??[]){
  if(o.kind==='Wall'&&o.points?.length>1&&o.rise>=4){
   walls.push([o.points,o.y,o.y+o.rise,!!o.closed])
  }else if(o.points?.length>=3&&(o.roof||o.kind==='Floor')){
   spans.push([o.points,o.y,'lid'])
   cuts.add(o.y)
  }
 }
 if(!spans.length)return {spans,walls:[],cuts:[]}
 for(const [,y,top] of walls){cuts.add(y);cuts.add(top)}
 return {spans,walls,cuts:[...cuts].sort((a,b)=>a-b)}
}
function relief(map){
 const t=map.terrain
 return t?.samples&&(t.faces?.length||t.samples.some(h=>h!==0))?t:null
}
// Trace air from the perimeter at each storey. A roof or deck alone
// cannot close an arcade. Intact wall paths include door/window spans,
// so toggling a door never floods the entire room with weather.
export function weatherField(map,{spans,walls,cuts}=shelters(map),t=relief(map)){
 const levels=cuts.filter(y=>y>=firstAir(map))
 if(!levels.length&&!t)return null
 let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity
 function include(x,z){
  x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z)
 }
 for(const [points] of [...spans,...walls])for(const p of points)include(p.x,p.y)
 if(t){include(t.west,t.south);include(t.west+t.w,t.south+t.h)}
 if(!Number.isFinite(x0))return null
 x0=Math.floor(x0)-4;z0=Math.floor(z0)-4
 const w=Math.ceil(x1)+4-x0,h=Math.ceil(z1)+4-z0
 // Bound the array even on dense settlements with many different eaves.
 // Prefer complete lower storeys, where a low mist is actually visible.
 let maxGround=0
 if(t)for(const y of t.samples)maxGround=Math.max(maxGround,y)
 const steps=levels.filter((y,i)=>!i||levels[i-1]<maxGround+22).slice(0,64)
 const cap=Math.min(1024,Math.floor(Math.sqrt(4194304/(steps.length+1))))
 const nx=Math.min(cap,w*3),nz=Math.min(cap,h*3),dx=w/nx,dz=h/nz,size=nx*nz
 const half=T.DataUtils.toHalfFloat,ground=new Uint16Array(size)
 const faces=t?.faces?.length?new Map(t.faces.map(f=>[f.cell,f])):undefined
 if(t)for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  ground[i+j*nx]=half(terrainHeight(t,{x:x0+dx*(i+.5),z:z0+dz*(j+.5)},faces)??0)
 }
 const block=new Uint8Array(size),cover=new Uint8Array(size),queue=new Int32Array(size)
 const dist=new Float32Array(size),diag=Math.hypot(dx,dz)
 function fill(points,value){
  let lo=nz,hi=0
  for(const p of points){const j=(p.y-z0)/dz;lo=Math.min(lo,Math.floor(j));hi=Math.max(hi,Math.ceil(j))}
  for(let j=lo;j<hi;j++){
   const z=z0+(j+.5)*dz,xs=[]
   let a=points.at(-1)
   for(const b of points){
    if((a.y>z)!==(b.y>z))xs.push((a.x+(b.x-a.x)*(z-a.y)/(b.y-a.y)-x0)/dx)
    a=b
   }
   xs.sort((a,b)=>a-b)
   for(let k=0;k+1<xs.length;k+=2)cover.fill(value,j*nx+Math.floor(xs[k]),j*nx+Math.ceil(xs[k+1]))
  }
 }
 function trace(a,b){
  const x=(a.x-x0)/dx,z=(a.y-z0)/dz,u=(b.x-a.x)/dx,v=(b.y-a.y)/dz
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(u),Math.abs(v))*2))
  for(let i=0;i<=n;i++)block[Math.floor(x+u*i/n)+nx*Math.floor(z+v*i/n)]=1
 }
 let tail
 function visit(k){if(block[k]===0){block[k]=2;queue[tail++]=k}}
 const layers=[ground],heights=[]
 for(let level=0;level<steps.length-1;level++){
  const y=steps[level]
  cover.fill(0);block.fill(0)
  for(const [points,top,type] of spans)if(type==='lid'&&top>y)fill(points,1)
  for(const kind of ['room','sky'])for(const [points,top,type,base] of spans)
   if(kind===type&&base<=y&&top>y)fill(points,kind==='sky'?0:2)
  for(const [points,bottom,top,closed] of walls)if(y>=bottom&&y<top){
   for(let i=1;i<points.length;i++)trace(points[i-1],points[i])
   if(closed)trace(points.at(-1),points[0])
  }
  tail=0;visit(0)
  for(let head=0;head<tail;head++){
   const k=queue[head]
   if(k%nx)visit(k-1)
   if(k%nx<nx-1)visit(k+1)
   if(k>=nx)visit(k-nx)
   if(k+nx<size)visit(k+nx)
  }
  // Freestanding posts are not indoors. Only inaccessible air counts.
  // Fade outward by a wall thickness so interpolated samples stay dry.
  const slice=new Uint16Array(size)
  let enclosed=false
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   const k=i+j*nx
   if(cover[k]===2||cover[k]===1&&block[k]===0){dist[k]=0;enclosed=true;continue}
   dist[k]=Math.min(3,i?dist[k-1]+dx:3,j?dist[k-nx]+dz:3,
    j&&i?dist[k-nx-1]+diag:3,j&&i+1<nx?dist[k-nx+1]+diag:3)
  }
  if(!enclosed&&!heights.length)continue
  for(let j=nz-1;j>=0;j--)for(let i=nx-1;i>=0;i--){
   const k=i+j*nx
   if(!dist[k])continue
   dist[k]=Math.min(dist[k],i+1<nx?dist[k+1]+dx:3,j+1<nz?dist[k+nx]+dz:3,
    j+1<nz&&i?dist[k+nx-1]+diag:3,j+1<nz&&i+1<nx?dist[k+nx+1]+diag:3)
   slice[k]=half(Math.max(0,Math.min(1,(dist[k]-.5)/1.8)))
  }
  if(heights.length&&slice.every((v,k)=>v===layers.at(-1)[k]))continue
  heights.push(y);layers.push(slice)
 }
 if(!heights.length&&!t)return null
 if(heights.length)heights.push(steps.at(-1))
 const data=new Uint16Array(size*layers.length)
 layers.forEach((a,i)=>data.set(a,i*size))
 return {data,nx,nz,x0,z0,w,h,heights,depth:layers.length}
}
function firstAir(map){
 return undergroundAt(map,-Infinity)?(floorChanges(map?.undergroundFloors)[0]??Infinity):-Infinity
}
export function releaseWeather(){
 field.value?.dispose();field.value=null;source=signature=prepared=null
 state.value.x=0
}
export function prepareWeather(map){
 source=map
 firstOutdoor=firstAir(map)
 setWeather(map?.weather)
}
export function setWeather(weather){
 const strength=weather?.mist
 state.value.x=Number.isFinite(strength)?Math.min(1,Math.max(0,strength)):0
 if(!state.value.x||!source||prepared===source)return
 const spans=shelters(source),t=relief(source)
 const key=JSON.stringify([firstOutdoor,spans,t?.samples&&[t.west,t.south,t.w,t.h,t.samples,t.faces]])
 if(key===signature){prepared=source;return}
 const mask=weatherField(source,spans,t)
 if(!mask){
  bands.value=0;rect.value.set(0,0,0,0)
  field.value?.dispose();field.value=null;signature=key;prepared=source
  return
 }
 const {data,nx,nz,x0,z0,w,h,depth,heights}=mask
 breaks.value.set(heights);bands.value=heights.length
 const tex=new T.DataArrayTexture(data,nx,nz,depth)
 tex.format=T.RedFormat;tex.type=T.HalfFloatType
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
 Object.assign(shader.uniforms,{weatherMap:field,weatherFloors:breaks,weatherCount:bands,weatherBounds:rect,weatherState:state})
 // At partially covered pixels, the pixel center can project far below
 // a thin leg or trim. Interpolate inside the primitive for weather only.
 shader.vertexShader='centroid varying vec3 outdoorPoint;\n'+(shader.vertexShader??'').replace('#include <project_vertex>',`
  #include <project_vertex>
  outdoorPoint=(cameraPosition+mvPosition.xyz*mat3(viewMatrix))*vec3(1.,1.,-1.);
 `)
 shader.fragmentShader=`
 centroid varying vec3 outdoorPoint;
 uniform highp sampler2DArray weatherMap;
 uniform vec4 weatherFloors[16];
 uniform int weatherCount;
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
   ground=textureLod(weatherMap,vec3(uv,0.),0.).r;
   int layer=0;
   for(int i=0;i<weatherCount;i++){
    if(world.y+.02<weatherFloors[i/4][i%4])break;
    layer++;
   }
   if(layer>0&&layer<weatherCount)
    exposure=smoothstep(0.,1.,textureLod(weatherMap,vec3(uv,float(layer)),0.).r);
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
  if(!grimBelow(outdoorPoint.y))outgoingLight=bankMist(outgoingLight,outdoorPoint,length(vViewPosition));
 }
 #include <opaque_fragment>`)
}
