import {weatherShader} from './weather.mjs'
import {lampShader} from './area-light.mjs'
import {undergroundAt,floorChanges} from './rooms.mjs'
const firstFloor={value:false},count={value:0},cuts={value:new Float32Array(64)}
// These bands describe physical cover even in GM cutaways and Build,
// independently of the player-only exploration atlas.
export function prepareClimate(map){
 const changes=floorChanges(map?.undergroundFloors)
 firstFloor.value=undergroundAt(map,-Infinity)
 count.value=Math.min(64,changes.length)
 cuts.value.set(changes.slice(0,64))
}
import {fireBowls,fireWidths} from './daylight.mjs'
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
// A figure and the floor under it share the same daylight boundary,
// including when the GM cuts away the roof or views a tunnel from above.
const climateLimits=`
 uniform bool grimActive;
 uniform bool grimFirst;
 uniform int grimCount;
 uniform vec4 grimCuts[16];
 bool grimBelow(float y){
  bool below=grimFirst;
  for(int k=0;k<grimCount;k++){
   if(y<grimCuts[k/4][k%4]-.0005)break;
   below=!below;
  }
  return below;
 }
`
function climate(shader){
 lampShader(shader)
 shader.uniforms.grimBowls={value:fireBowls}
 shader.uniforms.grimFirst=firstFloor
 shader.uniforms.grimCount=count
 shader.uniforms.grimCuts=cuts
 shader.uniforms.grimActive=enabled
 shader.uniforms.grimFocus=focus
 shader.fragmentShader=`
 #define GRIM_CLIMATE
 uniform float grimBowls[${fireBowls.length}];
 ${climateLimits}
 `+shader.fragmentShader.replace('#include <lights_fragment_begin>',`
 bool grimCellar=grimActive&&grimBelow(cameraPosition.y-dot(viewMatrix[1].xyz,vViewPosition));
 #include <lights_fragment_begin>
 #if defined(RE_IndirectDiffuse)
 if(grimCellar)irradiance=mix(vec3(.185,.165,.17),vec3(.385,.433,.48),.5+.5*dot(viewMatrix[1].xyz,geometryNormal));
 #endif
 `)
}
export function environmentShader(shader){
 climate(shader)
 shader.uniforms.grimNight=dusk
 shader.uniforms.grimWidths={value:fireWidths}
 shader.fragmentShader=`
 #define GRIM_SURFACES
 uniform float grimFocus;
 uniform float grimWidths[${fireWidths.length}];
 uniform float grimNight;
 vec3 grimLight(vec3 src,vec3 eye,float night){
  float l=dot(src,vec3(.2126,.7152,.0722));
  float light=smoothstep(.045,.275,l);
  float fire=smoothstep(.1,.6,src.r-src.b)*smoothstep(.08,.55,l);
  vec3 pigment=mix(vec3(l),src,.71+.18*fire);
  vec3 shadows=vec3(.75,.79,.86);
  vec3 lights=vec3(1.03,.95,.83);
  vec3 result=pigment*mix(shadows,lights,light);
  result*=mix(.69+.32*night,1.08,light);
  vec3 hot=max(vec3(0.),result-.215);
  result=min(result,vec3(.215))+hot/(1.+1.31*hot);
  vec3 veil=mix(vec3(.075,.109,.13),vec3(.022,.035,.065),night);
  float depth=max(0.,eye.z-.76*grimFocus);
  float amount=.56*smoothstep(6.,94.,depth);
  return mix(result+vec3(.001,.0018,.003),veil,amount);
 }
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(grimActive)outgoingLight=grimLight(outgoingLight,vViewPosition,grimCellar?.67:grimNight);
 #include <opaque_fragment>`)
}

// Use the authored terrain rectangle in feet. Scenery and figures share
// the ground fade per fragment. UI overlays remain independent.
const boundary={value:new T.Vector4()},mist={value:new T.Color()}
const dawn=new T.Color(0xa3bada),midnight=new T.Color(0x435a82)
// A static, world-anchored wisp pattern, shared by the terrain blend and
// the empty space beyond it. No time input, sampler or framebuffer copy.
const wisps=`
 float vapour(vec2 p){
  vec2 i=floor(p),s=fract(p);
  s=s*s*(3.-2.*s);
  vec4 a=i.x+vec4(0.,1.,0.,1.);
  vec4 b=i.y+vec4(0.,0.,1.,1.);
  a=fract(a*.1031);
  b=fract(b*.0973);
  vec4 k=(a+b)*(a+b+31.32);
  vec4 h=fract((a+k)*(b+k)*1.713);
  return mix(mix(h.x,h.y,s.x),mix(h.z,h.w,s.x),s.y)-.5;
 }
 vec3 paleMist(vec3 tint,vec3 ray){
  vec3 dir=normalize(ray);
  float down=-dir.y;
  float weight=smoothstep(.055,.24,down)*smoothstep(.2,3.,cameraPosition.y);
  // When the ground is edge-on its projected texture would shimmer.
  // Continue the bank into the distance using a seam-free sky direction.
  vec3 farBank=vec3(0.);
  if(down<.24){
   vec2 cloud=mat2(4.6,2.2,-2.1,3.7)*dir.xz+dir.y*vec2(1.3,13.);
   float wash=vapour(cloud);
   float threads=vapour(cloud*vec2(2.75,3.83)+wash*.61);
   float high=smoothstep(-.025,.38,dir.y+.082*wash);
   farBank=(vec3(.075,.064,.042)-vec3(.46,.414,.305)*high
           +vec3(.43,.302,.16)*(wash+.26*threads))*(1.-smoothstep(.055,.24,down));
  }
  if(weight==0.)return tint*(1.+farBank);
  vec2 p=cameraPosition.xz+ray.xz*(cameraPosition.y/max(.0001,-ray.y));
  vec2 q=mat2(.051,.023,-.025,.081)*p;
  float mass=vapour(q);
  float softness=vapour(mat2(2.1,-1.5,1.5,2.1)*q+mass*.72);
  // Broad blue hollows with paler crests. Both sides of the map
  // boundary use this same ray and the same two noise samples.
  vec3 bank=vec3(.49,.275,.102)*mass+vec3(.097,.085,.059)*softness;
  return tint*(1.+weight*bank+farBank);
 }
`
// Draw last among opaque surfaces, at clear depth. Visible terrain,
// props, pawns, roofs and walls reject these fragments before shading.
function beyondTerrain(){
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
 const mat=new T.ShaderMaterial({
  uniforms:{grimMist:mist},depthWrite:false,toneMapped:false,
  vertexShader:`
   varying vec3 sightline;
   void main(){
    sightline=vec3(position.xy/vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-1.)*mat3(viewMatrix);
    gl_Position=vec4(position.xy,1.,1.);
   }`,
  fragmentShader:`
   uniform vec3 grimMist;
   varying vec3 sightline;
   ${wisps}
   void main(){
    gl_FragColor=vec4(paleMist(grimMist,sightline),1.);
    #include <colorspace_fragment>
   }`
 })
 const mesh=new T.Mesh(geo,mat)
 mesh.frustumCulled=false
 mesh.renderOrder=9999
 mesh.raycast=()=>{}
 mesh.name='Terrain mist'
 return mesh
}
let clear=null,backdrop
export function horizon(t,limit,scene){
 if(enabled.value&&t&&limit>0&&Number.isFinite(t.west)&&Number.isFinite(t.south)&&t.w>0&&t.h>0){
  boundary.value.set(t.west,t.south,t.west+t.w,t.south+t.h)
  mist.value.copy(dawn).lerp(midnight,dusk.value)
  if(scene.background!==mist.value)clear=scene.background
  scene.background=mist.value
  if(scene.isScene){
   if(!backdrop){backdrop=beyondTerrain();scene.add(backdrop)}
   backdrop.visible=true
  }
 }else{
  if(backdrop)backdrop.visible=false
  boundary.value.set(0,0,0,0)
  if(scene.background===mist.value)scene.background=clear
 }
}
const mistBand=`
 float mistAmount(vec2 at){
  vec2 toEdge=min(at-grimTerrain.xy,grimTerrain.zw-at);
  float depth=min(toEdge.x,toEdge.y);
  if(depth<15.){
   vec2 q=at*mat2(.37,.19,-.19,.37);
   float band=12.5+1.5*sin(q.x+.85*sin(q.y))+.94*sin(2.7*q.y+.58*q.x);
   band=min(band,.45*min(grimTerrain.z-grimTerrain.x,grimTerrain.w-grimTerrain.y));
   return 1.-smoothstep(.015*band,band,depth);
  }
  return 0.;
 }
`
// Particle billboards blend over already fogged surfaces. Compute transmission
// at each vertex so fragments never need another world-space noise lookup.
export const particleWeather={grimActive:enabled,grimTerrain:boundary,grimFirst:firstFloor,grimCount:count,grimCuts:cuts}
export const particleMist=`
 ${climateLimits}
 uniform vec4 grimTerrain;
 ${mistBand}
 varying float transmissionAtEdge;
 float clearAir(vec3 world){
  if(!grimActive||grimTerrain.z<=grimTerrain.x||grimBelow(world.y))return 1.;
  return 1.-mistAmount(world.xz*vec2(1.,-1.));
 }
`
export function terrainMist(shader){
 // The distant veil reads the same wall-aware exposure as the local
 // banks. Compose them in this order to avoid a second texture lookup.
 weatherShader(shader)
 shader.uniforms.grimTerrain=boundary
 shader.uniforms.grimMist=mist
 shader.fragmentShader=`
 ${wisps}
 uniform vec4 grimTerrain;
 uniform vec3 grimMist;
 ${mistBand}
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(grimActive && !grimCellar && grimTerrain.z>grimTerrain.x){
  vec2 at=(cameraPosition-vViewPosition*mat3(viewMatrix)).xz*vec2(1.,-1.);
  float density=mistAmount(at);
  // At a grazing angle a whole 15 ft strip can project to less
  // than a pixel, or be hidden by the last ridge. Soften distant
  // silhouettes beyond the focus while retaining tactical contrast.
  float farDepth=vViewPosition.z-grimFocus;
  if(farDepth>42.&&weatherExposure>0.){
   float skySlope=dot(viewMatrix[1].xyz,vViewPosition)/length(vViewPosition);
   float distant=smoothstep(42.,144.,farDepth)*(1.-smoothstep(.035,.26,skySlope));
   density=max(density,.88*distant*weatherExposure*weatherState.x);
  }
  if(density>0.){
   vec3 haze=paleMist(grimMist,-vViewPosition*mat3(viewMatrix));
   outgoingLight=mix(outgoingLight,haze,density);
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
 // Positive decay uses Three's distance falloff.
 lamp.userData.beacon=source.beacon===true
 const well=source.mouth!=null
 const small=well?0:1-T.MathUtils.smoothstep(scale,.43,.83)
 const reach=(well?11:6)+7*scale
 if(small>0)lamp.position.y=Math.min(lamp.position.y+.44*small,(source.high??1e7)-.003)
 lamp.distance=Math.min(source.distance,reach)
 lamp.decay=well?1.65:2-.40*small
 lamp.userData.fireWidth=well?5.5:1.9*scale+small*.58
 const strength=well?86:27+22*scale+10*small
 const exposure=source.sheltered?1:.55+.45*night
 lamp.intensity=strength*scale*source.strength*gain*exposure
 lamp.color.g*=.78
 lamp.color.b*=.78
}

// A wick cluster is mounted just above the wax. Represent the diffuse
// flame envelope slightly higher without moving the particle or document.
export function shapeWick(lamp,source){
 const lift=1.17
 lamp.position.y=Math.min(lamp.position.y+lift,(source.high??1e7)-.003)
 lamp.intensity*=7.05
 lamp.color.g*=.91
 lamp.decay=1.43
}

// Miniatures share their texture resources, but not a shader with scenery.
// Use a soft skylight response on top planes and a weak grazing reflection
// to separate dark metal and cloth in the shadow of a wall.
const figures=new WeakMap()
function miniatureCoat(shader){
 climate(shader)
 shader.uniforms.grimNight=dusk
 shader.fragmentShader='uniform float grimFocus; uniform float grimNight;\n'+shader.fragmentShader
 shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(grimActive){
  float sky=clamp(.5+.5*dot(viewMatrix[1].xyz,normal),0.,1.);
  float grazing=1.-abs(clamp(dot(normal,normalize(vViewPosition)),-1.,1.));
  float energy=dot(outgoingLight,vec3(.2126,.7152,.0722));
  float shadow=1.-smoothstep(.018,.22,energy);
  // Keep full daylight and illuminated faces unchanged. A narrow grazing
  // reflection separates a dark silhouette without brightening flat cloth.
  float deep=(grimCellar?1.:grimNight)*(1.-smoothstep(.004,.058,energy));
  float edge=grazing*grazing;
  float cap=sky*sky;
  vec3 lift=.115*diffuseColor.rgb*(.13+.87*cap)+vec3(.022*edge+.0012)*cap;
  float sheen=1.-.39*roughnessFactor*(1.-metalnessFactor);
  lift+=deep*edge*grazing*(.067*min(sky,.72)+.008)*sheen;
  outgoingLight+=vec3(.69,.825,1.)*lift*shadow;
 }
 #include <opaque_fragment>`)
 // Apply haze after the rim light so the silhouette recedes with scenery.
 terrainMist(shader)
}
export function figureFinish(material,owned=false){
 if(!material?.isMeshStandardMaterial)return material
 if(!owned&&figures.has(material))return figures.get(material)
 const m=owned?material:material.clone()
 m.onBeforeCompile=miniatureCoat
 m.customProgramCacheKey=()=>'kars-figure-grim-3'
 if(!owned)figures.set(material,m)
 return m
}

// Keep the two draws adjacent in Three's original transparency sort order.
// Switching a shared DoubleSide material twice per part otherwise invalidates
// its program parameters on every draw, even for identical rigid models.
const coats=new WeakMap(),borrowed=[]
export function prepareVeils(pawns){
 for(const pawn of pawns.values()){
  if(!pawn.visible)continue
  const model=pawn.children.find(c=>c.userData.figure)
  model?.traverseVisible(borrow)
 }
}
function borrow(mesh){
 const src=mesh.material
 if(!mesh.isMesh||mesh.isSkinnedMesh||mesh.userData.ownedMaterial||mesh.userData.normal||
    !src?.isMeshStandardMaterial||src.side!==T.DoubleSide||!src.transparent||!src.visible||
    src.forceSinglePass||src.transmission||src.onBeforeCompile!==miniatureCoat)return
 let pair=coats.get(src)
 if(!pair||pair.version!==src.version){
  pair?.dispose()
  const back=figureFinish(src.clone(),true),front=figureFinish(src.clone(),true)
  back.side=T.BackSide;front.side=T.FrontSide
  front.shadowSide=src.shadowSide??T.DoubleSide
  front.onBeforeRender=(renderer,scene,cam,geometry,object,group)=>{
   renderer.renderBufferDirect(cam,scene,geometry,back,object,group)
  }
  function dispose(){
   src.removeEventListener('dispose',dispose)
   back.dispose();front.dispose();coats.delete(src)
  }
  src.addEventListener('dispose',dispose)
  pair={front,dispose,version:src.version}
  coats.set(src,pair)
 }
 borrowed.push(mesh,src)
 mesh.material=pair.front
}
export function restoreVeils(){
 for(let i=0;i<borrowed.length;i+=2)borrowed[i].material=borrowed[i+1]
 borrowed.length=0
}
