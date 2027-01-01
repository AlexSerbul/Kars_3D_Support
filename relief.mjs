import {groundWeather} from './weather.mjs'
import {pasture} from './growth.mjs'
import {soils} from './paint.mjs'
import {bounded,download} from './transfer.mjs'
import {roadShader} from './roads.mjs'
import * as T from './three.module.js'

// Independent, bounded sets. Array layers repeat and mip independently,
// including opposite faces of one instanced wall. No world-provided URLs.
export const rgb=n=>Number.isInteger(n)&&n>=0&&n<=0xffffff?n:null
const catalog={
 join:['door','frame','dressed'],
 roof:['pantile','slate','cedar','thatch','copper'],
 wall:['house','stone','log','dressed'],
 deck:['plank','flagstone','tile'],
 land:soils
}
const sets=new Map(),side=512,bytes=side*side*4
export function deckIndex(o){
 return o.surface==null&&o.tint==null?0:catalog.deck.indexOf(o.surface)
}
export function landIndex(t){
 return t.surface==null?0:catalog.land.indexOf(t.surface)
}
// Read these pixels on the CPU. GPU-backed canvases can stall on every
// readback behind the entire pending WebGL shader compilation queue.
// No await between drawing and copying, so one scratch surface suffices.
let scratch
async function pixels(name,winter=false){
 const path=(winter?'modules/kars-strahd-environments/surfaces/krezk/':'modules/kars-scene-editor/Core/surfaces/')+name+'.png'
 const blob=await bounded((signal,touch)=>download(path,signal,touch,4194304))
 const image=await createImageBitmap(blob,{colorSpaceConversion:'none',imageOrientation:'flipY'})
 try{
  if(image.width!==side||image.height!==side)throw Error('Unexpected surface size')
  const ctx=scratch??=new OffscreenCanvas(side,side).getContext('2d',{willReadFrequently:true})
  ctx.clearRect(0,0,side,side)
  ctx.drawImage(image,0,0)
  return ctx.getImageData(0,0,side,side).data
 }finally{image.close()}
}
function array(data,color){
 const tex=new T.DataArrayTexture(data,side,side,data.length/bytes)
 if(color)tex.colorSpace=T.SRGBColorSpace
 tex.wrapS=tex.wrapT=T.RepeatWrapping
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
 tex.generateMipmaps=true;tex.needsUpdate=true
 return tex
}
let dressed
function pair(name,winter=false){
 if(winter)return Promise.all([pixels(name,true),pixels(name+'-n',true)]).catch(()=>pair(name))
 if(name==='dressed'&&dressed)return dressed
 const request=Promise.all([pixels(name),pixels(name+'-n')])
 if(name==='dressed'){dressed=request;request.catch(()=>{dressed=null})}
 return request
}
async function load(set,names,winter){
 const result=await Promise.allSettled(names.map(name=>{
  if(name!=='frost')return pair(name,winter)
  return Promise.all([pixels('frost',true),pixels('frost-n',true)]).then(data=>{
   set.snow.value=true
   set.tintBase.value=.06109
   return data
  }).catch(()=>pair('slate'))
 }))
 result.forEach((r,i)=>{if(r.status==='rejected')console.warn('Kars surface unavailable',names[i],r.reason)})
 if(result.some(r=>r.status==='rejected'))set.retryAt=performance.now()+5000
 if(!result.some(r=>r.status==='fulfilled'))return
 const base=new Uint8Array(names.length*bytes),detail=new Uint8Array(names.length*bytes)
 result.forEach((r,i)=>{
  if(r.status!=='fulfilled')return
  base.set(r.value[0],i*bytes);detail.set(r.value[1],i*bytes)
  if(!winter&&names[i]==='grass'){
   const growth=pasture()
   for(let j=0;j<growth.length;j++)detail[i*bytes+j*4+3]=growth[j]
  }
  set.ready.value[i]=1
 })
 set.base.value=array(base,true);set.detail.value=array(detail,false)
}
export function readySurfaces(count){
 for(const set of sets.values())if(set.users){
   if(count){count.total++;if(set.pending)count.pending++}
   else if(set.pending)return false
  }
 return true
}
// Map shingle rows along the eaves and up each roof plane. Panel cuts use
// the same projection, independent of the triangulation of a roof patch.
function detailUV(kind){
 if(kind==='roof'||kind==='gable')return `
  vec3 outward=normal.y<0.?-normal:normal;
  vec3 across=length(outward.xz)>.0001?normalize(vec3(outward.z,0.,-outward.x)):vec3(1.,0.,0.);
  detailUV=vec2(dot(position,across),dot(position,cross(outward,across)))/${kind==='roof'?'8.':'10.'};
  reliefSurface=${kind==='roof'?'1.':'1.-step(.9,abs(normal.y))'};
 `
 if(kind==='stack')return 'detailUV=uv/10.;reliefSurface=1.;'
 if(kind==='fascia')return 'detailUV=uv/5.;reliefSurface=1.;'
 if(['stepStone','stepWood','beam'].includes(kind))return `
  vec3 local=position*vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
  vec2 faceUV=abs(normal.y)>.5?${kind==='beam'?'local.xz':'local.zx'}:abs(normal.x)>.5?local.zy:local.xy;
  detailUV=(faceUV+instanceMatrix[3].xz*.43+instanceMatrix[3].y*.17)/5.;
  reliefSurface=1.;
 `
 if(kind==='timber')return `
  vec3 woodPoint=position;
  #ifdef USE_INSTANCING
   vec3 extent=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
   woodPoint*=extent;
   if(karsPaint.y< -1.5){
    float pitch=instanceMatrix[0].y/extent.x;
    woodPoint.x+=karsPaint.x+pitch*woodPoint.y;
    woodPoint.y*=sqrt(max(0.,1.-pitch*pitch));
   }else if(karsPaint.y<0.&&extent.y>extent.x)woodPoint.xy=woodPoint.yx;
  #endif
  if(karsPaint.y>=0.){
   woodPoint.x+=karsPaint.x;
   if(karsPaint.y>.5)woodPoint.xy=woodPoint.yx;
  }
  detailUV=woodPoint.xy/5.;
  reliefSurface=step(.85,abs(normal.z));
 `
 if(kind==='door')return `
  // Interpolate signed distances separately. A vertex minimum prints the triangulation onto the door.
  doorEdge=vec2(.5-position.x,.5+position.x)*length(modelMatrix[0].xyz);
  detailUV=vec2(position.x*length(modelMatrix[0].xyz),(position.y+.5)*length(modelMatrix[1].xyz))/5.;
  reliefSurface=step(.9,abs(normal.z));
 `
 return `
  detailUV=(abs(normal.z)>.9?uv:vec2(dot(position.xy,vec2(normal.y,-normal.x)),position.z))/5.;
  reliefSurface=karsJoin;
  // Keep metal pins, recessed mullions, stone and door joinery independent.
  frameTint=karsJoin==1.&&abs(position.z)>.48?(position.z>0.?frameTints.x:frameTints.y):-2.;
 `
}
const tangentFrame=`
 vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);
 vec2 stx=dFdx(detailUV),sty=dFdy(detailUV);
 vec3 a=cross(py,normal),b=cross(normal,px);
 vec3 t=a*stx.x+b*sty.x,bt=a*stx.y+b*sty.y;
 vec3 tangent=t*inversesqrt(max(dot(t,t),1.e-20));
 vec3 bitangent=bt*inversesqrt(max(dot(bt,bt),1.e-20));
`

export function leaded(shader){
 shader.vertexShader='varying vec3 panePosition;\n'+shader.vertexShader.replace('#include <project_vertex>',`
  #include <project_vertex>
  vec4 pane=vec4(transformed,1.);
  #ifdef USE_INSTANCING
   pane=instanceMatrix*pane;
  #endif
  panePosition=(modelMatrix*pane).xyz;
 `)
 shader.fragmentShader='varying vec3 panePosition;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
  #include <normal_fragment_maps>
  vec3 n=normal*mat3(viewMatrix);
  vec2 axis=vec2(n.z,-n.x);
  float u=dot(panePosition.xz,axis)/.72;
  vec2 grid=vec2(u+panePosition.y/1.09,u-panePosition.y/1.09);
  vec2 fw=max(fwidth(grid),vec2(.001));
  vec2 seam=fract(grid+.5)-.5;
  vec2 bars=1.-smoothstep(.052-fw*.5,.052+fw*.5,abs(seam));
  vec2 rim=1.-smoothstep(.018-fw*.42,.018+fw*.42,abs(seam-.033));
  float lead=max(bars.x,bars.y)*(1.-smoothstep(.16,.68,max(fw.x,fw.y)))*step(.7,length(axis));
  vec3 metal=mix(vec3(.022,.021,.019),vec3(.33,.29,.22),max(rim.x,rim.y));
  diffuseColor=mix(diffuseColor,vec4(metal,.96),lead);
  roughnessFactor=mix(.24,.68,lead);
 `)
}
function textures(family,winter=false,frost=false,legacy=false){
 const key=frost?'krezk:frost':(winter?'krezk:':'')+(legacy?'classicLand':family)
 let set=sets.get(key)
 if(!set||set.retryAt<performance.now()){
  set={snow:{value:false},tintBase:{value:frost?.11:.16},base:{value:null},detail:{value:null},ready:{value:new Float32Array(5)},pending:true,users:0}
  sets.set(key,set)
  set.promise=load(set,frost?['frost']:legacy?soils.slice(0,3):catalog[family],winter).catch(()=>set.ready.value.fill(0)).finally(()=>{
   set.pending=false
   if(set.users)set.changed?.()
   set.changed=null
  })
 }
 return set
}
// Use the same bounded texture families as Play. No materials, camera,
// WebGL renderer or visible-scene population counters are created here.
export function prepareSurfaces(map){
 const jobs=new Set(),pack=globalThis.game?.modules?.has('kars-strahd-environments')
 const add=(...args)=>jobs.add(textures(...args).promise)
 const t=map.terrain
 if(t&&landIndex(t)>=0)add('land',pack&&t.biome==='krezk',false,landIndex(t)<3&&!t.layers?.some(l=>l?.tool==='Paint'))
 if(map.doors.length)add('join')
 for(const o of map.objects){
  if(o.kind==='Wall'||o.kind==='Gable')add('wall')
  if(o.kind==='Wall'||o.kind==='Stairs'||o.roof)add('join')
  if((o.kind==='Floor'||o.kind==='Foundation')&&deckIndex(o)>=0)add('deck')
  if(o.roof)add('roof',false,pack&&o.roof.surface==='frost')
 }
 return Promise.allSettled(jobs)
}
export function relief(mat,kind,index,changed){
 const family=kind==='plinth'?'deck':kind==='flat'?'land':kind==='gable'||kind==='stack'?'wall':['door','timber','fascia','stepStone','stepWood','beam'].includes(kind)?'join':kind
 const mapped=['stack','door','join','roof','gable','timber','fascia','stepStone','stepWood','beam'].includes(kind)
 const legacy=family==='land'&&!mat.paintMap&&index<3
 const winter=family==='land'&&mat.userData.biome==='krezk'&&globalThis.game?.modules?.has('kars-strahd-environments')
 const frost=kind==='roof'&&mat.userData.frost&&globalThis.game?.modules?.has('kars-strahd-environments')
 if(frost)index=0
 const set=textures(family,winter,frost,legacy)
 if(set.pending)set.changed=changed
 set.users++
 mat.addEventListener('dispose',function drop(){
  mat.removeEventListener('dispose',drop);set.users--
 })
 const wall=kind==='wall',terrain=kind==='land',paired=wall||kind==='timber'
 if(kind==='timber'||kind==='fascia')index=1
 const luminance={wall:[.49,.235,.14,.32],roof:[.16,.11,.155,.28,.185],deck:[.195,.24,.2],land:[.180,.162,.20,.120,.106],join:[.14,.09,.32]}
 return shader=>{
  Object.assign(shader.uniforms,{selectedColor:{value:rgb(mat.userData.paint)??-1},roofSnow:set.snow,roofTintBase:set.tintBase,reliefBase:set.base,reliefData:set.detail,reliefReady:set.ready,reliefLayer:{value:index}})
  if(kind==='deck'){
   // Replace the old .035 ft board boxes at their visible top plane.
   // Leave the navigation slab and its ray intersections unchanged.
   liftDeck(shader,mat.userData.deckTop)
  }
  if(kind==='join')shader.uniforms.frameTints={value:mat.userData.frameTints??[-2,-2]}
  const vary=(kind==='join'?'flat varying highp float frameTint;':'')+(paired?'flat varying vec2 finishColor;':'')+(kind==='door'?'varying vec2 doorEdge;varying vec2 detailUV;flat varying float reliefSurface;':mapped?'varying vec2 detailUV;flat varying float reliefSurface;':wall?'flat varying float reliefSide;flat varying vec2 ends;':'flat varying float reliefSurface;')
  shader.vertexShader=vary+(paired?'attribute vec4 karsPaint;\n':'')+(wall?'attribute vec4 karsBond;\n':kind==='join'?'uniform highp vec2 frameTints; attribute float karsJoin;\n':terrain?'\nattribute float karsSoil;\n':'\n')+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   ${paired?'finishColor=normal.z>0.?karsPaint.xz:karsPaint.yw;':''}
   ${mapped?detailUV(kind):wall?'ends=normal.z>0.?karsBond.xy:karsBond.zw;reliefSide=abs(normal.z)>.99&&max(karsFinish.x,karsFinish.y)<3.5?sign(normal.z):0.;':terrain?'reliefSurface=karsSoil;':'reliefSurface=step(.99,normal.y);'}
  `)
  // Build retains material programs while changing the terrain palette.
  // Use a uniform so a warm grass program cannot tint Krezk or vice versa.
  if(family==='land')shader.uniforms.growthEnabled={value:!winter&&(index===0||!!mat.paintMap)}
  if(family==='land')Object.assign(shader.uniforms,groundWeather)
  if(mat.paintMap)Object.assign(shader.uniforms,mat.paintMap)
  if(mat.roadMap)Object.assign(shader.uniforms,mat.roadMap)
  const sample=`
   ${family==='land'?'vec3 locGrass=cameraPosition-vViewPosition*mat3(viewMatrix);float growth=growthEnabled?texture(reliefData,vec3(vec2(locGrass.x,-locGrass.z)/512.,0.)).a:0.;':''}
   vec3 grainData=vec3(.5,.5,1.);
   ${mapped?`int layer=${kind==='join'?'int(max(reliefSurface,0.))':'reliefLayer'};vec2 surfaceUV=detailUV;bool coat=reliefSurface${kind==='join'?'>=-.01':'>.5'};` :wall?`int layer=int(clamp(faceStyle.x,0.,2.));
    vec2 surfaceUV=wallUV/(layer==2?8.:10.);
    bool coat=reliefSide!=0.&&faceStyle.x>=0.&&faceStyle.x<=2.;
    // The outgoing direction reverses at the joint. Combining its sign
    // with the exposed face makes each long return meet a short return.
    vec2 span=vec2(wallUV.x-ends.x,ends.y-wallUV.x);
    float chirality=reliefSide*(span.x<span.y?1.:-1.);
    float distanceToEnd=min(span.x,span.y);
    float row=floor(wallUV.y/1.25);
    float stoneLength=mod(row,2.)==(chirality>0.?0.:1.)?2.12:1.03;
    float seam=min(stoneLength-distanceToEnd,.625-abs(mod(wallUV.y,1.25)-.625));
    if(layer==1&&distanceToEnd<stoneLength&&reliefReady[3]>.5){
     layer=3;
     surfaceUV=vec2(distanceToEnd*chirality,wallUV.y)/5.;
    }`:
   `int layer=reliefLayer;
    vec3 loc=cameraPosition-vViewPosition*mat3(viewMatrix);
    vec2 surfaceUV=vec2(loc.x,-loc.z)/${family==='land'?'(layer==2?10.:12.)':'(layer==2?8.:10.)'};
    ${kind==='plinth'?`
    vec3 face=normalize(vNormal)*mat3(viewMatrix);
    if(abs(face.y)<.7){
     layer=1;
     surfaceUV=vec2(dot(loc.xz,vec2(face.z,-face.x)),loc.y)/8.;
    }`:''}
    bool coat=${kind==='plinth'?'true':'reliefSurface>.5'};`}
   ${kind==='join'?'vec3 joinTint=diffuseColor.rgb;if(coat)diffuseColor.rgb*=layer==2?vec3(.36,.27,.17):vec3(.16,.061,.022);':''}
   coat=coat&&reliefReady[layer]>.5;
   if(coat){
    ${family==='land'?`
    // Both the color and the microrelief follow one continuous world
    // field, including across sampled triangle and floor boundaries.
    vec2 secondary=vec2(0.);
    if(layer!=2){
     // Symmetric displacement gradient, no twisting. The two axes are
     // perpendicular and the local stretch is bounded to 0.57 .. 1.43.
     vec2 warp=sin(mat2(1.44,-.58,.58,1.44)*surfaceUV+vec2(.7,3.2));
     secondary=mat2(.437,.328,-.328,.437)*surfaceUV+.13*warp.yx;
     surfaceUV+=mat2(.249,.100,-.100,.249)*warp;
    }`:''}
    ${wall?`
    // Derivatives of a texture switch would smear mortar along a return.
    float period=layer==3?5.:layer==2?8.:10.;
    vec2 dx=dFdx(wallUV)/period,dy=dFdy(wallUV)/period;
    vec3 paint=textureGrad(reliefBase,vec3(surfaceUV,float(layer)),dx,dy).rgb;
    grainData=textureGrad(reliefData,vec3(surfaceUV,float(layer)),dx,dy).rgb;
    float roughEdge=(paint.g-.31)*.08;`:`
    vec3 paint=texture(reliefBase,vec3(surfaceUV,float(layer))).rgb;
    grainData=texture(reliefData,vec3(surfaceUV,float(layer))).rgb;`}
    ${family==='land'?`
    if(layer!=2){
     paint=mix(paint,texture(reliefBase,vec3(secondary,float(layer))).rgb,.36);
    }`:''}
    ${family==='land'?'if(growthEnabled&&layer==0)paint=grassColor(paint,growth,selectedColor);':''}
    float code=${wall?'layer==3?finishColor.y:finishColor.x':kind==='timber'?'finishColor.y':kind==='join'?'frameTint>=-1.?frameTint:selectedColor':'selectedColor'};
    if(code>=0.){
     vec3 bytes=floor(mod(vec3(code)/vec3(65536.,256.,1.),256.))/255.;
     vec3 dye=mix(bytes/12.92,pow((bytes+.055)/1.055,vec3(2.4)),step(.04045,bytes));
     const float bases[5]=float[5](${luminance[family].concat(1,1).slice(0,5).map(x=>x.toFixed(3)).join(',')});
     float value=dot(paint,vec3(.2126,.7152,.0722))/${kind==='roof'?'(layer==0?roofTintBase:bases[layer])':'bases[layer]'};
     paint=dye*min(1.,value)+(1.-dye)*clamp((value-1.)*.25,0.,.5);
    }
    ${kind==='roof'?frostCoat:''}
    ${kind==='plinth'?'if(abs(face.y)<.7)paint*=.72;':''}
    ${kind==='beam'?'paint*=vec3(.53,.44,.37);':kind==='stepWood'?'paint*=vec3(1.34,1.28,1.18);':kind==='stepStone'?'paint*=vec3(1.21,1.17,1.11);':''}
    ${kind==='stack'?'paint*=vColor.rgb;':''}
    ${kind==='join'?'if(frameTint< -1.)paint*=joinTint;':''}
    ${kind==='fascia'?`
    float along=detailUV.x*5.,depth=detailUV.y*5.;
    if(depth<.5){
     paint*=.57+.43*smoothstep(.032,.075,depth);
     paint*=1.-.53*smoothstep(.262,.278,depth)+.33*smoothstep(.29,.318,depth);
    }else{
     float gap=abs(fract(along*.75+.5)-.5);
     float w=min(.3,fwidth(along));
     paint*=.6+.4*smoothstep(.01-w*.3,.025+w*.3,gap);
    }`:''}
    ${kind==='door'?'paint*=.17+.83*smoothstep(.022,.068,min(doorEdge.x,doorEdge.y));':''}
    ${wall?`
    if(layer==0&&code<0.)paint*=diffuseColor.rgb/vec3(.25016,.20864,.16203);
    if(layer==3){
     float grain=wallNoise(vec2(row,1.));
     float gap=seam+roughEdge;
     float aa=clamp(max(fw.x,fw.y)*.5,.004,.12);
     paint*=vec3(.97,1.,1.07)*(.87+.26*grain)*(.78+.22*smoothstep(.02,.092,gap));
     paint=mix(vec3(.102,.079,.052),paint,smoothstep(.038-aa,.038+aa,gap));
    }`:''}
    diffuseColor.rgb=${mat.userData.previewTint?'mix(paint,vec3(.168,.854,.604),.55)':'paint'};
   }
   ${mat.paintMap?brushShader:''}
   ${family==='land'?'float trackWet=0.;':''}
   ${mat.roadMap?roadShader:''}
   ${family==='land'?wetSoil:''}
  `
  if(family==='land')shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',wetReflection+'#include <opaque_fragment>')
  const place=wall?'if(faceStyle.x>=0.&&karsHover':'#include <roughnessmap_fragment>'
  shader.fragmentShader=`
   ${mat.paintMap?'uniform highp sampler2D soilMask,shaleMask; uniform vec4 soilBounds;':''}
   ${mat.roadMap?'uniform highp sampler2D roadMask,hoofMask; uniform float hoofCell; uniform vec4 roadBounds;':''}
   uniform highp sampler2DArray reliefBase,reliefData;
   uniform float reliefReady[5];
   ${family==='land'?noiseFunctions+grassFunctions:''}
   ${kind==='roof'?frostFunctions:''}
   uniform float roofTintBase;
   uniform int reliefLayer;
   uniform highp float selectedColor;
   ${vary}
  `+shader.fragmentShader.replace(place,sample+place)
   .replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    if(coat)roughnessFactor=clamp(grainData.b,.12,1.);
   `)
   .replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    if(coat){
     vec2 slope=(grainData.rg*255.-128.)/127.;
     float nz=sqrt(max(.001,1.-dot(slope,slope)));
     ${mapped?tangentFrame:wall?`vec3 bitangent=mat3(viewMatrix)[1];
      vec3 tangent=normalize(cross(bitangent,normal))*reliefSide;`:
     `vec3 tangent=normalize(cross(normal,abs(dot(normal,mat3(viewMatrix)[2]))>.95?mat3(viewMatrix)[1]:mat3(viewMatrix)[2]));
      vec3 bitangent=cross(normal,tangent);`}
     normal=normalize(normal*nz+tangent*slope.x+bitangent*slope.y);
    }
   `)
 }
}
const grassFunctions=`
 uniform bool growthEnabled;
 uniform float mudAmount,mudAir;
 uniform int mudLayer;

 vec3 grassColor(vec3 pigment,float growth,float tint){
  float lush=smoothstep(.15,.84,growth);
  if(tint>=0.)return pigment*mix(1.21,.79,lush);
  return pigment*mix(vec3(1.44,1.12,.87),vec3(.56,.86,.97),lush);
 }
`
const brushShader=`
 vec2 groundP=vec2(loc.x,-loc.z);
 vec2 maskUV=(groundP-soilBounds.xy)*soilBounds.zw;
 vec4 weights=texture(soilMask,maskUV);
 float shaleWeight=texture(shaleMask,maskUV).r;
 vec2 tile=groundP/12.;
 vec2 bend=sin(mat2(1.44,-.58,.58,1.44)*tile+vec2(.7,3.2));
 vec2 alt=mat2(.437,.328,-.328,.437)*tile+.13*bend.yx;
 tile+=mat2(.249,.100,-.100,.249)*bend;
 vec2 gritUV=groundP/10.;
 vec2 tx=dFdx(tile),ty=dFdy(tile),ax=dFdx(alt),ay=dFdy(alt),gx=dFdx(gritUV),gy=dFdy(gritUV);
 if(reliefSurface>.5){
  vec3 colorSum=vec3(0.),detailSum=vec3(0.);
  float total=0.;
  for(int i=0;i<5;i++){
   float w=i==4?shaleWeight:weights[min(i,3)];
   if(w>.001&&reliefReady[i]>.5){
    vec3 uvw=vec3(i==2?gritUV:tile,float(i));
    vec2 dx=i==2?gx:tx,dy=i==2?gy:ty;
    vec3 pigment=textureGrad(reliefBase,uvw,dx,dy).rgb;
    if(i!=2)pigment=mix(pigment,textureGrad(reliefBase,vec3(alt,float(i)),ax,ay).rgb,.36);
    if(growthEnabled&&i==0)pigment=grassColor(pigment,growth,-1.);
    colorSum+=pigment*w;
    detailSum+=textureGrad(reliefData,uvw,dx,dy).rgb*w;
    total+=w;
   }
  }
  if(total>0.){
   diffuseColor.rgb=mix(diffuseColor.rgb,colorSum/total,min(total,1.));
   grainData=mix(grainData,detailSum/total,min(total,1.));
   coat=true;
  }
 }
`

// Stable world-space accumulation independent of shingle UVs and the
// triangulation of adjacent roof patches. The slate remains at 8 ft.
const noiseFunctions=`
 float frostHash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
 }
 float frostNoise(vec2 p){
  vec2 cell=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(frostHash(cell),frostHash(cell+vec2(1,0)),f.x),
             mix(frostHash(cell+vec2(0,1)),frostHash(cell+vec2(1)),f.x),f.y);
 }
`
const frostFunctions='uniform bool roofSnow;'+noiseFunctions
const frostCoat=`
 if(roofSnow){
  vec3 worldP=cameraPosition-vViewPosition*mat3(viewMatrix);
  mat2 turn=mat2(.8,.6,-.6,.8);
  vec2 drift=(turn*worldP.xz)*vec2(.063,.095)+vec2(3.72,5.13);
  float banks=frostNoise(drift);
  float curl=frostNoise(turn*drift*2.36+vec2(7.1,banks));
  float crust=frostNoise(drift*6.4+curl);
  float fleck=frostNoise(turn*drift*19.7);
  float reliefEdge=grainData.g-.502;
  float mass=.54*banks+.26*curl+.14*crust+.06*fleck+.085*reliefEdge;
  float aa=clamp(.7*fwidth(mass),.009,.07);
  float snow=smoothstep(.5-aa,.544+aa,mass);
  float lip=smoothstep(.46-aa,.51+aa,mass)*(1.-snow);
  vec3 frost=vec3(.60,.68,.78)*(.80+.18*crust+.09*fleck+.08*curl);
  paint=mix(paint*(1.-.29*lip),frost,snow);
  grainData.rg=mix(grainData.rg,vec2(128./255.),snow*.78);
  grainData.b=mix(grainData.b,.94,snow);
 }
`

// Fixed drainage basins in map feet. The slider raises the waterline
// without changing the pattern or depending on the meadow scatter seed.
const wetSoil=`
 float pool=0.,skyPatch=0.;
 if(mudAmount>0.&&coat&&loc.y>=mudAir-.01){
  vec2 p=vec2(loc.x,-loc.z);
  vec2 coverUV=(p-weatherBounds.xy)*weatherBounds.zw;
  bool covered=mudLayer>0&&all(greaterThanEqual(coverUV,vec2(0.)))&&all(lessThan(coverUV,vec2(1.)))&&texelFetch(weatherMap,ivec3(ivec2(coverUV*vec2(textureSize(weatherMap,0).xy)),mudLayer),0).r>=loc.y-.04;
  vec3 faceUp=normalize(cross(dFdx(loc),dFdy(loc)));
  float level=1.-smoothstep(.04,.19,length(faceUp.xz));
  mat2 turn=mat2(.8,.6,-.6,.8);
  vec2 q=turn*p*vec2(.126,.172)+vec2(.35,7.8);
  float bed=frostNoise(q*.43);
  float hollow=frostNoise(turn*q+bed*.64);
  float ripple=frostNoise(q*2.7+hollow*.6);
  float grit=frostNoise(turn*q*8.2);
  float basin=.035*(grainData.g-.5)+.26*bed+.48*hollow+.18*ripple+.08*grit+trackWet-.08*growth;
  float aa=clamp(.55*fwidth(basin),.006,.1);
  float front=basin+.31*mudAmount;
  float damp=covered?0.:smoothstep(0.,.3,mudAmount)*mix(.34,1.,level);
  float mud=damp*smoothstep(.53-aa,.83+aa,front);
  pool=damp*level*smoothstep(.906-aa,.932+aa,front);
  vec3 sediment=vec3(.108,.067,.040)*(.56+.58*grit+.55*grainData.g);
  diffuseColor.rgb=mix(diffuseColor.rgb,sediment,.72*mud);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.041,.035,.025),.78*pool);
  grainData.rg=mix(grainData.rg,vec2(128./255.)+.013*vec2(grit-.5,ripple-.5),pool);
  grainData.b=mix(mix(grainData.b,.59,mud),.21,pool);
  // Broken sky highlights at grazing angles. Fade wavelets before
  // the projected wavelength falls below a pixel.
  vec2 waveUV=turn*p*vec2(1.6,7.2)+ripple*1.7;
  float fade=1.-smoothstep(.25,1.1,length(fwidth(waveUV)));
  float wave=pool>0.&&fade>0.?(frostNoise(waveUV)-.5)*fade:0.;
  float lip=4.*pool*(1.-pool);
  skyPatch=(.53+.44*ripple+.22*grit+.42*wave)*(1.+lip*.33);
  grainData.g+=pool*.042*wave;
 }
`
const wetReflection=`
 if(pool>0.){
  float edge=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);
  outgoingLight+=pool*skyPatch*vec3(.57,.74,.94)*(.104+.27*edge)*(1.-.88*weatherState.y);
 }
`

// Depth and color must agree along the upper edge of every plank slab.
export function liftDeck(shader,top){
 shader.uniforms.deckTop={value:top}
 shader.vertexShader='uniform float deckTop;\n'+shader.vertexShader.replace('#include <begin_vertex>',
  '#include <begin_vertex>\n if(position.y>=deckTop-.0001)transformed.y+=.0175;')
}
