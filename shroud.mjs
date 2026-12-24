import * as T from './three.module.js'
import {roomAt} from './rooms.mjs'
const black=new T.MeshBasicMaterial({color:0x10121a,side:T.DoubleSide})
const volumes=new T.Group(),count={value:0},data={value:null}
let map,states,signature,epoch=0,until=0
const fading=new Map(),elapsed={value:0}
export function tickRooms(now){
 elapsed.value=(now-epoch)/1000
 return now<until
}
export function known(p){
 return !map||states.get(roomAt(map,p))!==0
}
export function shroud(scene,source,status=new Map()){
 const key=JSON.stringify([...status])
 if(map===source&&key===signature)return
 epoch=performance.now();until=0;elapsed.value=0
 if(!source)fading.clear()
 for(const [id,value] of status){
  if(value!==2)fading.delete(id)
  else if(states?.get(id)<2)fading.set(id,{start:epoch,prior:states.get(id)})
 }
 for(const [id,item] of fading)if(!status.has(id)||epoch>=item.start+1000)fading.delete(id)
 else until=Math.max(until,item.start+1000)
 signature=key;map=source;states=status
 for(const m of volumes.children)m.geometry.dispose()
 volumes.clear()
 scene.add(volumes)
 const rooms=(map?.rooms??[]).filter(r=>!r.orphan&&states.has(r.group))

 for(const r of rooms){
  const level=states.get(r.group)
  if(level===0){
   const shape=new T.Shape(r.points.map(p=>new T.Vector2(p.x,p.y)))
   const mesh=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:r.top-r.y,bevelEnabled:false}),black)
   mesh.rotation.x=-Math.PI/2
   mesh.position.y=r.y
   mesh.userData.floor=r.y
   volumes.add(mesh)
  }

 }
 data.value?.dispose();data.value=null;count.value=0
 if(!rooms.length)return
 // Rasterize each vertical interval once on exploration changes. A single
 // texture sample replaces a polygon loop per fragment during movement.
 const bounds=new T.Box2()
 for(const r of rooms)for(const p of r.points)bounds.expandByPoint(p)
 const x=bounds.min.x,z=bounds.min.y
 const w=Math.max(1,bounds.max.x-x),h=Math.max(1,bounds.max.y-z)
 rect.value.set(x,z,1/w,1/h)
 const heights=[...new Set(rooms.flatMap(r=>[r.y,r.top]))].sort((a,b)=>a-b)
 const bands=Math.min(heights.length-1,64)
 if(bands<1)return
 const image=document.createElement('canvas')
 const dx=image.width=Math.min(1536,Math.ceil(w*6))
 const dy=Math.min(Math.floor(4096/bands),Math.ceil(h*6))
 image.height=bands*dy
 const ctx=image.getContext('2d')
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,dx,image.height)
 for(let i=0;i<bands;i++){
  limits.value[i]=heights[i]
  ctx.setTransform(dx/w,0,0,dy/h,-x*dx/w,i*dy-z*dy/h)
  for(let j=rooms.length-1;j>=0;j--){
   const r=rooms[j]
   if(r.y>heights[i]||r.top<=heights[i])continue
   const transition=fading.get(r.group)
   ctx.fillStyle=transition?'rgb(255,'+Math.round((epoch-transition.start)*.255)+','+(transition.prior?128:0)+')':['#000000','#808080','#ffffff'][states.get(r.group)]
   ctx.beginPath()
   for(const p of r.points)ctx.lineTo(p.x,p.y)
   ctx.fill()
  }
 }
 limits.value[bands]=heights[bands]
 const tex=data.value=new T.CanvasTexture(image)
 tex.flipY=false;tex.minFilter=tex.magFilter=T.NearestFilter;tex.generateMipmaps=false
 count.value=bands
}
const rect={value:new T.Vector4()},limits={value:new Float32Array(65)}
export function maskFloor(up,y){
 for(const m of volumes.children)m.visible=up||m.userData.floor<y-.001
}
export function shade(shader){
 shader.uniforms.revealTime=elapsed;shader.uniforms.volumeCount=count;shader.uniforms.volumeData=data
 shader.uniforms.volumeBounds=rect;shader.uniforms.volumeLimits=limits
 shader.fragmentShader=`
 uniform float revealTime;
 uniform int volumeCount;
 uniform sampler2D volumeData;
 uniform vec4 volumeBounds;
 uniform float volumeLimits[65];
 vec3 visibilityAt(vec3 p){
  vec2 uv=(p.xz-volumeBounds.xy)*volumeBounds.zw;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.))))return vec3(1.);
  for(int i=0;i<volumeCount;i++){
   if(p.y>=volumeLimits[i]-.025 && p.y<volumeLimits[i+1]-.025)
    return texture2D(volumeData,vec2(uv.x,(float(i)+uv.y)/float(volumeCount))).rgb;
  }
  return vec3(1.);
 }
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(volumeCount>0){
  vec3 maskState=visibilityAt((cameraPosition-vViewPosition*mat3(viewMatrix))*vec3(1.,1.,-1.));
  vec3 prior=maskState.b<.25?vec3(.006):vec3(dot(outgoingLight,vec3(.06,.12,.02)));
  outgoingLight=maskState.r<.75?prior:mix(prior,outgoingLight,smoothstep(0.,1.,maskState.g+revealTime));
 }
 #include <opaque_fragment>`)
}
