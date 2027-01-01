import {rainfall} from './rain.mjs'
import * as T from './three.module.js'
import {floorChanges,undergroundAt} from './rooms.mjs'
import {profileHeight,terrainHeight} from './terrain.mjs'

// World-space exposure belongs to the physical scene, independent of
// cutaways, explored areas and which player currently has sight.
const field={value:null},rect={value:new T.Vector4()},state={value:new T.Vector3()}
const drops=rainfall(field,rect)
export const groundWeather={mudAmount:{value:0},mudLayer:{value:0},mudAir:{value:0}}
let rain=0
export function rainFrame(scene,now,night,limit,focus,show,roofs){
 return drops.frame(scene,source,rain,now,night,limit,focus,firstOutdoor,show,roofs)
}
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
  }else if(o.points?.length>=3&&(o.roof||o.kind==='Floor'||o.kind==='Roof')){
   spans.push([o.points,o.y??0,'lid'])
   cuts.add(o.y??0)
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
// Flood whole unobstructed runs at once. A seed is inserted only
// when its complete horizontal run has been marked.
function exterior(block,nx,queue){
 let end=0
 function run(k){
  const row=k-k%nx
  let start=k
  while(start>row&&!block[start-1])start--
  while(k<row+nx&&!block[k])k++
  block.fill(2,start,k)
  queue[end++]=start
  return k
 }
 function next(k,stop){
  while(k<stop)k=block[k]?k+1:run(k)
 }
 run(0)
 for(let i=0;i<end;i++){
  const start=queue[i],limit=start-start%nx+nx
  let stop=start
  while(stop<limit&&block[stop]===2)stop++
  if(start>=nx)next(start-nx,stop-nx)
  if(start+nx<block.length)next(start+nx,stop+nx)
 }
}
function groundHeights(t,ground,x0,z0,dx,dz,nx,nz){
 const faces=new Map(),profiles=new Uint8Array(t.w*t.h)
 for(const f of t.faces??[]){
  faces.set(f.cell,f)
  if(f.mode!=='Cliff'||!(f.profile>0))continue
  const [i,j]=f.cell.split(',').map(Number)
  if(i>=0&&i<t.w&&j>=0&&j<t.h)profiles[i+j*t.w]=1
 }
 const half=T.DataUtils.toHalfFloat
 for(let row=0;row<nz;row++){
  const z=z0+dz*(row+.5),v=z-t.south
  if(z<t.south||z>t.south+t.h)continue
  const j=Math.min(t.h-1,Math.floor(v))
  for(let col=0;col<nx;col++){
   const x=x0+dx*(col+.5),u=x-t.west
   if(x<t.west||x>t.west+t.w)continue
   const i=Math.min(t.w-1,Math.floor(u))
   const height=profiles[i+j*t.w]?terrainHeight(t,{x,z},faces):profileHeight(t,i,j,u-i,v-j,0)
   ground[col+row*nx]=half(height)
  }
 }
}
function falloff(bounds,block,cover,dist,first){
 const {nx,nz,xMin,xMax,zMin,zMax,dx,dz,diag}=bounds
 const half=T.DataUtils.toHalfFloat
 // Freestanding posts are not indoors. Only inaccessible air counts.
 // Fade outward by a wall thickness so interpolated samples stay dry.
 const slice=new Uint16Array(block.length).fill(half(1))
 let enclosed=false
 for(let j=zMin;j<zMax;j++)for(let i=xMin;i<xMax;i++){
  const k=i+j*nx
  if(cover[k]===2||cover[k]===1&&block[k]===0){dist[k]=0;enclosed=true;continue}
  dist[k]=Math.min(3,i?dist[k-1]+dx:3,j?dist[k-nx]+dz:3,
   j&&i?dist[k-nx-1]+diag:3,j&&i+1<nx?dist[k-nx+1]+diag:3)
 }
 if(!enclosed&&first)return null
 for(let j=zMax-1;j>=zMin;j--)for(let i=xMax-1;i>=xMin;i--){
  const k=i+j*nx
  if(!dist[k]){slice[k]=0;continue}
  dist[k]=Math.min(dist[k],i+1<nx?dist[k+1]+dx:3,j+1<nz?dist[k+nx]+dz:3,
   j+1<nz&&i?dist[k+nx-1]+diag:3,j+1<nz&&i+1<nx?dist[k+nx+1]+diag:3)
  if(dist[k]<2.3)slice[k]=half(Math.max(0,(dist[k]-.5)/1.8))
 }
 return slice
}
function different(a,b){
 for(let i=0;i<a.length;i++)if(a[i]!==b[i])return true
 return false
}
// Trace air from the perimeter at each storey. A roof or deck alone
// cannot close an arcade. Intact wall paths include door/window spans,
// so toggling a door never floods the entire room with weather.
export function weatherField(map,{spans,walls,cuts}=shelters(map),t=relief(map),withLids=false){
 const levels=cuts.filter(y=>y>=firstAir(map))
 if(!levels.length&&!t&&!spans.length)return null
 let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity
 function include(x,z){
  x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z)
 }
 for(const [points] of spans)for(const p of points)include(p.x,p.y)
 const left=x0,bottom=z0,right=x1,top=z1
 for(const [points] of walls)for(const p of points)include(p.x,p.y)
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
 const ground=new Uint16Array(size)
 if(t)groundHeights(t,ground,x0,z0,dx,dz,nx,nz)
 if(steps.length<2&&!(withLids&&spans.length))return t?{data:ground,nx,nz,x0,z0,w,h,heights:[],depth:1}:null
 // No covered pixel exists outside the lid and room bounds. Preserve
 // a full 3 ft feather and one pixel of conservative rasterization.
 const xMin=Math.max(0,Math.floor((left-3-x0)/dx)-1),xMax=Math.min(nx,Math.ceil((right+3-x0)/dx)+1)
 const zMin=Math.max(0,Math.floor((bottom-3-z0)/dz)-1),zMax=Math.min(nz,Math.ceil((top+3-z0)/dz)+1)
 const block=new Uint8Array(size),cover=new Uint8Array(size),queue=new Int32Array(size)
 const dist=new Float32Array(size).fill(3)
 const bounds={nx,nz,xMin,xMax,zMin,zMax,dx,dz,diag:Math.hypot(dx,dz)}
 function fill(points,value,target=cover){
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
   for(let k=0;k+1<xs.length;k+=2)target.fill(value,j*nx+Math.floor(xs[k]),j*nx+Math.ceil(xs[k+1]))
  }
 }
 function trace(a,b){
  const x=(a.x-x0)/dx,z=(a.y-z0)/dz,u=(b.x-a.x)/dx,v=(b.y-a.y)/dz
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(u),Math.abs(v))*2))
  for(let i=0;i<=n;i++)block[Math.floor(x+u*i/n)+nx*Math.floor(z+v*i/n)]=1
 }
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
  exterior(block,nx,queue)
  const slice=falloff(bounds,block,cover,dist,!heights.length)
  if(!slice)continue
  if(heights.length&&!different(slice,layers.at(-1)))continue
  heights.push(y);layers.push(slice)
 }
 // One extra slice of the existing array keeps fully painted, lit roads
 // within the WebGL2 minimum 16 fragment samplers. High lids win.
 const lids=withLids?spans.filter(a=>a[2]!=='sky').sort((a,b)=>a[1]-b[1]):[]
 if(!heights.length&&!t&&!lids.length)return null
 const mudLayer=lids.length?layers.length:0
 if(mudLayer){
  const roof=new Uint16Array(size).fill(T.DataUtils.toHalfFloat(-65504))
  for(const [points,y] of lids)fill(points,T.DataUtils.toHalfFloat(y),roof)
  layers.push(roof)
 }
 if(heights.length)heights.push(steps.at(-1))
 const data=new Uint16Array(size*layers.length)
 layers.forEach((a,i)=>data.set(a,i*size))
 return {data,nx,nz,x0,z0,w,h,heights,mudLayer,depth:layers.length}
}
function firstAir(map){
 return undergroundAt(map,-Infinity)?(floorChanges(map?.undergroundFloors)[0]??Infinity):-Infinity
}
export function releaseWeather(){
 field.value?.dispose();field.value=null;source=signature=prepared=null
 drops.release();groundWeather.mudLayer.value=groundWeather.mudAmount.value=0;rain=0;state.value.x=0
}
export function prepareWeather(map){
 source=map
 firstOutdoor=firstAir(map)
 setWeather(map?.weather)
}
export function setWeather(weather){
 rain=Number.isFinite(weather?.rain)?Math.min(1,Math.max(0,weather.rain)):0
 const mud=Number.isFinite(weather?.mud)?Math.min(1,Math.max(0,weather.mud)):0
 groundWeather.mudAmount.value=mud
 groundWeather.mudAir.value=Math.max(-65504,Math.min(65504,firstOutdoor))
 const strength=weather?.mist
 state.value.x=Number.isFinite(strength)?Math.min(1,Math.max(0,strength)):0
 if(!(state.value.x||rain||mud)||!source||prepared===source)return
 const spans=shelters(source),t=relief(source)
 const key=JSON.stringify([firstOutdoor,spans,t?.samples&&[t.west,t.south,t.w,t.h,t.samples,t.faces]])
 if(key===signature){prepared=source;return}
 const mask=weatherField(source,spans,t,true)
 groundWeather.mudLayer.value=mask?.mudLayer??0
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
 vec3 bankMist(vec3 c,vec3 world,float distanceToEye,out float outside){
  vec2 uv=(world.xz-weatherBounds.xy)*weatherBounds.zw;
  float ground=0.,exposure=1.;
  if(weatherBounds.z>0.&&all(greaterThanEqual(uv,vec2(0)))&&all(lessThan(uv,vec2(1)))){
   ground=textureLod(weatherMap,vec3(uv,0.),0.).r;
   // Four storey thresholds per read. Ignore unused lanes in the
   // last vector, including data retained from a previous scene.
   int layer=0;
   for(int i=0;i<weatherCount;i+=4){
    vec4 floors=weatherFloors[i/4];
    if(world.y+.02<floors.x)break;
    if(i+1>=weatherCount||world.y+.02<floors.y){layer+=1;break;}
    if(i+2>=weatherCount||world.y+.02<floors.z){layer+=2;break;}
    if(i+3>=weatherCount||world.y+.02<floors.w){layer+=3;break;}
    layer+=4;
   }
   if(layer>0&&layer<weatherCount)
    exposure=smoothstep(0.,1.,textureLod(weatherMap,vec3(uv,float(layer)),0.).r);
  }
  outside=exposure;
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
   // Fade only the nearby weather banks. Keep distant haze and the terrain border intact.
   falloff*=mix(.27,1.,smoothstep(5.,48.,distanceToEye));
   vec3 veil=mix(vec3(.54,.685,.8),vec3(.069,.106,.159),weatherState.y);
   result=mix(c,veil,density*exposure*falloff*weatherState.x*${figure?'.46':'1.'});
  }
  return result;
 }
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 float weatherExposure=0.;
 if(weatherState.x>0.){
  if(!grimBelow(outdoorPoint.y))outgoingLight=bankMist(outgoingLight,outdoorPoint,length(vViewPosition),weatherExposure);
 }
 #include <opaque_fragment>`)
}
