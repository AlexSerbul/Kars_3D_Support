import * as T from './three.module.js'

// Share a switch between all scene materials, including deferred prop loads.
// Gameplay visibility is applied later, and overlays never enter this pass.
const enabled={value:false},dusk={value:0}
const cloud=new T.Color(0xb5d1db),indigo=new T.Color(0x799ccc)
const soil=new T.Color(0x8d7973),ash=new T.Color(0x555c81)
const beam=new T.Color(0xffe4bd),luna=new T.Color(0xb5cffc)
export function atmosphere(style,sky,sun,n){
 enabled.value=style==='grim'
 if(!enabled.value)return
 dusk.value=n
 sky.color.copy(cloud).lerp(indigo,n)
 sky.groundColor.copy(soil).lerp(ash,n)
 sun.color.copy(beam).lerp(luna,n)
 sky.intensity=1.08-.70*n
 sun.intensity=1.68-1.24*n
}
export function environmentShader(shader){
 shader.uniforms.grimActive=enabled
 shader.uniforms.grimNight=dusk
 shader.fragmentShader=`
 uniform bool grimActive;
 uniform float grimNight;
 vec3 grimLight(vec3 src,vec3 eye){
  float l=dot(src,vec3(.2126,.7152,.0722));
  float light=smoothstep(.035,.32,l);
  float fire=smoothstep(.1,.6,src.r-src.b)*smoothstep(.08,.55,l);
  vec3 pigment=mix(vec3(l),src,.58+.24*fire);
  vec3 shadows=vec3(.58,.79,.94);
  vec3 lights=vec3(1.03,.95,.83);
  vec3 result=pigment*mix(shadows,lights,light);
  result*=mix(.62+.27*grimNight,1.08,light);
  result=result/(1.+.38*result);
  vec3 veil=mix(vec3(.075,.109,.13),vec3(.022,.035,.065),grimNight);
  float depth=length(eye);
  float amount=smoothstep(14.,132.,depth)*.52;
  return mix(result+vec3(.001,.0018,.003),veil,amount);
 }
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(grimActive)outgoingLight=grimLight(outgoingLight,vViewPosition);
 #include <opaque_fragment>`)
}
