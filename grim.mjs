import * as T from './three.module.js'

// Share a switch between all scene materials, including deferred prop loads.
// Gameplay visibility is applied later, and overlays never enter this pass.
const enabled={value:false},dusk={value:0},focus={value:0}
const cloud=new T.Color(0xb5d1db),indigo=new T.Color(0x799ccc)
const soil=new T.Color(0x8d7973),ash=new T.Color(0x555c81)
const beam=new T.Color(0xffe4bd),luna=new T.Color(0xb5cffc)
export function atmosphere(style,sky,sun,n,distance){
 enabled.value=style==='grim'
 if(!enabled.value)return false
 focus.value=distance
 dusk.value=n
 sky.color.copy(cloud).lerp(indigo,n)
 sky.groundColor.copy(soil).lerp(ash,n)
 sun.color.copy(beam).lerp(luna,n)
 sky.intensity=1.24-.78*n
 sun.intensity=1.87-1.41*n
 return true
}
export function environmentShader(shader){
 shader.uniforms.grimActive=enabled
 shader.uniforms.grimNight=dusk
 shader.uniforms.grimFocus=focus
 shader.fragmentShader=`
 #define GRIM_SURFACES
 uniform float grimFocus;
 uniform bool grimActive;
 uniform float grimNight;
 vec3 grimLight(vec3 src,vec3 eye){
  float l=dot(src,vec3(.2126,.7152,.0722));
  float light=smoothstep(.045,.275,l);
  float fire=smoothstep(.1,.6,src.r-src.b)*smoothstep(.08,.55,l);
  vec3 pigment=mix(vec3(l),src,.71+.18*fire);
  vec3 shadows=vec3(.63,.78,.94);
  vec3 lights=vec3(1.03,.95,.83);
  vec3 result=pigment*mix(shadows,lights,light);
  result*=mix(.62+.27*grimNight,1.08,light);
  result=result/(1.+.38*result);
  vec3 veil=mix(vec3(.075,.109,.13),vec3(.022,.035,.065),grimNight);
  float depth=max(0.,eye.z-.76*grimFocus);
  float amount=.56*smoothstep(6.,94.,depth);
  return mix(result+vec3(.001,.0018,.003),veil,amount);
 }
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(grimActive)outgoingLight=grimLight(outgoingLight,vViewPosition);
 #include <opaque_fragment>`)
}

// Use the authored terrain rectangle in feet. Only its two mesh paths
// (flat and sampled) and grass generated from it get this shader.
const boundary={value:new T.Vector4()},mist={value:new T.Color()}
const dawn=new T.Color(0xb3bcbc),midnight=new T.Color(0x475569)
let clear=null
export function horizon(t,limit,scene){
 if(enabled.value&&t&&limit>0&&Number.isFinite(t.west)&&Number.isFinite(t.south)&&t.w>0&&t.h>0){
  boundary.value.set(t.west,t.south,t.west+t.w,t.south+t.h)
  mist.value.copy(dawn).lerp(midnight,dusk.value)
  if(scene.background!==mist.value)clear=scene.background
  scene.background=mist.value
 }else{
  boundary.value.set(0,0,0,0)
  if(scene.background===mist.value)scene.background=clear
 }
}
export function terrainMist(shader){
 shader.uniforms.grimTerrain=boundary
 shader.uniforms.grimMist=mist
 shader.fragmentShader=`
 uniform vec4 grimTerrain;
 uniform vec3 grimMist;
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(grimActive && grimTerrain.z>grimTerrain.x){
  vec2 at=(cameraPosition-vViewPosition*mat3(viewMatrix)).xz*vec2(1.,-1.);
  vec2 toEdge=min(at-grimTerrain.xy,grimTerrain.zw-at);
  float depth=min(toEdge.x,toEdge.y);
  if(depth<15.){
   vec2 q=at*mat2(.37,.19,-.19,.37);
   float band=12.5+1.5*sin(q.x+.85*sin(q.y))+.94*sin(2.7*q.y+.58*q.x);
   band=min(band,.45*min(grimTerrain.z-grimTerrain.x,grimTerrain.w-grimTerrain.y));
   float density=1.-smoothstep(.015*band,band,depth);
   outgoingLight=mix(outgoingLight,grimMist,density);
  }
 }
 #include <opaque_fragment>`)
}

// Keep gameplay light radii, native ambient documents, authored colour,
// eligibility and the shadow slots unchanged. The render lamp is reset
// from its source in lightFrame every frame before these adjustments.
export function shapeFire(lamp,source,night,gain){
 const scale=Math.min(2.5,Math.max(.15,source.height||1))
 // A small flame on a table should illuminate the table, not both walls.
 // Positive decay selects Three's inverse square response.
 const well=source.mouth!=null
 const reach=(well?11:6)+7*scale
 lamp.distance=Math.min(source.distance,reach)
 lamp.decay=2
 const strength=well?57:10+8*scale
 const exposure=source.sheltered?1:.55+.45*night
 lamp.intensity=strength*scale*source.strength*gain*exposure
 lamp.color.g*=.87
 lamp.color.b*=.78
}
