import * as T from './three.module.js'
import {lampCapacity} from './light-pool.mjs'
// Three sorts shadow casters first and keeps insertion order within each
// group. The same uniform array backs every built-in lit material.
// Intersect conservative X, Y and Z light lists. The two boundary
// buckets extend to infinity. Always keep the original summation order.
const bins=new Int32Array(96),base=new Float32Array(3)
function occupy(axis,min,max,bit){
 const offset=axis*32
 const cell=v=>offset+Math.max(0,Math.min(31,Math.floor((v-base[axis])*.125)))
 for(let i=cell(min-.1);i<=cell(max+.1);i++)bins[i]|=bit
}
const bands=new Float32Array((lampCapacity+2)*2)
export const fireBowls=new Float32Array(lampCapacity+2)
export const fireWidths=new Float32Array(lampCapacity+2)
export function lampFloors(lamps,focus){
 bins.fill(0)
 if(focus){base[0]=focus.x-128;base[1]=focus.y-128;base[2]=focus.z-128}
 let index=0
 for(const shadow of [true,false])for(const l of lamps)if(l.castShadow===shadow){
  if(!shadow&&l.intensity&&l.distance>=0&&l.position){
   const r=l.distance||Infinity,{x,y,z}=l.position,bit=1<<(index>>1)
   occupy(0,x-r,x+r,bit)
   occupy(1,Math.max(y-r,l.userData.low??-1e7),Math.min(y+r,l.userData.high??1e7),bit)
   occupy(2,z-r,z+r,bit)
  }
  fireBowls[index>>1]=l.userData.beacon?1:0
  fireWidths[index>>1]=l.userData.fireWidth??0
  bands[index++]=l.userData.low??-1e7
  bands[index++]=l.userData.high??1e7
 }
 return bands
}
// Only the Support renderer imports this vendored copy. Encode the bright
// radius in the negative decay of an opted-in lamp. Normal lights retain
// Three's stock physical attenuation. No extra per-pixel scene loops.
export function fireCurve(){
 const chunks=T.ShaderChunk
 const old='light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );'
 const point='getPointLightInfo( pointLight, geometryPosition, directLight );'
 if(chunks.lights_pars_begin.includes('karsBright'))return
 if(!chunks.lights_pars_begin.includes(old)||!chunks.lights_fragment_begin.includes(point))throw Error('Unexpected lighting shader')

 for(const lib of Object.values(T.ShaderLib))if(lib.uniforms.pointLights)Object.assign(lib.uniforms,{karsBands:{value:bands},karsBins:{value:bins},karsBase:{value:base}})
 chunks.lights_pars_begin='uniform highp ivec4 karsBins[24]; uniform vec3 karsBase; uniform vec2 karsBands['+(lampCapacity+2)+'];\n'+chunks.lights_pars_begin
 const shadows=chunks.shadowmap_pars_fragment
 const at=shadows.indexOf('float getPointShadow(')
 const insert=shadows.indexOf('vec2 offset',at)
 const last=shadows.indexOf('#else',insert)
 if(at<0||insert<at||last<insert)throw Error('Unexpected point shadow shader')
 // Sample a disk perpendicular to the light ray. The old four widely
 // separated cubemap taps produced four distinct copies of distant edges.
 const disk=Array.from({length:12},(_,i)=>{
  const a=i*2.39996323,r=Math.sqrt((i+.5)/12)
  return 'vec2('+(r*Math.cos(a)).toFixed(5)+','+(r*Math.sin(a)).toFixed(5)+')'
 })
 chunks.shadowmap_pars_fragment=shadows.slice(0,insert)+`
  float reach = smoothstep(4., 32., lightToPositionLength);
  // The low stone ring sees the width of the fire. Taper back to
  // ordinary filtering beyond the ring so remote walls stay opaque.
  float ring = shadowRadius>6. ? 1.-smoothstep(3.5,7.,lightToPositionLength) : 0.;
  float spread = texelSize.y * mix(mix(1.5,min(shadowRadius,5.5),reach),shadowRadius,ring);
  vec3 axisU=normalize(cross(bd3D,abs(bd3D.y)<.95?vec3(0.,1.,0.):vec3(1.,0.,0.)));
  vec3 axisV=cross(bd3D,axisU);
  const vec2 offsets[12]=vec2[12](${disk.join(",")});
  shadow=0.;
  for(int tap=0;tap<12;tap++){
   vec2 o=offsets[tap];
   shadow+=texture2DCompare(shadowMap,cubeToUV(bd3D+(axisU*o.x+axisV*o.y)*spread,texelSize.y),dp);
  }
  shadow/=12.;
  shadow+=ring*.22*shadow*(1.-shadow);
 `+shadows.slice(last)
 chunks.lights_pars_begin=chunks.lights_pars_begin.replace(old,`
 if(pointLight.decay<0.){
  float karsBright=max(.001,-pointLight.decay);
  float outer=pointLight.distance;
  float core=1.-smoothstep(0.,karsBright,lightDistance);
  float dim=1.-smoothstep(karsBright, max(karsBright+.001,outer),lightDistance);
  float rim=1.-smoothstep(outer*.94,outer,lightDistance);
  light.color*=(.44*core+.56*dim*mix(dim,1.,.36))*rim;
 }else{${old}}`)
 const sun='getDirectionalLightInfo( directionalLight, directLight );'
 const direct=chunks.lights_fragment_begin.replace(sun,sun+`
 #ifdef GRIM_CLIMATE
 if(grimCellar){directLight.visible=false;directLight.color=vec3(0.);}
 #endif
 `)
 const start=direct.indexOf(point),end=direct.indexOf(';',direct.indexOf('RE_Direct(',start))+1
 const first=direct.lastIndexOf('#pragma unroll_loop_start',start)
 const lastLoop=direct.indexOf('#pragma unroll_loop_end',end)
 if(first<0||end<start||lastLoop<end)throw Error('Unexpected point light loop')
 const evaluate=direct.slice(start,end)
 const body=evaluate.replace(point,point+`
  if(pointLight.decay<0.){
   directLight.color*=smoothstep(-.38,.06,dot(geometryNormal,directLight.direction));
   directLight.direction=normalize(directLight.direction+.69*geometryNormal);
  }`)
 // Keep sampler indices constant for shadowed lights. The remaining lights
 // share one short loop, including on devices with many local emitters.
 const plain=body.slice(0,body.indexOf('#if'))+body.slice(body.indexOf('RE_Direct('))
 function shade(code,index){
  // Approximate lit air only at surfaces receiving this exact light.
  // The direct color already carries slot fade, radial cutoff and shadow.
  code=code.replace('RE_Direct(', `
   #ifdef GRIM_SURFACES
    float width=grimWidths[ ${index} ];
    if(grimActive&&width>0.){
     float d2=dot(karsDelta,karsDelta);
     float front=max(0.,dot(karsDelta,geometryViewDir));
     float miss=max(0.,d2-front*front);
     float width2=width*width;
     float halo=width2/(width2+miss);
     // Undo the inverse square only for integrated air light. The
     // shader already applied the distance cutoff and occlusion.
     float mist=halo*d2/(1.+d2*.036);
     reflectedLight.directDiffuse+=directLight.color*mist*vec3(.00078,.00069,.00045);
    }
   #endif
   RE_Direct(`)

  return `
   float karsY=cameraPosition.y+dot(viewMatrix[1].xyz,geometryPosition);
   vec2 karsRange=karsBands[ ${index} ];
   vec3 karsDelta=pointLight.position-geometryPosition;
   if((pointLight.distance==0.||dot(karsDelta,karsDelta)<pointLight.distance*pointLight.distance)
     && karsY>=karsRange.x && karsY<karsRange.y && any(notEqual(pointLight.color,vec3(0.)))){
    #ifdef GRIM_CLIMATE
    if(grimActive&&grimBowls[ ${index} ]>0.){
     // Soft downward cone in world space. Works at any fixture scale.
     float down=dot(karsDelta,viewMatrix[1].xyz);
     if(down>0.){
      float lateral2=max(0.,dot(karsDelta,karsDelta)-down*down);
      float gap=sqrt(lateral2)/max(down,.001);
      pointLight.color*=.035+.965*smoothstep(.115,.655,gap);
     }
    }
    #endif
    ${code}
   }`
 }
 chunks.lights_fragment_begin=direct.slice(0,first)+`
 #pragma unroll_loop_start
 for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
  {
   pointLight = pointLights[ i ];
   ${shade(body,'i')}
  }
 }
 #pragma unroll_loop_end
 #if NUM_POINT_LIGHTS > NUM_POINT_LIGHT_SHADOWS
 #if NUM_POINT_LIGHTS - NUM_POINT_LIGHT_SHADOWS > 3
 vec3 lampWorld=cameraPosition+geometryPosition*mat3(viewMatrix);
 ivec3 tileIndex=ivec3(clamp((lampWorld-karsBase)*.125,0.,31.));
 highp int litList=karsBins[tileIndex.x/4][tileIndex.x%4]&karsBins[8+tileIndex.y/4][tileIndex.y%4]&karsBins[16+tileIndex.z/4][tileIndex.z%4];
 while(litList!=0){
  // The lowest set bit is a power of two exactly representable in FP32.
  int karsIndex=(floatBitsToInt(float(litList&(-litList)))>>23)-127;
  litList&=litList-1;
  if(karsIndex>=NUM_POINT_LIGHTS)break;
 #else
 for(int karsIndex=NUM_POINT_LIGHT_SHADOWS;karsIndex<NUM_POINT_LIGHTS;++karsIndex){
 #endif
  pointLight=pointLights[karsIndex];
  if(pointLight.distance<0.)break; // End of the packed Build lights.
  ${shade(`
   #ifdef GRIM_CLIMATE
   if(grimActive && karsLampRows>0 && lampReach(karsLampIndex[karsIndex],-karsDelta*mat3(viewMatrix),.066)<.5)continue;
   #endif
   ${plain}`,'karsIndex')}
 }
 #endif
 `+direct.slice(lastLoop+'#pragma unroll_loop_end'.length)
}
const day=new T.Color(0xffedcf),night=new T.Color(0x93b5ff),gold=new T.Color(0xffdcaa),moon=new T.Color(0x9ab6f8)
const bounce=new T.Color(0xb89b89),blue=new T.Color(0x586288)
export function skyLight(sky,sun,t){
 const n=T.MathUtils.smoothstep(t,0,1)
 sky.color.copy(day).lerp(night,n);sky.groundColor.copy(bounce).lerp(blue,n)
 sun.color.copy(gold).lerp(moon,n)
 sky.intensity=1.52-1.16*n;sun.intensity=2.74-2.32*n
 return n
}
// Test actual ceiling geometry once at build time. Camera cutaways leave
// shelter intact, and apertures in the mesh admit daylight.
export function fireShelter(sources,cover,belowGround){
 if(!sources.length)return
 const ray=new T.Raycaster(),down=new T.Vector3(0,-1,0)
 const bounds=cover.map(mesh=>{
  mesh.updateWorldMatrix(true,false)
  return {mesh,box:new T.Box3().setFromObject(mesh)}
 })
 for(const s of sources){
  const {x,y,z}=s.position
  s.low=-1e7;s.high=1e7
  // Use actual solid slabs at the source, including authored cutouts.
  // Cutaway visibility never removes a physical light boundary.
  for(const {mesh,box} of bounds){
   const top=mesh.userData.y
   if(mesh.userData.slab==null||!Number.isFinite(top)||x<box.min.x||x>box.max.x||z<box.min.z||z>box.max.z)continue
   ray.set(new T.Vector3(x,box.max.y+1,z),down);ray.far=box.max.y-box.min.y+2
   if(!ray.intersectObject(mesh,false).length)continue
   if(top<=y+.001)s.low=Math.max(s.low,top-.002)
   else s.high=Math.min(s.high,top-.002)
  }
  if(!s.blaze)continue
  s.sheltered=belowGround(y)||bounds.some(({mesh,box})=>{
   if(box.max.y<=y||x<box.min.x||x>box.max.x||z<box.min.z||z>box.max.z)return false
   ray.set(new T.Vector3(x,box.max.y+1,z),down)
   ray.far=box.max.y+1-y
   return ray.intersectObject(mesh,false).length>0
  })
 }
}
export function fireLamp(lamp,s,n,gain){
 // A broad flame needs a wider filter and less offset at stone
 // contacts. Restore the ordinary bias when a slot changes hands.
 if(lamp.shadow){
  lamp.shadow.radius=s.firepit?40:5.5
  lamp.shadow.bias=s.firepit?-.0007:-.003
  lamp.shadow.normalBias=s.firepit?.025:.12
 }
 const bright=Math.min(s.distance,s.inner??s.bright)
 lamp.decay=-Math.max(.001,bright)
 if(s.mouth){lamp.position.x+=s.mouth.x;lamp.position.z+=s.mouth.z}
 lamp.position.y+=Math.min(2.8,s.height*.82)
 // Ease into the original curve by dusk, respecting power and slot fades.
 const base=.33+6.2*n*n
 const extra=s.sheltered?1.8*Math.max(0,1-n*n/.49)**1.5:0
 lamp.intensity=(base+extra)*s.strength*gain
}
