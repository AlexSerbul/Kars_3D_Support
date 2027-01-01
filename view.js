import {entryPrograms} from './entry-programs.mjs'
import {framing,trimMargin} from './framing.mjs'
import {excavate} from './cellar.mjs'
import {cutWidth} from './breach.mjs'
import {breachMesh} from './breach-mesh.mjs'
import {indexTerrain} from './terrain-index.mjs'
export {indexTerrain}
import {paintField,paintMap,updatePaintMap} from './paint.mjs'
import {roadMap} from './roads.mjs'
import {legacyName} from './legacy.mjs'
import {surround as openingTrim,fittings,grille} from './joinery.mjs'
import {rgb,leaded,readySurfaces,relief,liftDeck,deckIndex,landIndex} from './relief.mjs'
import {preparePreviews} from './preview.mjs'
import {shadowCache} from './shadow-cache.mjs'
import {selectionLayer} from './build-selection.mjs'
import {propLayer} from './props.mjs'
export {outlineColor} from './figure-edge.mjs'
import {figureEdges,clearEdges} from './figure-edge.mjs'
import {uploadFog} from './fog-atlas.mjs'
import {projectLamps,releaseLampAtlas,barrier,projectAreas,blocker,geometryChanged,materialContact} from './area-light.mjs'
import {transit} from './transit.mjs'
import {cellarDecks,roomAt,undergroundAt,hasUnderground} from './rooms.mjs'
import {wallSections,covered,envelope,ceilingGroups} from './partitions.mjs'
import {stroke,strokeGeometry,strokeMaterial} from './stroke.mjs'
import {dress,release,dressing,assetStats,animateTokenEffects} from './models.mjs'
import {openSky} from "./rooms.mjs"
import {opaqueFog,tickRooms,roomFrameDrawn,known,shroud,refreshFog,maskFloor,shade} from './shroud.mjs'
import {ceilingLids} from './navigation.mjs'
import {meadowMesh} from './meadow.mjs'
import {cliff,profileHeight,terrainHeight} from './terrain.mjs'
import {makeRoof,roofSeams} from './roofs.js'
import {railRuns} from './rails.js'
import * as T from './three.module.js'
import {OrbitControls} from './orbit.js'
const setting=(k,d)=>globalThis.game?.settings?.get('kars-3d-support',k)??d
const intervals=[],costs=[]
const V=T.Vector3, renderer=new T.WebGLRenderer({antialias:setting('aa',true),powerPreference:'high-performance'})
const canvas=renderer.domElement
// Between the canvas and HUD. No frame copy, postprocessing pass or hit target.
const lens=document.createElement('div')
lens.className='kars-lens'
lens.setAttribute('aria-hidden','true')
lens.style.cssText='position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse farthest-corner at center,transparent 34%,rgba(0,0,0,.08) 50%,rgba(0,0,0,.34) 70%,rgba(0,0,0,.69) 87%,black 100%)'
document.querySelector('#kars3d').append(canvas,lens)
export function vignette(strength=setting('vignette',8)){
 const mix=Number.isFinite(strength)?Math.max(0,Math.min(20,strength)):8
 lens.hidden=mix===0
 lens.style.opacity=String(mix/100)
}
vignette()
const scene=new T.Scene(),cam=new T.PerspectiveCamera(48,1,.2,900),controls=new OrbitControls(cam,canvas)
controls.maxPolarAngle=T.MathUtils.degToRad(80);controls.minPolarAngle=.00087
controls.minDistance=14;controls.maxDistance=145
controls.mouseButtons={LEFT:null,MIDDLE:T.MOUSE.ROTATE,RIGHT:T.MOUSE.PAN}
controls.zoomSpeed=Math.log(.88)/Math.log(.95)
controls.screenSpacePanning=false
// OrbitControls has no damping. A static scene needs no frame loop.
let priorFrame=-Infinity
let pending=false,last=-Infinity,moving=false,continuous=false,settle,again=false
let displayFrames=0,soften,restoreDetail=false
// A tap should not make two buffer changes. For sustained movement, soften
// the live 3D surface to the spatial detail of the smaller buffer first.
// No previous image, UI filter or intermediate render target is involved.
const quietMs=480
let initialFocus=true,reduced=false,firstMotion=-Infinity,lastMotion=-Infinity,entering=false
function transitionRadius(){
 const area=innerWidth*innerHeight
 if(!setting('adaptive',true)||area<=640000||matchMedia('(prefers-reduced-motion: reduce)').matches)return 0
 const ratio=Math.sqrt(Math.min(area,2073600)/640000)
 return .725*Math.sqrt((ratio-1)/.8)
}
function clearTransition(){
 if(soften){soften.onfinish=null;soften.cancel();soften=null}
 entering=false
}
function lowerDetail(){
 reduced=true;bufferDirty=true;invalidate()
}
function easeDetail(down){
 const radius=transitionRadius()
 // Resume an interrupted return from its current blur, once per transition.
 const from=soften&&soften.playState!=='finished'?getComputedStyle(canvas).filter:'none'
 clearTransition()
 if(!radius){if(down)lowerDetail();return}
 // Small radii have little effect on perceived sharpness. Space the
 // intermediate samples by measured edge detail rather than CSS radius.
 entering=down
 const weights=[0,.55,.66,.79,1]
 const initial=down&&from!=='none'?parseFloat(from.slice(5))||0:0
 const keys=weights.map(w=>({filter:'blur('+(initial+(radius-initial)*w)+'px)'}))
 const effect=soften=canvas.animate(down?keys:keys.reverse(),{
  duration:down?100:230,easing:'linear',fill:'forwards'
 })
 effect.onfinish=()=>{
  if(soften!==effect)return
  if(down&&moving)lowerDetail()
  else clearTransition()
 }
}
// Only the loading curtain pays for readiness checks. Normal animation,
// pointer previews and cached assets of detached objects are not barriers.
let painted,completion,populationVersion=0,localSwap=false
export function populationProgress(){
 const count={total:0,pending:0}
 props.ready(count);readySurfaces(count)
 for(const p of pawns.values()){count.total++;if(dressing(p))count.pending++}
 return count
}
export function populated(){
 if(!props.ready()||!readySurfaces())return false
 for(const p of pawns.values())if(dressing(p))return false
 return true
}
export function cancelPaint(){
 entry.cancel()
 painted=null
 if(completion){
  cancelAnimationFrame(completion.frame)
  if(completion.sync)gpu.deleteSync(completion.sync)
  completion=null
 }
}
export function afterPaint(fn,quick=false){entry.cancel();painted=fn;localSwap=quick;invalidate()}
function completedFrame(){
 if(!painted||completion||reveals.size||!populated()||gpu.isContextLost())return
 // A GM already viewing this scene may continue after submitting the
 // complete frame. The compositor keeps the old frame until presentation.
 if(localSwap){
  const done=painted;painted=null;localSwap=false;done()
  return
 }
 const sync=gpu.fenceSync(gpu.SYNC_GPU_COMMANDS_COMPLETE,0)
 const check=completion={sync,version:populationVersion}
 if(sync)gpu.flush()
 else gpu.finish()
 function poll(){
  if(completion!==check)return
  if(gpu.isContextLost()){cancelPaint();return}
  if(sync){
   const status=gpu.clientWaitSync(sync,0,0)
   if(status===gpu.TIMEOUT_EXPIRED){check.frame=requestAnimationFrame(poll);return}
   gpu.deleteSync(sync)
   if(status===gpu.WAIT_FAILED)gpu.finish()
  }
  completion=null
  if(check.version!==populationVersion||!populated()||reveals.size){invalidate();return}
  const done=painted;painted=null;entry.cancel();done?.()
  // First use can compile a browser compositor filter. Let the populated
  // canvas come into focus once during the dark start of the loading fade.
  if(initialFocus&&document.getElementById('kars-loading')?.getAnimations({subtree:true}).length){
   initialFocus=false
   if(!reduced&&!entering)easeDetail(false)
  }
 }
 check.frame=requestAnimationFrame(poll)
}
export function frames(){return displayFrames}
let tokenEffectsActive=false
let rainActive=false,mistFrame=false,idleMist=false,fireFrame=false,onlyAmbient=false,fence=null
const gpu=renderer.getContext()
const entry=entryPrograms(renderer,scene,cam)
function dropFence(){
 if(fence)gpu.deleteSync(fence)
 fence=null
}
function requestFrame(){
 if(pending||document.hidden)return
 pending=true
 requestAnimationFrame(draw)
}
export function invalidate(){
 onlyAmbient=false
 requestFrame()
}
// Warm real visible material variants on the first hidden scene, in the
// same context Play will use. Never paint an unmasked frame during join.
let priming,queuedSync
export function primeScene(){
 priming={}
 invalidate()
}
export function endPrime(){
 if(!priming)return
 priming=null
 entry.cancel()
}
export function syncNextDraw(fn){
 queuedSync=fn
 invalidate()
}
function draw(time){
  if(document.hidden){pending=false;return}
  if(priming){
   if(entry.pending(priming,populationVersion))requestAnimationFrame(draw)
   else pending=false
   return
  }
  if(painted&&!localSwap&&!draftWalls&&entry.pending(painted,populationVersion)){requestAnimationFrame(draw);return}
  // The fastest mist front moves under half a foot per second.
  // A camera, input, visible flame or any other animation restores full cadence.
  const interval=1000/Math.min(onlyAmbient&&idleMist?12:Infinity,setting('fps',30)); if(time-last<interval-1){requestAnimationFrame(draw);return}
  // Never queue full-detail idle effects behind unfinished GPU work.
  // Interaction, scene changes and every external invalidation bypass this gate.
  if(fence&&onlyAmbient&&gpu.clientWaitSync(fence,0,0)===gpu.TIMEOUT_EXPIRED){
   requestAnimationFrame(draw);return
  }
  dropFence()
  if(queuedSync){
   const fn=queuedSync;queuedSync=null
   try{fn()}catch(error){pending=false;throw error}
  }
  onlyAmbient=false
  last=Math.max(time-interval*.48,last+interval)
  again=false
  if(turnMarker.visible)turnMarker.rotation.y=time*.0014
  const start=performance.now()
  render()
  if(time-priorFrame<500){
   intervals.push(time-priorFrame);costs.push(performance.now()-start)
   if(intervals.length>180){intervals.shift();costs.shift()}
  }
  priorFrame=time
  pending=false
  if(turnMarker.visible||again||continuous||queuedSync)invalidate()
  else{
   idleMist=!rainActive&&!(fireFrame&&(tokenEffectsActive||visibleFlames()))
   if(idleMist&&!mistFrame)return
   onlyAmbient=true
   if(!moving)fence=gpu.fenceSync(gpu.SYNC_GPU_COMMANDS_COMPLETE,0)
   requestFrame()
  }
}
// OrbitControls has no inertia. Input invalidates the latest pose once.
// Keep continuous draws for tools and animations that explicitly ask.
controls.addEventListener('change',()=>motion(false))
export function motion(animate=true){
 invalidate()
 if(animate)continuous=true
 const now=performance.now()
 if(!moving||now-lastMotion>180)firstMotion=now
 lastMotion=now
 moving=true
 if(!reduced&&!entering&&now-firstMotion>=50&&innerWidth*innerHeight>640000&&setting('adaptive',true))easeDetail(true)
 restoreDetail=false
 // A burst of pointer events shares a single quiet-period timer.
 if(!settle)settle=setTimeout(settleCamera,220)
}
function settleCamera(){
 const elapsed=performance.now()-lastMotion
 if(elapsed<220){settle=setTimeout(settleCamera,220-elapsed);return}
 continuous=false
 if(deferredShadow){dirtyShadows(false,true);invalidate()}
 if(elapsed<quietMs){settle=setTimeout(settleCamera,quietMs-elapsed);return}
 settle=null
 moving=false
 if(!reduced){if(entering)clearTransition();return}
 reduced=false;bufferDirty=true;restoreDetail=true;invalidate()
}
document.addEventListener('visibilitychange',invalidate)
canvas.addEventListener('webglcontextrestored',()=>{geometryChanged();invalidate()})
export function toggleScale(){return game.settings.set('kars-3d-support','adaptive',!setting('adaptive',true))}
// Resizing a WebGL drawing buffer clears it immediately. Never clear the
// last painted frame from a timer, an input handler or an asynchronous sync.
// Collapse quality and viewport changes into the next real draw.
let bufferDirty=true
function resize(){
 restoreDetail=false;clearTransition()
 reduced=moving&&setting('adaptive',true)&&innerWidth*innerHeight>640000
 controls.rotateSpeed=innerHeight*.23/360
 cam.far=setting('distance',900);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()
 canvas.style.width=innerWidth+'px';canvas.style.height=innerHeight+'px'
 bufferDirty=true
 invalidate()
}
function prepareBuffer(){
 if(!bufferDirty)return
 const budget=setting('adaptive',true)?Math.min(1,Math.sqrt((reduced?640000:2073600)/(innerWidth*innerHeight))):1
 const ratio=setting('resolution',100)/100*budget
 const prior=canvas.width
 const changed=renderer.getPixelRatio()!==ratio||canvas.width!==Math.floor(innerWidth*ratio)||canvas.height!==Math.floor(innerHeight*ratio)
 if(changed)renderer.setDrawingBufferSize(innerWidth,innerHeight,ratio)
 bufferDirty=false
 const restore=restoreDetail&&changed&&canvas.width>prior
 restoreDetail=false
 return restore
}
resize();addEventListener('resize',resize)
scene.background=new T.Color(0x12212a)
import {glow,clearGlow} from './glow.mjs'
import {mapFrame,containOrbit} from './camera-border.mjs'
import {rainFrame,prepareWeather,setWeather,weatherFrame,releaseWeather} from './weather.mjs'
export {releaseWeather,prepareWeather}
export function previewWeather(weather){setWeather(weather);invalidate()}
import {prepareVeils,restoreVeils,figureFinish,prepareClimate,atmosphere,environmentShader,horizon,terrainMist,shapeFire,shapeWick} from './grim.mjs'
import {fireCurve,skyLight,fireLamp,fireShelter,lampFloors} from './daylight.mjs'
fireCurve()
const sky=new T.HemisphereLight(0xfff4e4,0x9593ad,1.45);scene.add(sky)
let demoDarkness=null
export function setDarkness(t){demoDarkness=t;invalidate()}
renderer.shadowMap.enabled=setting("shadows",true)
renderer.shadowMap.type=T.PCFShadowMap
renderer.shadowMap.autoUpdate=false
import {tokenShadows} from './token-shadows.mjs'
const tokenContacts=tokenShadows(scene)
let simpleTokens=setting('tokenShadows','simple')==='simple'
function dirtyTokenShadows(animated){if(!simpleTokens)dirtyShadows(animated,true)}
let shadowStamp=-Infinity,deferredShadow=false
function dirtyShadows(animated=false,pawn=animated){
 const now=performance.now()
 if(animated&&moving&&now-shadowStamp<100){deferredShadow=true;return}
 deferredShadow=false
 if(!pawn)for(const lamp of lamps.children)if(lamp.castShadow&&!lamp.userData.idle)lamp.shadow.needsUpdate=true
 cachedSun.mark(pawn);shadowStamp=now;renderer.shadowMap.needsUpdate=true
}
let sun=new T.DirectionalLight(0xffdfad,2.25);sun.castShadow=renderer.shadowMap.enabled
sun.shadow.mapSize.set(2048,2048)
sun.shadow.bias=-.00018
sun.shadow.normalBias=.055
sun.shadow.radius=2
scene.add(sun,sun.target)
const cachedSun=shadowCache(renderer,sun)
// Share the sight polygons, including real stair and shaft apertures.
// One shadow caster outside the pickable level groups. It writes neither
// depth nor colour to the camera and is reused across unrelated edits.
let lidMesh,lidKey
function shadowCeilings(map){
 const lids=ceilingLids(map),key=JSON.stringify(lids)
 if(key===lidKey)return
 const vertices=[]
 for(const {poly,holes,y} of lids){
  function surface(outer,inner){
   const triangles=T.ShapeUtils.triangulateShape(outer,inner)
   const points=outer.concat(...inner)
   for(const triangle of triangles)for(const index of triangle){
    const p=points[index]
    vertices.push(p.x,y-.015,-p.y)
   }
  }
  const vectors=path=>path.map(p=>new T.Vector2(p.x,p.z))
  const C=globalThis.ClipperLib
  if(!holes.length||!C){surface(vectors(poly),holes.map(vectors));continue}
  // Cuts may overlap or extend outside a room.
  const clip=new C.Clipper(),tree=new C.PolyTree()
  function add(path,type){
   const p=path.map(q=>({X:Math.round(q.x*10000),Y:Math.round(q.z*10000)}))
   if(!C.Clipper.Orientation(p))p.reverse()
   clip.AddPath(p,type,true)
  }
  add(poly,C.PolyType.ptSubject)
  for(const hole of holes)add(hole,C.PolyType.ptClip)
  clip.Execute(C.ClipType.ctDifference,tree,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero)
  const contour=node=>node.Contour().map(q=>new T.Vector2(q.X/10000,q.Y/10000))
  function collect(node){
   surface(contour(node),node.Childs().map(contour))
   for(const hole of node.Childs())hole.Childs().forEach(collect)
  }
  tree.Childs().forEach(collect)
 }
 if(lidMesh){
  lidMesh.removeFromParent();lidMesh.geometry.dispose();lidMesh.material.dispose()
  lidMesh=null
 }
 if(vertices.length){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  lidMesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false,depthWrite:false}))
  lidMesh.castShadow=true
  lidMesh.raycast=()=>{}
  lidMesh.name='Underground ceiling shadows'
  scene.add(lidMesh)
 }
 lidKey=key
}
function lightBounds(map){
 const bounds=new T.Box3()
 for(const o of map.objects)for(const p of o.points){
   bounds.expandByPoint(new V(p.x,o.y,-p.y))
   bounds.expandByPoint(new V(p.x,o.y+(o.rise||0),-p.y))
 }
 if(lidMesh)bounds.expandByObject(lidMesh)
 const t=map.terrain
 if(t){
   bounds.expandByPoint(new V(t.west,0,-t.south))
   bounds.expandByPoint(new V(t.west+t.w,0,-t.south-t.h))
 }
 if(bounds.isEmpty())bounds.expandByPoint(new V())
 const r=Math.max(35,bounds.getSize(new V()).length()/2+6)
 bounds.getCenter(sun.target.position)
 sun.position.copy(sun.target.position).addScaledVector(new V(-.48,1,.38).normalize(),2*r)
 Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:.1,far:4*r})
 sun.shadow.camera.updateProjectionMatrix()
 dirtyShadows()
}
let levels=[new T.Group(),new T.Group(),new T.Group()]
scene.add(...levels)
// Keep architecture in the shadow pass. A cutaway writes neither color nor depth.
// Match each caster's sidedness so refreshing the light map cannot shift a shadow.
const masks=new Map(),original=new WeakMap()
function mask(mat){
 if(!masks.has(mat.side))masks.set(mat.side,new T.MeshBasicMaterial({side:mat.side,colorWrite:false,depthWrite:false}))
 return masks.get(mat.side)
}
function cutaway(root,hide){
 root.traverse(m=>{
   if(!m.isMesh)return
   if(hide&&!original.has(m)){
     original.set(m,m.material)
     m.material=Array.isArray(m.material)?m.material.map(mask):mask(m.material)
   }else if(!hide&&original.has(m)){
     m.material=original.get(m)
     original.delete(m)
   }
 })
 root.userData.cutaway=hide
}
let hasRoof=false,roofEnabled=true,roofSignature=''
let forceRoof=false,areaFocus=null
export function aimRoof(p){
 if(!areaFocus&&!p)return
 areaFocus=p?new V(p.x,p.y,-p.z):null
 roofSignature='';invalidate()
}
export function roof(show,force=forceRoof){
 forceRoof=force
 roofEnabled=show;roofSignature='';invalidate()
}
export function toggleRoof(){if(hasRoof)roof(!roofEnabled)}
function covers(part,p){
 const points=part.userData.footprint
 let hit=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j]
  if((a.y>-p.z)!==(b.y>-p.z)&&p.x<(b.x-a.x)*(-p.z-a.y)/(b.y-a.y)+a.x)hit=!hit
 }
 return hit
}
// Only camera-driven changes fade. Explicit floor and roof limits are immediate.
const fadingRoofs=new Map()
function roofMask(m,hide,instant){
 const f=fadingRoofs.get(m)
 if(!f&&!!m.userData.cutaway===hide)return
 // Adaptive resolution changes while panning. It is independent of motion preferences.
 if(!instant&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  if(f?.hide===hide)return
  const opacity=f?.opacity??(hide?1:0)
  if(m.userData.cutaway)cutaway(m,false)
  fadingRoofs.set(m,{hide,opacity,time:performance.now()})
 }else{
  if(f)finishRoof(m)
  cutaway(m,hide)
 }
}
function finishRoof(m){
 for(const mat of [m.material].flat())mat.opacity=mat.userData.fullOpacity??1
 fadingRoofs.delete(m)
}
function fadeRoofs(now){
 for(const [m,f] of fadingRoofs){
  const step=Math.max(0,now-f.time)/320
  f.time=now
  f.opacity=Math.max(0,Math.min(1,f.opacity+(f.hide?-step:step)))
  if(f.opacity===(f.hide?0:1)){
   finishRoof(m)
   cutaway(m,f.hide)
   continue
  }
  const a=f.opacity*f.opacity*(3-2*f.opacity)
  for(const mat of [m.material].flat())mat.opacity=mat.userData.fullOpacity*a
  again=true
 }
}
// A character on stairs can still be downstairs after the lens has
// crossed the cut plane. Keep just the enclosing connected roof skin.
const overheadRooms=new Set()
let ceilingTiles
function ceiling(){
 const p=pawns.get(observed)
 const at=p?.visible?p.position:controls.target
 const signature=[roofEnabled,storeyLimit,at.x,at.y,at.z,cam.position.x,cam.position.y,cam.position.z].join(':')
 if(signature===roofSignature)return
 roofSignature=signature
 const roofs=levels[2].children
 const hide=new Set()
 const within=new Set()
 overheadRooms.clear()
 const eye=cam.position.y+cam.near
 const transition=!draftWalls&&eye>=storeyLimit
 // A short mezzanine elsewhere can put the lens above the global cut
 // while it is still inside a taller building. Restore that shell only.
 if(transition)for(const m of surfaces){
  const {slab,soffit,footprint}=m.userData
  if(!footprint||soffit<=eye||!m.parent?.userData.cutaway)continue
  const group=ceilingTiles?.get(slab)??slab
  if(!overheadRooms.has(group)&&covers(m,cam.position))overheadRooms.add(group)
 }
 if(!roofs.length)return
 const ray=new T.Raycaster()
 if(roofEnabled&&!forceRoof)for(const [x,y,z] of [[0,2,0],[3,.4,0],[-3,.4,0],[0,.4,3],[0,.4,-3]]){
  const delta=at.clone().add(new V(x,y,z)).sub(cam.position)
  ray.far=delta.length()-.03
  ray.set(cam.position,delta.normalize())
  for(const hit of ray.intersectObjects(roofs,false))hide.add(hit.object.userData.group)
 }
 // An owner aiming down into an exposed floor needs to see the origin.
 // This changes the camera mask only, never sight or targeting eligibility.
 for(const m of roofs){
  if(transition&&eye<m.geometry.boundingBox.min.y&&covers(m,cam.position))within.add(m.userData.group)
  if(m.userData.base>at.y+.2&&covers(m,at)||
     areaFocus&&m.userData.base>areaFocus.y+.2&&covers(m,areaFocus))hide.add(m.userData.group)
 }
 for(const m of roofs){
  const below=!draftWalls&&eye<m.geometry.boundingBox.min.y&&(eye<storeyLimit||within.has(m.userData.group))
  if(transition&&below)overheadRooms.add(m.userData.editorId)
  const hidden=!roofEnabled||!below&&(m.userData.base>=storeyLimit-.0005||!forceRoof&&hide.has(m.userData.group))
  roofMask(m,hidden,!!draftWalls||!roofEnabled||forceRoof||m.userData.base>=storeyLimit-.0005||!!document.getElementById("kars-loading"))
 }
}
function roofParts(objects){
 roofSignature=''
 fadingRoofs.clear()
 const parts=[],seams=roofSeams(objects)
 for(const o of objects.filter(o=>o.roof)){
  const m=makeRoof([o],false,seams)
  if(!m)continue
  // Keep opaque sorting and depth writes in Build, while sharing
  // Play's opaque-at-rest roof shader (no forced alpha define).
  if(draftWalls){
   for(const mat of [m.material].flat())if(!mat.transparent&&mat.opacity===1)mat.blending=T.NoBlending
  }else for(const mat of [m.material].flat()){
   mat.userData.fullOpacity=mat.opacity
   mat.transparent=true;mat.forceSinglePass=true
  }
  m.geometry.computeBoundingBox()
  const box=m.geometry.boundingBox.clone().expandByScalar(.05)
  const touched=new Set(parts.filter(other=>box.intersectsBox(other.geometry.boundingBox)).map(other=>other.userData.group))
  const group=[...touched][0]??m.uuid
  for(const other of parts)if(touched.has(other.userData.group))other.userData.group=group
  Object.assign(m.userData,{editorId:o.id,footprint:o.points,base:pinned.get(o.id)??o.y,group})
  parts.push(m);levels[2].add(m)
 }
 hasRoof=parts.length>0
}
export function toggleFloor(){floor(levels[1].userData.cutaway)}
const cube=new T.BoxGeometry()
// Bevel the exposed nose only on masonry. Its square back seats against the next riser.
function stairCap(stone=false){
 const section=[[-.5,-.5],[.5,-.5],[.5,.27],[.464,.5],[-.464,.5],[-.5,.27]]
 if(stone)section.splice(2,2,[.5,.5])
 const g=new T.ExtrudeGeometry(new T.Shape(section.map(([x,y])=>new T.Vector2(x,y))),{depth:1,bevelEnabled:false})
 return g.translate(0,0,-.5)
}
const cap=stairCap()
const shapes={stepWood:cap,stepStone:stairCap(true),beam:cube,plainEarth:cube,box:cube,glass:cube,ember:cube,cyl:new T.CylinderGeometry(.5,.5,1,32),quad:new T.PlaneGeometry()}
shapes.quad.rotateX(-Math.PI/2)
let batches=new Map(),level=0,groundBatch=false
// IDs follow logical blockers, independent of tint batches and room repacking.
let zoneCount=0,zone=0
function newZone(){return draftWalls||previewGroup?0:++zoneCount}
function tagZone(mesh,id){
 if(id)mesh.geometry.setAttribute('karsGroup',new T.BufferAttribute(new Float32Array(mesh.geometry.attributes.position.count).fill(id),1))
}
let outerSkin=false
let buildHost=null,partHost=null,sides=null,wallStatus,wallKey
let openingPaint=new Map()
const paints=a=>new Map(a.objects.flatMap(o=>(o.openings??[]).map(op=>[op.id,op.colors])))
let partitions=[],openingSides=new Map(),wallRuns=new Map()
function trackPartition(mesh){
 if(outerSkin){mesh.userData.overhead=true;mesh.userData.eave=outerSkin}
 if(!sides)return
 mesh.userData.sides=sides
 partitions.push(mesh)
}
function updatePartitions(status){
 wallStatus=status
 const key=JSON.stringify([...status??[]].filter(([,state])=>state===0).map(([id])=>id))
 if(key===wallKey)return
 dirtyShadows()
 wallKey=key
 // Repack only on discovery changes. Omitted pieces participate in
 // neither the color pass nor the shadow pass. Keep shared draw batches.
 for(const mesh of partitions){
  if(mesh.isInstancedMesh){
   let n=0
   const {karsGroup:groups,karsFinish:finishes,karsBond:bond,karsPaint:paint}=mesh.geometry.attributes
   for(const m of mesh.userData.parts)if(!covered(m.sides,status)){
    if(groups)groups.setX(n,m.zone||0)
    if(finishes)finishes.setXYZW(n,...m.finish)
    if(bond)bond.setXYZW(n,...m.finish.bond)
    if(paint)paint.setXYZW(n,...m.finish.paint)
    mesh.setMatrixAt(n++,m)
   }
   if(groups)groups.needsUpdate=true
   if(finishes)finishes.needsUpdate=true
   if(bond)bond.needsUpdate=true
   if(paint)paint.needsUpdate=true
   mesh.count=n;mesh.instanceMatrix.needsUpdate=true
   mesh.boundingSphere=null
  }else{
   const hide=covered(mesh.userData.sides,status)
   mesh.visible=!hide
  }
 }
 if(partitions.length)geometryChanged()
}
function inside(map,x,y,z){
 const group=roomAt(map,{x,y,z})
 return group||undergroundAt(map,y)?[group,group]:null
}
function emit(type,color,x,y,z,w,h,d,r=0,finish=null,slope=0){
 if(finish)type=finish.timber?'timber':'panel'
 const railBatch=!!buildHost&&type==='timber'&&!previewGroup&&!ghostBuilding
 const k=railBatch?'rail_'+level:edge?edge.key+'_'+type+(type==='timber'||type==='panel'?'_'+color:''):level+'_'+type+'_'+color+'_'+groundBatch+(outerSkin?'_outer'+outerSkin:'')
 if(!batches.has(k))batches.set(k,{level,type,color,groundBatch,outerSkin,edge,railBatch,transforms:[]})
 const m=new T.Matrix4()
 if(typeof r==='number')m.makeRotationY(r)
 else m.makeRotationFromQuaternion(r)
 m.scale(new V(w,h,d)).setPosition(x,y,z)
 if(slope)m.elements[1]+=slope
 if(finish)m.finish=finish
 if(zone)m.zone=zone
 if(edge)m.tint=color
 if(partHost)m.host=partHost
 if(buildHost)m.buildHost=buildHost
 if(sides)m.sides=sides
 batches.get(k).transforms.push(m)
}
function flush(){
 for(let {level,type,color,groundBatch,transforms,edge,railBatch,outerSkin} of batches.values()){
 // A one-colour section can share Play's exact shader, without an
 // instance colour attribute. Mixed sections retain all their tints.
 const solidTint=edge&&transforms.every(m=>m.tint===color)
 const mat=railBatch?sectionMaterial('draftRail',{color,roughness:.87}):type==='quad'?glows[color]:solidTint?sectionMaterial(type+'-uniform-'+color,{color,roughness:.87}):edge?sectionMaterial(type,{roughness:.87}):new T.MeshStandardMaterial({color,roughness:.87})
 if(type==='glass'){mat.userData.glazing=true;mat.transparent=true;mat.opacity=.29;mat.depthWrite=false}
 if(type==='ember'){mat.emissive.setHex(0xff9d30);mat.emissiveIntensity=2}
 const flat=type.startsWith('soil')
 if(flat)Object.assign(mat.userData,{flat:Number(type.slice(4)),paint:ground.surfaceColor,biome:ground.biome})
 if(type==='timber')mat.userData.detail='timber'
 if(type==='stepStone'||type==='stepWood'||type==='beam')Object.assign(mat.userData,{detail:type,layer:type==='stepStone'?2:1})
 if(type==='entry')Object.assign(mat.userData,{detail:'plinth',layer:1})
 let b=new T.InstancedMesh(shapes[type==="panel"||type==='timber'||type==='entry'||flat?"box":type],mat,transforms.length)
 if(b.geometry===cube&&mat.isMeshStandardMaterial&&!mat.transparent&&!flat)b.userData.blockDepth=true
 if(type==='panel'||type==='timber'||type!=='quad'&&transforms.some(m=>m.zone)){
  b.geometry=b.geometry.clone()
  b.geometry.setAttribute('karsGroup',new T.InstancedBufferAttribute(Float32Array.from(transforms,m=>m.zone||0),1))
  if(type==='panel')b.geometry.setAttribute('karsFinish',new T.InstancedBufferAttribute(new Float32Array(transforms.flatMap(m=>m.finish)),4))
  if(type==='panel')b.geometry.setAttribute('karsBond',new T.InstancedBufferAttribute(new Float32Array(transforms.flatMap(m=>m.finish.bond)),4))
  if(type==='panel'||type==='timber')b.geometry.setAttribute('karsPaint',new T.InstancedBufferAttribute(new Float32Array(transforms.flatMap(m=>m.finish.paint)),4))
  b.addEventListener('dispose',()=>b.geometry.dispose())
 }
 if(edge){
  trackEdge(b,edge)
  if(!solidTint)transforms.forEach((m,i)=>b.setColorAt(i,new T.Color(m.tint)))
 }
 if(transforms.some(m=>m.sides)){b.userData.parts=transforms;partitions.push(b)}
 if(transforms.some(m=>m.host))b.userData.hosts=transforms.map(m=>m.host)
 if(transforms.some(m=>m.buildHost))b.userData.editorIds=transforms.map(m=>m.buildHost)
 if(railBatch)b.userData.draftRail=true
 if(outerSkin){b.userData.overhead=true;b.userData.eave=outerSkin}
 b.userData.ground=groundBatch
 if(flat||type==='plainEarth')b.userData.terrainSkin=true
 b.castShadow=b.receiveShadow=!['quad','glass','ember'].includes(type)
 transforms.forEach((m,i)=>b.setMatrixAt(i,m));levels[level].add(b)}
 batches.clear()
}
const box=(...a)=>emit('box',...a),cyl=(...a)=>emit('cyl',...a)
function gradient(color,add){
 let c=document.createElement('canvas');c.width=c.height=128
 const a=c.getContext('2d'),g=a.createRadialGradient(64,64,0,64,64,64)
 g.addColorStop(0,color);g.addColorStop(1,'transparent');a.fillStyle=g;a.fillRect(0,0,128,128)
 let tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
 return new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,blending:add?T.AdditiveBlending:T.NormalBlending})
}
const glows={shade:gradient('#170b0bee',false)}
function disc(x,y,z,w,d=w,type='shade'){emit('quad',type,x,y+.04,z,w,1,d)}
let surfaces=[],treads=[]
export function guideTerrain(){
 return ground?.samples?surfaces.find(m=>m.userData.terrain):null
}
// Continuous dressed coping. Keep the walkable deck and stair datum unchanged.
function coping(o){
 const P=o.points.map(p=>new T.Vector2(p.x,p.y))
 if(T.ShapeUtils.isClockWise(P))P.reverse()
 const normals=P.map((p,i)=>{
  const q=P[(i+1)%P.length]
  return new T.Vector2(q.y-p.y,p.x-q.x).normalize()
 })
 const dirs=normals.map((a,i)=>{
  const b=normals[(i+P.length-1)%P.length]
  return a.clone().add(b).divideScalar(Math.max(.25,1+a.dot(b))).clampLength(0,2)
 })
 const positions=[],uv=[],colors=[],depth=Math.min(o.depth*.65,.37)
 const profile=[[0,0],[.085,.13],[.11,.24],[.11,.7],[.068,.82],[.068,.94],[0,1]]
 const at=(i,j)=>{
  const [out,down]=profile[j],p=P[i].clone().addScaledVector(dirs[i],out)
  return [p.x,o.y-depth*down,-p.y]
 }
 for(let i=0;i<P.length;i++){
  const k=(i+1)%P.length,L=P[i].distanceTo(P[k])
  if(L<.001)continue
  for(let j=1;j<profile.length;j++){
   for(const [u,v] of [[i,j-1],[i,j],[k,j],[k,j],[k,j-1],[i,j-1]]){
    const shade=[0,1.1,1.02,.96,.69,.82,.6][j]
    colors.push(shade,shade,shade)
    positions.push(...at(u,v));uv.push((u===i?0:L)*2,2-depth*profile[v][1]*2)
   }
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals()
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 const m=new T.MeshStandardMaterial({color:0xb29c80,vertexColors:true,side:T.DoubleSide})
 Object.assign(m.userData,{detail:'stack',layer:3,paint:o.surfaceColor})
 const lip=new T.Mesh(g,m)
 lip.castShadow=lip.receiveShadow=lip.userData.arch=lip.userData.ground=true
 levels[level].add(lip)
}
function slab(o,holes,cuts=[]){
 if(o.kind==='Foundation'&&o.depth>0&&o.overhang!=null&&!holes.length&&!cuts.length)coping(o)
 const deck=deckIndex(o)
 // Floor fragments share a material and document identity. Keep the exact
 // ordered triangles and stair holes, but submit them as one draw per floor.
 // Foundation clearance relies on individual fragment bounds at the rim.
 const shapes=[]
 slabShapes(o,holes,cuts,deck,shape=>shapes.push(shape))
 if(!shapes.length)return
 if(o.kind==='Floor')emitSurface(shapes)
 else for(const shape of shapes)emitSurface(shape)
 function emitSurface(s){
   const depth=o.depth>0?o.depth:.5
   const geo=new T.ExtrudeGeometry(s,{depth,bevelEnabled:false})
   geo.rotateX(-Math.PI/2);geo.translate(0,o.y-depth,0)
   const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color:o.tint??0x9b6b4c}))
   mesh.castShadow=mesh.receiveShadow=true
   levels[level].add(mesh)
   if(deck>=0)Object.assign(mesh.material.userData,{deck,deckTop:o.y,paint:o.surfaceColor})
   if(o.kind==='Foundation'&&o.depth>0&&deck>=0)Object.assign(mesh.material.userData,{detail:'plinth',layer:deck})
   if(o.kind==='Floor')mesh.userData.footprint=o.points
   mesh.userData.soffit=o.y-depth;mesh.userData.foundation=o.kind==='Foundation';mesh.userData.editorId=o.id;mesh.userData.slab=o.id;mesh.userData.y=o.y;mesh.userData.noWalk=!!o.noWalk
   surfaces.push(mesh)
 }
}
function slabShapes(o,holes,cuts,deck,append){
 function surface(points,inner=points===o.points?cuts:[]){
   const s=new T.Shape(points.map(p=>new T.Vector2(p.x,p.y)))
   for(const cut of inner)s.holes.push(new T.Path(cut.map(p=>new T.Vector2(p.x,p.y))))
   append(s)
 }
 const poly=o.points
 const orthogonal=[poly,...cuts].every(poly=>poly.every((p,i)=>{const q=poly[(i+1)%poly.length];return p.x===q.x||p.y===q.y}))
 if(holes.some(h=>h.points)||!orthogonal&&holes.length){
  const C=globalThis.ClipperLib,clip=new C.Clipper(),tree=new C.PolyTree()
  function add(pts,type){
   const p=pts.map(q=>({X:Math.round(q.x*10000),Y:Math.round(q.y*10000)}))
   if(!C.Clipper.Orientation(p))p.reverse()
   clip.AddPath(p,type,true)
  }
  add(poly,C.PolyType.ptSubject)
  for(const c of cuts)add(c,C.PolyType.ptClip)
  for(const h of holes)add(h.points??[{x:h.west,y:h.south},{x:h.east,y:h.south},{x:h.east,y:h.north},{x:h.west,y:h.north}],C.PolyType.ptClip)
  clip.Execute(C.ClipType.ctDifference,tree,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero)
  const read=n=>n.Contour().map(q=>({x:q.X/10000,y:q.Y/10000}))
  for(const n of tree.Childs())surface(read(n),n.Childs().map(read))
  return
 }
 if(!orthogonal||!holes.length&&!cuts.length)surface(poly)
 if(!orthogonal||deck>=0&&!holes.length&&!cuts.length)return
 // Split at opening edges as well as board joints. Openings can reach the slab rim.
 const rows=new Set([poly,...cuts].flat().map(p=>p.y))
 const lo=Math.min(...rows),hi=Math.max(...rows)
 for(let j=lo;j<hi;j+=1.25)rows.add(j)
 for(const h of holes)for(const j of [h.south,h.north])if(j>lo&&j<hi)rows.add(j)
 const stations=[...rows].sort((a,b)=>a-b)
 for(let k=1;k<stations.length;k++){
   const a=stations[k-1],b=stations[k],z=(a+b)/2
   const edges=poly.filter((p,i)=>(p.y>z)!==(poly[(i+1)%poly.length].y>z)).map(p=>p.x).sort((a,b)=>a-b)
   let spans=[]
   for(let i=0;i<edges.length;i+=2)spans.push([edges[i],edges[i+1]])
   for(const cut of cuts){
     const xs=cut.filter((p,i)=>(p.y>z)!==(cut[(i+1)%cut.length].y>z)).map(p=>p.x).sort((a,b)=>a-b)
     for(let i=1;i<xs.length;i+=2)
       spans=spans.flatMap(([l,r])=>[[l,Math.min(xs[i-1],r)],[Math.max(l,xs[i]),r]]).filter(([l,r])=>r>l)
   }
   for(const h of holes)if(z>h.south&&z<h.north)
     spans=spans.flatMap(([l,r])=>[[l,Math.min(h.west,r)],[Math.max(l,h.east),r]]).filter(([l,r])=>r>l)
   for(const [l,r] of spans){
     if(holes.length||cuts.length)surface([{x:l,y:a},{x:r,y:a},{x:r,y:b},{x:l,y:b}])
     if(deck>=0)continue
     for(let x=l;x<r;){
       const w=Math.min(r-x,6+Math.abs((a*4+x)%13))
       if(w>.045&&b-a>.037)box(o.tint??[0xb4835a,0xab7953,0x966848,0xa67450][Math.abs(Math.floor(x+a*4))%4],x+w/2,o.y,-z,w-.045,.035,b-a-.037)
       x+=w
     }
   }
 }
}
function segment(p,q,len=0){
 const dx=q.x-p.x,d=q.y-p.y,L=Math.hypot(dx,d),r=Math.atan2(d,dx)
 return {L,r,line:(color,t,h,w,b,offset=0,side=0,type='box',finish=null)=>emit(type,color,p.x+dx*t/L+Math.sin(r)*side,len+h/2+offset,-p.y-d*t/L+Math.cos(r)*side,w,h,b,r,finish)}
}
function crown(width,height,arch,u){
 return height-(arch?Math.min(width/2,height*.4)*(1-Math.sqrt(Math.max(0,1-u*u))):0)
}
// A logical edge owns all the straight samples between two placed knots.
// The authored wall stays intact. Closing edges have their own final index.
let draftWalls,edge
// Shared Build-only material programs survive replacing the last arch,
// window or wall instance in the current preview.
let sectionMaterials=new Map()
function sectionMaterial(key,opts){
 if(!sectionMaterials.has(key))sectionMaterials.set(key,new T.MeshStandardMaterial(opts))
 return sectionMaterials.get(key)
}
// Finishes use the actual plaster triangles. No decals, depth offsets or
// extra collision planes. Local +Z is front for both boxes and arches.
let faceSerial=0
const faceHover={value:0}
const finishId=name=>name==='stone'?1:name==='log'?2:name==='quoin'?3:name==='dressed'?4:0
function panelData(g,info){
 for(const [name,values] of (info.timber?[]:[['karsFinish',info],['karsBond',info.bond]]).concat([['karsPaint',info.paint]])){
  const data=new Float32Array(g.attributes.position.count*4)
  for(let k=0;k<data.length;k+=4)data.set(values,k)
  g.setAttribute(name,new T.BufferAttribute(data,4))
 }
}
const sectionPaint=s=>[s?.frontColor,s?.backColor,s?.frontTrimColor,s?.backTrimColor].map(c=>rgb(c)??-1)
function paintInfo(section,edge,station,bond){
 const a=finishId(section?.front),b=finishId(section?.back)
 const info=[a,b,station,edge?.serial??0];info.bond=bond;info.paint=bond.paint;return info
}
function finishShader(shader){
 shader.uniforms.karsHover=faceHover
 shader.vertexShader=`
 attribute vec4 karsFinish;
 varying vec2 wallUV;
 flat varying vec2 faceStyle;
 varying float capSide;
 `+shader.vertexShader.replace('#include <begin_vertex>',`
 #include <begin_vertex>
 float u=position.x;
 #ifdef USE_INSTANCING
 u*=length(instanceMatrix[0].xyz);
 float y=position.y*length(instanceMatrix[1].xyz)+instanceMatrix[3].y;
 #else
 float y=position.y+modelMatrix[3].y;
 #endif
 wallUV=vec2(karsFinish.z+u,y);
 bool stone=karsFinish.x==1.||karsFinish.y==1.||max(karsFinish.x,karsFinish.y)>2.;
 capSide=position.z;
 bool splitCap=stone&&normal.y>.99&&(karsFinish.x==2.||karsFinish.y==2.||min(karsFinish.x,karsFinish.y)==0.);
 faceStyle=karsFinish.x==5.?vec2(-2.,karsFinish.y):splitCap?vec2(-1.,karsFinish.x==1.||karsFinish.x>2.?1.:-1.):abs(normal.z)>.99?vec2(normal.z>0.?karsFinish.x:karsFinish.y,sign(normal.z)*karsFinish.w):vec2(stone?3.:0.,0.);
 `)
 shader.fragmentShader=`
 varying vec2 wallUV;
 flat varying vec2 faceStyle;
 varying float capSide;
 uniform float karsHover;
 float wallNoise(vec2 cell){return fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);}
 `+shader.fragmentShader.replace('#include <color_fragment>',`
 #include <color_fragment>
 vec2 uvWall=wallUV;
 vec2 fw=max(fwidth(uvWall),vec2(.001));
 if(faceStyle.x< -1.5){
  // Broken ends share the panel draw. The wall coat continues over the shoulder.
  float code=faceStyle.y,kind=floor(code),value=fract(code);
  vec2 grainUV=vec2(uvWall.x+capSide*.69,uvWall.y);
  float grit=wallNoise(floor(grainUV*12.));
  vec3 raw=kind<1.?vec3(.37,.145,.076):vec3(.36,.299,.22);
  if(kind>1.5){
   vec2 cut=vec2(capSide,fract(uvWall.y)-.5);
   float rings=sin(49.*length(cut)+1.7*sin(13.*cut.y));
   raw=vec3(.35,.154,.061)*(.96+.14*rings);
  }
  diffuseColor.rgb=raw*value*(.88+.24*grit);
 }
 else if(faceStyle.x<0.)diffuseColor.rgb=capSide*faceStyle.y>0.?vec3(.305,.237,.154):vec3(.061,.024,.018);
 else if(faceStyle.x>.5){
  if(faceStyle.x>2.5){
   float course=faceStyle.x>3.5?2.58:1.72;
   float mortar=smoothstep(.036-fw.y*.5,.036+fw.y*.5,(.5-abs(fract(uvWall.y/course)-.5))*course);
   diffuseColor.rgb=mix(vec3(.10,.086,.064),vec3(.53,.395,.24)*(.76+.22*wallNoise(vec2(floor(uvWall.y/course),.1))),mortar);
  }else if(faceStyle.x<1.5){
   vec2 block=uvWall/vec2(2.,.86);
   block.x+=.5*mod(floor(block.y),2.);
   vec2 dist=(.5-abs(fract(block)-.5))*vec2(2.,.86);
   vec2 edgeMix=smoothstep(vec2(.036)-fw*.5,vec2(.036)+fw*.5,dist);
   float stone=wallNoise(floor(block));
   vec3 rock=mix(vec3(.18,.14,.105),vec3(.535,.398,.245),stone);
   rock*=.87+.13*smoothstep(.035,.12,min(dist.x,dist.y));
   diffuseColor.rgb=mix(vec3(.12,.097,.07),rock,edgeMix.x*edgeMix.y);
  }else{
   float yLog=uvWall.y/.83;
   float grain=wallNoise(vec2(floor(yLog),.1));
   float curve=abs(fract(yLog)-.5)*2.;
   float seam=smoothstep(.94-fw.y,.94+fw.y,curve);
   vec3 wood=mix(vec3(.23,.082,.028),vec3(.42,.19,.068),grain);
   wood*=1.-.48*curve*curve+.055*sin(uvWall.y*33.+sin(uvWall.x*1.3)+grain*6.)*(1.-smoothstep(.04,.14,fw.y));
   diffuseColor.rgb=mix(wood,vec3(.055,.018,.006),seam);
  }
  diffuseColor.rgb=mix(diffuseColor.rgb,faceStyle.x==2.?vec3(.26,.105,.04):vec3(.305,.237,.154),smoothstep(.16,.54,max(fw.x,fw.y)));
 }
 if(faceStyle.x>=0.&&karsHover!=0.&&karsHover==faceStyle.y)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.28,1.,.71),.35);
 `)
}
export function wallFace(e){
 if(!draftWalls)return null
 const ray=new T.Raycaster()
 ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
 const targets=levels.flatMap(g=>g.userData.cutaway||!g.visible?[]:g.children.filter(m=>m.visible&&!m.userData.cutaway))
 const hit=ray.intersectObjects(targets,true).find(h=>h.object.isMesh&&h.object.material.visible!==false&&h.object.material.colorWrite!==false)
 if(!hit||Math.abs(hit.face.normal.z)<.99)return null
 const obj=hit.object,attr=obj.geometry.attributes.karsFinish
 if(!obj.userData.wallSection||!attr?.getW(hit.instanceId??0))return null
 const [wallId,index]=JSON.parse(obj.userData.wallSection)
 return {wallId,index,side:hit.face.normal.z>0?'front':'back'}
}
export function highlightFace(hit){
 const span=hit&&draftWalls?.get(hit.wallId)?.spans[hit.index]
 const next=span?(hit.side==='front'?1:-1)*span.serial:0
 if(faceHover.value!==next){faceHover.value=next;invalidate()}
}
function spansFor(o){
 const frame=framing(o)
 const points=o.points,knots=o.knots??points
 const spans=[],bySample=[]
 let offset=0,i=0
 const count=knots.length-(o.closed?0:1)
 for(let index=0;index<count;index++){
  const end=(index+1)%knots.length
  const n=o.knots&&(o.bends?.[index]||o.out?.[index]||o.in?.[end])?16:1
  const span={id:o.id,index,serial:++faceSerial,key:JSON.stringify([o.id,index]),meshes:[],openings:[]}
  const begin=i,from=offset
  for(let j=0;j<n;j++,i++){
   const p=points[i],q=points[(i+1)%points.length]
   if(!p||!q)return
   bySample[i]=span
   offset+=Math.hypot(q.x-p.x,q.y-p.y)
  }
  const samples=points.slice(begin,i).concat(points[i%points.length])
  const before=points[begin-1]??(o.closed?points.at(-1):null)
  const after=points[i+1]??(o.closed?points[(i+1)%points.length]:null)
  const join=(p,q,r)=>{
   if(!p||!q||!r)return 0
   const x=q.x-p.x,z=q.y-p.y,u=r.x-q.x,v=r.y-q.y
   if(Math.abs(x*v-z*u)<=.0001)return 0
   return Math.abs(x*u+z*v)<.00001?1:2
  }
  const cuts=(o.openings??[]).filter(op=>op.distance>=from&&op.distance<offset)
  span.openings=cuts.map(op=>op.id)
  span.signature=JSON.stringify([frame.slice(begin,i).map(s=>[s.head,s.tail,s.posts,s.braces,s.period,s.startAngle,s.endAngle]),o.y,o.rise,o.tint,o.front,o.back,finishId(o.sections?.[index]?.front),finishId(o.sections?.[index]?.back),sectionPaint(o.sections?.[index]),samples,
   join(before,samples[0],samples[1]),!!join(samples.at(-2),samples.at(-1),after),
   cuts.map(op=>({...op,distance:op.distance-from}))])
  spans.push(span)
 }
 if(i!==points.length-(o.closed?0:1))return
 return {spans,bySample,frame}
}
function trackEdge(mesh,section){
 if(!section)return
 mesh.userData.editorId=section.id
 mesh.userData.wallSection=section.key
 section.meshes.push(mesh)
}
function dropMeshes(items){
 const gone=new Set(items)
 partitions=partitions.filter(m=>!gone.has(m))
 for(const m of gone){
  cutaway(m,false)
  m.removeFromParent()
  if(m.isInstancedMesh)m.dispose()
  else m.geometry.dispose()
  if(!m.userData.state&&!m.userData.wallSection)m.material.dispose()
 }
}
export function patchWalls(data,changed){
 if(changed.length)shellKey=null
 if(!draftWalls)return false
 const plans=[]
 for(const o of changed){
  const old=draftWalls.get(o.id),next=spansFor(o)
  if(!old||!next||next.spans.length!==old.spans.length)return false
  const dirty=new Set()
  for(const [i,section] of old.spans.entries()){
   if(section.signature===next.spans[i].signature)next.spans[i]=section
   else{next.spans[i].serial=section.serial;dirty.add(i)}
  }
  next.bySample=next.bySample.map(span=>next.spans[span.index])
  if(dirty.size)plans.push({o,old,next,dirty})
 }
 // The Editor submits the replacement leaf in the same event.
 if(previewGroup){
  const prior=previewGroup
  prior.visible=false
  queueMicrotask(()=>{if(previewGroup===prior)ghost(null)})
 }
 const removed=[]
 for(const {old,dirty} of plans)for(const i of dirty){
  removed.push(...old.spans[i].meshes)
  for(const id of old.spans[i].openings)openingSides.delete(id)
 }
 openingPaint=paints(data)
 const states=new Map(data.doors.map(d=>[d.id,{...d,tip:d.open?d.swung:d.closed}]))
 for(const [id,leaf] of leaves){
  if(JSON.stringify(leaf.userData.paint)===JSON.stringify(openingPaint.get(leaf.userData.state.opening))&&JSON.stringify(leaf.userData.state)===JSON.stringify(states.get(id)))states.delete(id)
  else{removed.push(leaf);swings.delete(leaf);leaves.delete(id)}
 }
 if(!plans.length&&!removed.length&&!states.size)return true
 selection.changed()
 dropMeshes(removed)
 for(const {o,next,dirty} of plans){
  draftWalls.set(o.id,next);level=storeyGroup(o.y,o.id)
  wall(o,true,data,next,dirty)
 }
 flush()
 for(const {next,dirty} of plans)for(const i of dirty)for(const mesh of next.spans[i].meshes){
  applyReveal(mesh)
  if(mesh.parent.userData.cutaway)cutaway(mesh,true)
 }
 doors([...states.values()])
 dirtyShadows();invalidate()
 return true
}
// The compiler splits contacts at common vertices. Work in the local
// outgoing direction of each arm, independent of path winding and finish.
function wallContacts(objects){
 const nodes=new Map(),ends=new Map()
 for(const o of objects)if(o.kind==='Wall'){
  const arms=[];ends.set(o.id,arms)
  for(const [i,p] of o.points.entries()){
   const q=o.points[i+1]??(o.closed?o.points[0]:null)
   if(!q)continue
   const len=Math.hypot(q.x-p.x,q.y-p.y)
   if(!len)continue
   for(const [a,b] of [[p,q],[q,p]]){
    const k=[o.y,o.rise??10,a.x,a.y].map(n=>Math.round(n*1e7)).join(':')
    if(!nodes.has(k))nodes.set(k,[])
    const arm={x:(b.x-a.x)/len,z:(b.y-a.y)/len,len}
    nodes.get(k).push(arm);arms[i*2+Number(a===q)]=arm
   }
  }
 }
 const dot=(a,b)=>a.x*b.x+a.z*b.z
 for(const arms of nodes.values()){
  if(arms.length===2){
   const [a,b]=arms,d=dot(a,b)
   if(d<-.999999){a.inline=b.inline=true;continue}
   const m=(a.z*b.x-a.x*b.z)/(1-d)
   if(Number.isFinite(m)&&Math.abs(m)*.54<Math.min(a.len,b.len)*.48){
    a.mitre=m;b.mitre=-m
   }
  }else if(arms.length>=3){
   // A junction is a fan of half-width mitres meeting at the node.
   // Each half ends at the bisector of its own adjacent pair, including
   // the two slightly different tangents of a sampled curved host.
   arms.sort((a,b)=>Math.atan2(a.z,a.x)-Math.atan2(b.z,b.x))
   for(const [i,a] of arms.entries()){
    const b=arms[(i+1)%arms.length],m=(a.z*b.x-a.x*b.z)/(1-dot(a,b))
    if(!Number.isFinite(m)||Math.abs(m)*.54>Math.min(a.len,b.len)*.48)continue
    a.split??=[0,0];b.split??=[0,0]
    a.split[0]=m;b.split[1]=-m
   }
  }
 }
 return ends
}
let wallEnds=new Map()

function wall(o,qa,map,plan,dirty,contacts=wallEnds,wallShell=null){
 const arms=contacts.get(o.id)??[]
 const spansPlan=plan??(o.knots||Array.isArray(o.sections)?spansFor(o):null)
 const spansByEdge=spansPlan?.bySample,frame=spansPlan?.frame??framing(o)
 const runs=dirty?wallRuns.get(o.id):[]
 wallRuns.set(o.id,runs)
 let at=0
 o.points.forEach((p,i)=>{
 const q=o.points[i+1]||(o.closed&&o.points[0]);if(!q)return
 const {L,line:piece,r}=segment(p,q,o.y);if(!L)return
 if(dirty&&!dirty.has(plan.bySample[i].index)){at+=L;return}
 edge=plan?.bySample[i]
 const owner=spansByEdge?.[i]
 let section=o.sections?.[owner?.index]
 const front=section?.front==='stone',back=section?.back==='stone',masonry=front||back
 const style=(name,both=false)=>({front:front?name:both?section?.front:null,back:back?name:both?section?.back:null})
 const joinedLeft=!!owner&&spansByEdge[i-1]===owner,joinedRight=!!owner&&spansByEdge[i+1]===owner
 const prevPoint=o.points[i-1],nextPoint=o.points[i+2]??o.points[0]
 const start=arms[2*i],endArm=arms[2*i+1]
 const left=start?.split??start?.mitre??(joinedLeft?-Math.tan((r-Math.atan2(p.y-prevPoint.y,p.x-prevPoint.x))/2):0)
 const right=endArm?.split??endArm?.mitre??(joinedRight?Math.tan((Math.atan2(nextPoint.y-q.y,nextPoint.x-q.x)-r)/2):0)
 // Stations at the actual mitred front/back edge. An inline seam or
 // intermediate sample of a curved span is never a new corner.
 const endAt=(m,sign,start)=>at+(start?0:L)+.5*sign*(Array.isArray(m)?m[(start?sign>0:sign<0)?1:0]:m)
 const bond=[1,-1].flatMap(sign=>[
  left&&!joinedLeft&&!frame[i].ring?endAt(left,sign,true):-1e6,
  right&&!joinedRight&&!frame[i].ring?endAt(right,sign,false):1e6
 ])
 bond.paint=sectionPaint(section)
 const postWidth=m=>Math.max(.55,.01+.54*(Array.isArray(m)?Math.max(...m.map(Math.abs)):Math.abs(m)))
 const lastRun=runs[i-1]
 // Coplanar continuations share trim. Never follow the wall around a turn.
 zone=lastRun&&Math.abs(lastRun.r-r)<1e-6?lastRun.zone:newZone()
 const H=Math.max(1,o.rise??10)
 const spans=wallSections(map,p,q,o.y+H/2,wallShell)
 const skin=t=>spans.find(s=>s.to>=t)?.outer
 outerSkin=skin(L/2)
 const pair=t=>spans.find(s=>s.to>=t)?.sides??null
 runs[i]={p,q,L,pair,zone,r}
 // Timber uses the trim channels only. Keep a continuous grain origin
 // in the first pair even when a room partition splits a beam.
 const timberInfo=(mid,vertical)=>({timber:true,paint:[at+mid,vertical?1:0,bond.paint[2],bond.paint[3]]})
 function line(color,t,h,w,...rest){
  for(let j=0;j<spans.length;j++){
   const s=spans[j]
   const lo=j===0?t-w/2:Math.max(t-w/2,s.from)
   const hi=j===spans.length-1?t+w/2:Math.min(t+w/2,s.to)
   if(hi<=lo)continue
   sides=s.sides;outerSkin=s.outer
   const mid=(lo+hi)/2
   const mitreA=left&&Math.abs(lo)<1e-5?left:0
   const mitreB=right&&Math.abs(hi-L)<1e-5?right:0
   if((mitreA||mitreB)&&rest[3]!=='glass'){
    // A sampled bend is one panel. End planes bisect the turn so the
    // adjoining samples share the same front and back contact edges.
    const [depth,up=0,side=0]=rest
    const split=!side&&(Array.isArray(mitreA)||Array.isArray(mitreB))
    const g=new T.BoxGeometry(hi-lo,h,depth,1,1,split?2:1),pos=g.attributes.position
    for(let k=0;k<pos.count;k++){
     const x=pos.getX(k),z=pos.getZ(k)+side,end=x<0?mitreA:mitreB
     const shift=z*(Array.isArray(end)?end[x*z<0?1:0]:end)
     pos.setX(k,x+Math.max(-L*.48,Math.min(L*.48,shift)))
    }
    g.computeVertexNormals()
    const style=rest[3]==='finish'?paintInfo(section,edge,at+mid,bond):rest[3]==='timber'?timberInfo(mid,h===panel):null
    if(style)panelData(g,style)
    // Meeting mitres have different local X coordinates. Give them one
    // station, one normal and a whole number of texture repeats per ring.
    if(style&&framePart.ring){
     const {normal,karsPaint,karsFinish}=g.attributes
     for(let k=0;k<pos.count;k++){
      const nz=normal.getZ(k)
      if(Math.abs(nz)<.999)continue
      const first=pos.getX(k)<0,t=first?lo:hi
      const turn=first?framePart.startAngle:framePart.endAngle
      const angle=turn*Math.max(0,first?1-2*t/L:2*t/L-1)
      const smooth=Math.max(-.138,Math.min(.138,angle))
      normal.setXYZ(k,nz*Math.sin(smooth),0,nz*Math.cos(smooth))
      const tile=style.timber?5:section?.[nz>0?'front':'back']==='log'?8:10
      const scale=Math.max(1,Math.round(framePart.period/tile))*tile/framePart.period
      const station=(at+t)*scale-pos.getX(k)
      if(style.timber)karsPaint.setX(k,station)
      else karsFinish.setZ(k,station)
     }
    }
    const opts={color,roughness:.87}
    const mesh=new T.Mesh(g,edge?sectionMaterial('bend-'+(style?.timber?'timber':Number(!!style))+'-'+color,opts):new T.MeshStandardMaterial(opts))
    if(style?.timber)mesh.material.userData.detail='timber'
    mesh.position.set(p.x+mid*Math.cos(r)+side*Math.sin(r),o.y+up+h/2,-p.y-mid*Math.sin(r)+side*Math.cos(r))
    mesh.rotation.y=r;mesh.castShadow=mesh.receiveShadow=mesh.userData.arch=true
    tagZone(mesh,zone);trackEdge(mesh,edge);trackPartition(mesh);levels[level].add(mesh)
   }else if(rest[3]==='finish')piece(color,mid,h,hi-lo,rest[0],rest[1],rest[2],'box',paintInfo(section,edge,at+mid,bond))
   else if(rest[3]==='timber')piece(color,mid,h,hi-lo,rest[0],rest[1],rest[2],'box',timberInfo(mid,h===panel))
   else piece(color,mid,h,hi-lo,...rest)
  }
  sides=null
 }
 function timber(color,t,h,width,depth,up=0){
  if(!masonry)return line(color,t,h,width,depth,up,0,'timber')
  const thickness=(depth-1)/2
  line(color,t,h,width,thickness,up,(back?1:-1)*(.5+thickness/2),'timber')
 }
 const base=.5,top=.42,panel=H-base-top
 const framePart=frame[i]
 // Surface-mounted braces use the same timber batch, tint and cutaway as
 // the upright posts. Shear keeps the ends plumb at a post. Clip in wall
 // coordinates so room boundaries cannot move the joint or reset grain.
 function brace(b,face){
  const width=b.right-b.left,frameTint=rgb(b.frameColor)
  // Each strip is clipped to its room, but keeps its local grain origin.
  function strip(x0,x1,y0,y1,thick,depth=.035,grain=0){
   const slope=(y1-y0)/(x1-x0)
   for(const span of spans){
    const lo=Math.max(0,x0,span.from),hi=Math.min(L,x1,span.to)
    if(hi-lo<1e-5)continue
    const mid=(lo+hi)/2,side=face*(.5+depth/2-.006)
    const paint=[grain+(mid-x0)*Math.hypot(1,slope),slope===0?(thick<.4&&x1-x0>.6?0:1):-2,frameTint??bond.paint[2],frameTint??bond.paint[3]]
    sides=span.sides;outerSkin=span.outer
    emit('box',0x563427,p.x+mid*Math.cos(r)+side*Math.sin(r),
     o.y+y0+(mid-x0)*slope,-p.y-mid*Math.sin(r)+side*Math.cos(r),
     hi-lo,thick,depth,r,{timber:true,paint},(hi-lo)*slope)
   }
   sides=null
  }
  const sill=b.kind==='sill',rise=sill?3-b.drop-base:panel
  function stud(x,w){strip(x-w/2,x+w/2,base+rise/2,base+rise/2,rise,.044)}
  if(b.kind==='paired'){
   strip(b.left,b.right,2.94,2.94,.29,.028,at+b.left)
   stud((b.left+b.right)/2,.3)
  }
  if(b.kind==='studs'){
   for(const u of [1/3,2/3])stud(b.left+u*width,.32)
   return
  }
  if(b.kind==='rail'){
   strip(b.left,b.right,2.94,2.94,.29,.032,at+b.left)
   return
  }
  if(b.kind==='pier'){
   stud((b.left+b.right)/2,width)
   return
  }
  if(b.kind==='knee'){
   const h=Math.min(panel*.45,width*.98),topY=base+panel-.24
   stud(b.direction<0?b.right-.16:b.left+.16,.32)
   const a=b.direction<0?topY-h:topY
   const z=b.direction<0?topY:topY-h
   strip(b.left+(b.direction>0?.32:0),b.right-(b.direction<0?.32:0),a,z,.48,.04)
   return
  }
  const inset=sill?b.inset:0,run=width-2*inset
  if(sill){stud(b.left+inset/2,inset);stud(b.right-inset/2,inset)}
  const thick=(sill?.26:.37)*Math.hypot(1,rise/run)
  if(sill&&b.pattern==='apron'){
   stud((b.left+b.right)/2,.23)
   return
  }
  if(sill&&b.pattern==='v'){
   const mid=(b.left+b.right)/2,h=.26*Math.hypot(1,2*rise/run)
   strip(b.left+inset,mid,base+rise-h/2,base+h/2,h)
   strip(mid,b.right-inset,base+h/2,base+rise-h/2,h)
   return
  }
  const curve=b.kind==='curve',steps=curve?6:1
  for(const dir of (sill||b.kind==='cross'?[1,-1]:[b.direction])){
   function y(t){
    const u=dir>0?t:1-t
    return base+thick/2+(rise-thick)*(curve?.24+.76*u+.46*u*(1-u):u)
   }
   let grain=0
   for(let k=0;k<steps;k++){
    const x=b.left+inset+run*k/steps,a=y(k/steps),z=y((k+1)/steps)
    strip(x,x+run/steps,a,z,thick,dir>0?.055:.036,grain)
    grain+=Math.hypot(run/steps,z-a)
   }
  }
 }
 if(!joinedLeft&&!joinedRight){
  for(const b of framePart.braces){
   if(b.front)brace(b,1)
   if(b.back)brace(b,-1)
  }
 }
 let last=0
 function run(a,b){
 if(b<=a)return
 // At square joins the incoming span owns the corner. The outgoing
 // span butts into it. Keep the overlap needed by oblique joins.
 const joins=(before,after)=>before&&after&&Math.abs((q.x-p.x)*(after.y-before.y)-(q.y-p.y)*(after.x-before.x))>.0001
 const prev=o.points[i-1]??(o.closed?o.points.at(-1):null)
 const next=o.points[i+2]??(o.closed?o.points[(i+2)%o.points.length]:null)
 let butt=false
 if(a===0&&!left&&!joinedLeft&&joins(prev,p)){
  const square=Math.abs((q.x-p.x)*(p.x-prev.x)+(q.y-p.y)*(p.y-prev.y))<.00001
  butt=square&&b>.55
  a+=butt?.5:-.5
 }
 if(b===L&&!right&&!joinedRight&&joins(q,next))b+=.5
 if(masonry){
  // Render the bond on the existing solid wall, without overlapping
  // strips at joins. Only the non-masonry side needs applied timber.
  line(o.tint??(qa?0x897e70:0xd6bb90),(a+b)/2,H,b-a,1,0,0,'finish')
  if(front&&back)return
  // Stop reverse-side trim at the inner plane of a returning wall.
  if(!right&&b>L&&next&&((q.x-p.x)*(next.y-q.y)-(q.y-p.y)*(next.x-q.x))*(front?1:-1)>0)b-=1
  if(b<=a)return
 }
 let mid=(a+b)/2,w=b-a
 // Build distinct vertical spans. Coplanar plaster and timber caps
 // shimmer in motion, even with identical depth and shadow settings.
 const lip=butt?Math.min(.02,w/2):0
 timber(0x462b24,mid+lip/2,top,w-lip,1.04,H-top)
 const footStart=(o.openings??[]).some(op=>op.type!=="breach"&&!op.bars&&!op.window&&Math.abs(op.distance-at+op.width/2-a)<.0001)?.095:lip
 const footEnd=(o.openings??[]).some(op=>op.type!=="breach"&&!op.bars&&!op.window&&Math.abs(op.distance-at-op.width/2-b)<.0001)?.095:0
 if(w>footStart+footEnd)timber(0x65402c,mid+(footStart-footEnd)/2,base,w-footStart-footEnd,1.04)
 const layout=frame[i]
 const head=a<=0&&layout.head&&!joinedLeft?Math.min(w,start?.inline?.275:postWidth(left)):0
 const tail=b>=L&&layout.tail&&!joinedRight?Math.min(w,endArm?.inline?.275:postWidth(right)):0
 const cheek=butt?Math.min(.04,w/2):0
 let cursor=a
 function post(lo,hi){
  lo=Math.max(cursor,lo);hi=Math.min(b,hi)
  if(hi-lo<1e-6)return
  fill(lo)
  timber(0x563427,(lo+hi)/2,panel,hi-lo,1.08,base)
  cursor=hi
 }
 function fill(to){
  if(to<=cursor)return
  const width=to-cursor,t=(to+cursor)/2
  if(!masonry)line(o.tint??(qa?0x897e70:0xd6bb90),t,panel,width,1,base,0,"finish")
  if(o.front!=null&&!finishId(section?.front))line(o.front,t,panel,width,.015,base,.507,"finish")
  if(o.back!=null&&!finishId(section?.back))line(o.back,t,panel,width,.015,base,-.507,"finish")
 }
 if(head&&tail&&w<head+tail+.8){
  timber(0x563427,mid+cheek/2,panel,w-cheek,1.08,base)
  return
 }
 if(head)post(a+cheek,a+head)
 for(const [lo,hi] of layout.posts)post(lo,hi)
 if(tail)post(b-tail,b)
 fill(b)
 }
 for(let op of (o.openings||[]).filter(a=>a.distance>=at&&a.distance<at+L).sort((a,b)=>a.distance-b.distance)){
 const t=op.distance-at
 if(op.type==='breach')op={...op,width:cutWidth(o,op,at,L)}
 run(last,t-op.width/2);last=t+op.width/2;outerSkin=skin(t)
 if(op.type==='breach'){
  const g=breachMesh(op,o.y,section)
  if(!g.attributes.position.count){g.dispose();continue}
  sides=pair(t);outerSkin=skin(t)
  panelData(g,paintInfo(section,edge,at+t,bond))
  for(const [first,style] of g.userData.broken)for(let k=first;k<first+3;k++)g.attributes.karsFinish.setXY(k,5,style)
  delete g.userData.broken
  const color=o.tint??(qa?0x897e70:0xd6bb90),opts={color,roughness:.87}
  const mesh=new T.Mesh(g,edge?sectionMaterial('breach-'+color,opts):new T.MeshStandardMaterial(opts))
  mesh.position.set(p.x+t*Math.cos(r),o.y,-p.y-t*Math.sin(r))
  mesh.rotation.y=r;mesh.castShadow=mesh.receiveShadow=mesh.userData.arch=true
  tagZone(mesh,zone);trackEdge(mesh,edge);trackPartition(mesh);levels[level].add(mesh)
  sides=null
  continue
 }
 openingSides.set(op.id,pair(t))
 const sill=op.window?Math.min(3,H):0
 const head=Math.min(H,sill+(op.height??(op.window?4:8)))
 const plaster=qa?0x897e70:0xd6bb90
 const half=op.width/2,height=head-sill
 // Connect plates across openings, leaving the threshold clear for doors.
 const cap=(!front||!back)&&H-head>=top+.01
 const ceiling=cap&&!masonry?H-top:H
 if(cap)timber(0x462b24,t,top,op.width,1.04,H-top)
 if(op.window&&(!front||!back))timber(0x65402c,t,base,op.width,1.04)
 const crownAt=u=>sill+crown(op.width,height,op.arch,u)
 const trim=0x65402c
 // Fit the jambs to the sill and header. A single arch ribbon avoids
 // superimposing rectangular trim strips at every turn.
 const oldSection=section
 const frameStyle=masonry?style('dressed'):null
 function joinery(t,h,width,d,up){
  if(!masonry)return line(trim,t,h,width,d,up)
  section=frameStyle;line(trim,t,h,width,d,up,0,'finish');section=oldSection
 }
 const bottom=sill+(op.window?.09:masonry?-.005:0)
 if(op.window)joinery(t,.18,op.width+.19,1.12,sill-.09)
 if(!op.arch){
   if(head<ceiling)line(plaster,t,ceiling-head,op.width,1,head,0,"finish")
   if(!op.bars)for(const sign of [-1,1])if(head-.09>bottom)joinery(t+sign*half,head-.09-bottom,.19,1.12,bottom)
   if(!op.bars)joinery(t,.18,op.width+.19,1.12,head-.09)
 }else{
   sides=pair(t);outerSkin=skin(t)
   const shape=new T.Shape()
   shape.moveTo(-half,ceiling)
   if(!op.bars){
    const frame=new T.Shape()
    const inset=Math.min(.095,half*.45)
    frame.moveTo(-half-inset,bottom)
    for(let j=0;j<=24;j++){
     const angle=j*Math.PI/24
     frame.lineTo(-(half+inset)*Math.cos(angle),crownAt(-Math.cos(angle))+inset*Math.sin(angle))
    }
    frame.lineTo(half+inset,bottom);frame.lineTo(half-inset,bottom)
    for(let j=24;j>=0;j--){
     const angle=j*Math.PI/24
     frame.lineTo(-(half-inset)*Math.cos(angle),crownAt(-Math.cos(angle))-inset*Math.sin(angle))
    }
    frame.lineTo(-half+inset,bottom)
    const surround=new T.Mesh(new T.ExtrudeGeometry(frame,{depth:1.12,bevelEnabled:false}).translate(0,0,-.56),
      edge?sectionMaterial(masonry?'stone-frame':'frame',{color:trim,roughness:.87}):new T.MeshStandardMaterial({color:trim,roughness:.87}))
    if(masonry){
     const g=surround.geometry,info=paintInfo(frameStyle,edge,at+t,bond)
     panelData(g,info)
    }
    surround.position.set(p.x+t*Math.cos(r),o.y,-p.y-t*Math.sin(r))
    surround.rotation.y=r
    surround.castShadow=surround.receiveShadow=surround.userData.arch=true
    tagZone(surround,zone);trackEdge(surround,edge);trackPartition(surround)
    levels[level].add(surround)
   }
   shape.lineTo(-half,crownAt(-1))
   for(let i=1;i<=24;i++){
     const u=-Math.cos(Math.PI*i/24),x=half*u,y=crownAt(u)
     shape.lineTo(x,y)
   }
   shape.lineTo(half,ceiling)
   const g=new T.ExtrudeGeometry(shape,{depth:1,bevelEnabled:false})
   g.translate(0,0,-.5)
   const info=paintInfo(section,edge,at+t,bond)
   panelData(g,info)
   const arch=new T.Mesh(g,edge?sectionMaterial('arch',{color:plaster}):new T.MeshStandardMaterial({color:plaster}))
   arch.position.set(p.x+t*Math.cos(r),o.y,-p.y-t*Math.sin(r))
   arch.rotation.y=r
   arch.castShadow=arch.receiveShadow=arch.userData.arch=true
   tagZone(arch,zone);trackEdge(arch,edge);trackPartition(arch);sides=null
   levels[level].add(arch)
 }
 // A shallow decorative surround is owned by the same section, room
 // partition and cutaway as the opening. Keep its overrun inside the span.
 const margin=trimMargin(o.openings,op,t,L)
 const trimGeometry=!op.bars&&openingTrim(op,section,sill,head,H,margin)
 if(trimGeometry){
  // Plaster window frames follow their own face's beams unless explicitly painted.
  const paint=rgb(op.colors?.frame)
  const frameTints=['front','back'].map((side,i)=>op.window&&finishId(section?.[side])===0?(paint??bond.paint[i+2]):-2)
  const material=edge?sectionMaterial('joinery-'+[paint,...frameTints].join('/'),{vertexColors:true}):new T.MeshStandardMaterial({vertexColors:true})
  Object.assign(material.userData,{detail:'join',paint,frameTints})
  const frame=new T.Mesh(trimGeometry,material)
  frame.position.set(p.x+t*Math.cos(r),o.y,-p.y-t*Math.sin(r))
  frame.rotation.y=r;frame.userData.arch=true;frame.userData.openingTrim=op.id
  frame.castShadow=frame.receiveShadow=true
  sides=pair(t);outerSkin=skin(t)
  tagZone(frame,zone);trackEdge(frame,edge);trackPartition(frame);levels[level].add(frame)
  sides=null
 }
 if(op.window){
   line(qa?0x897e70:0xd6bb90,t,masonry?sill:sill-base,op.width,1,masonry?0:base,0,"finish")
   if(head-sill>.04&&op.width>.04)line(rgb(op.colors?.glass)??0x8cbfc1,t,head-sill-.04,op.width-.04,.32,sill+.02,0,'glass')

 }
 }
 run(last,L);at+=L;edge=null;zone=0;outerSkin=false
 })
}
// Wall fixtures use the saved mount origin. Cutaways hide the fitting but
// retain its illumination in the same manner as architectural shadows.
import {pool,lampCapacity,draftCasters} from './light-pool.mjs'
const lamps=new T.Group(),emitters=[]
const visibleProp=s=>!levels[s.level].userData.cutaway&&!covered(s.sides,wallStatus)
let ghostBuilding=false
// Keep one material reference per preview program for this scene.
// Releasing the last reference on each click forces a synchronous relink.
const previewPrograms=new Map()
function retirePreview(mat){
 const program=renderer.properties.get(mat).currentProgram
 if(draftWalls&&program&&previewPrograms.size<8&&!previewPrograms.has(program)){
  previewPrograms.set(program,mat)
 }else mat.dispose()
}
function releasePreviews(){
 for(const mat of previewPrograms.values())mat.dispose()
 previewPrograms.clear()
}
const props=propLayer({scene,invalidate,tagZone,retirePreview,editing:()=>!!draftWalls,
 limit:()=>storeyLimit,eye:()=>cam.position.y,
 dirty:()=>{selection.changed();populationVersion++;dirtyShadows()},apply:m=>applyReveal(m,false),visible:visibleProp,
 visibleFire:s=>!s.sides||!wallStatus||s.sides.some(k=>!wallStatus.has(k)||wallStatus.get(k)===2)})
const selection=selectionLayer(scene,cam,()=>levels.flatMap(g=>g.children.filter(m=>m.isMesh&&
 (m.userData.editorId||m.userData.editorIds||m.userData.hosts))).concat(props.targets()),invalidate)
export const moveDraftProps=items=>!!draftWalls&&props.move(items,false)
export const resetDraftProps=()=>props.resetMoves()
export const pickObject=e=>draftWalls?selection.pick(e):null
export const highlightSelection=ids=>selection.select(draftWalls?ids:[])
export function releaseProps(){
 releaseBlocks()
 selection.select([])
 props.clear(false);props.clear(true);releasePreviews()
}
export const lightPoints=()=>emitters.filter(s=>s.key)
export function nativeLights(docs){props.sync(docs)}
let lighting=pool(emitters),packedLights=false
// A flame outside the frustum cannot affect color or cast shadows. The
// point lights still participate, and re-entry uses absolute shader time.
const flameBall=new T.Sphere(),flameFrustum=new T.Frustum(),flameVP=new T.Matrix4()
function visibleFlames(){
 cam.updateMatrixWorld()
 flameFrustum.setFromProjectionMatrix(flameVP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
 for(const fx of props.flames()){
  const mesh=fx.mesh
  if(!mesh.visible)continue
  mesh.updateWorldMatrix(true,false)
  const g=mesh.geometry
  if(!g.boundingSphere)g.computeBoundingSphere()
  flameBall.copy(g.boundingSphere)
  flameBall.radius+=mesh.userData.fireReach
  flameBall.applyMatrix4(mesh.matrixWorld)
  if(flameFrustum.intersectsSphere(flameBall))return true
 }
 return false
}

function lightFrame(now){
 const night=skyLight(sky,sun,demoDarkness??globalThis.canvas?.darknessLevel??0)
 const grim=atmosphere(setting('shaderStyle','core'),sky,sun,night,controls.getDistance())
 horizon(ground,storeyLimit,scene)
 cam.updateMatrixWorld()
 flameFrustum.setFromProjectionMatrix(flameVP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
 tokenEffectsActive=animateTokenEffects(pawns,flameFrustum,now)
 const active=!canvas.parentElement?.hidden
 rainActive=rainFrame(scene,now,night,storeyLimit,controls.target,roofEnabled,levels[2].children)&&active
 mistFrame=weatherFrame(now,night,storeyLimit)&&active
 fireFrame=(props.frame(now)||tokenEffectsActive)&&active
 if(lighting.tick(now,controls.target,s=>s.on!==false&&visibleProp(s)))again=true
 let plain=0
 for(const lamp of lamps.children){
  lamp.intensity=0
  lamp.userData.fireWidth=0
  lamp.userData.beacon=false
  // The two casters sort first when shadows are enabled. Mark the
  // unused tail so empty Build slots cost no additional shading.
  if(packedLights&&!lamp.userData.flame)lamp.distance=sun.castShadow?-1:0
 }
 for(const [i,slot] of lighting.slots.entries()){
  const source=slot.source
  if(!source)continue
  const lamp=source.fixedLamp??lamps.children[packedLights?plain++:i]
  lamp.position.copy(source.position);lamp.color.copy(source.color)
  lamp.userData.low=source.low;lamp.userData.high=source.high
  lamp.distance=source.distance;lamp.intensity=source.intensity*slot.gain;lamp.decay=2
  if(grim&&source.kind==='wick')shapeWick(lamp,source)
  if(source.blaze){
   fireLamp(lamp,source,night,slot.gain)
   if(grim)shapeFire(lamp,source,night,slot.gain)
   // A linked light can have the same radius in both styles. Rebuild
   // its housing shadow on a style change even when range stays fixed.
   if(lamp.castShadow&&(lamp.userData.range!==lamp.distance||lamp.userData.grim!==grim)){
    lamp.userData.range=lamp.distance;lamp.userData.grim=grim
    cachedSun.mark(false);lamp.shadow.needsUpdate=renderer.shadowMap.needsUpdate=true
   }
  }
 }
 lampFloors(lamps.children,controls.target)
}
function shadowLamp(l){
 l.userData.flame=true;l.castShadow=sun.castShadow;l.shadow.autoUpdate=false;l.shadow.needsUpdate=true;l.shadow.mapSize.set(256,256);l.shadow.camera.near=.18
 l.shadow.bias=-.003;l.shadow.normalBias=.12;l.shadow.radius=5.5;l.shadow.intensity=1
}
function playLighting(){
 lighting=pool(emitters)
 let shadowsLeft=2
 for(const slot of lighting.slots){
  const l=new T.PointLight(0,0,0,2)
  const fixed=emitters.length===lighting.slots.length?emitters[lamps.children.length]:null
  if(fixed){fixed.fixedLamp=l;l.position.copy(fixed.position);l.distance=fixed.distance}
  if(fixed?.blaze&&shadowsLeft>0){
   shadowsLeft--
   shadowLamp(l)
  }
  lamps.add(l)
 }
}
let reserveDraft=false
function reserveLights(){
 packedLights=true
 for(let i=0;i<lampCapacity+2;i++){
  const l=new T.PointLight(0,0,0,2)
  if(i>=lampCapacity)shadowLamp(l)
  lamps.add(l)
 }
 draftLighting()
}
function draftLighting(){
 lighting=pool(emitters)
 // Deleting a plain light can bring the source count back under the cap.
 if(draftCasters(emitters,lamps.children.slice(lampCapacity)))dirtyShadows()
}
scene.add(lamps)
function prop(f,map){
 const {center,scale:s,heading:r}=f.mount
 const x=center.x,z=-center.z,y=center.y
 if(f.asset==='Light')sides=inside(map,x,y,-z)??sides
 if(legacyName(f)==='Torch'){
  // Keep the original flame side and the original light key.
  sides=inside(map,x-.58*s*Math.sin(r),y+1.37*s,-z+.58*s*Math.cos(r))??sides
 }
 props.add(f,level,sides,ghostBuilding,emitters,zone)
}
let home,focus,ground
let playMap,prepareUpper=false
let frameBounds
let upperY=Infinity,bands=[],storeyLimit=Infinity
// Index 2 stays reserved for roofs. Each higher storey gets its own
// batch so a flight preview can expose just the floors below the aim.
let pinned=new Map()
function storeyGroup(y,id){
 y=pinned.get(id)??y
 const i=bands.findLastIndex(base=>base<=y+.0005)
 return i<0?0:i===0?1:i+2
}
export function floorLimit(){return storeyLimit}
export function floorAt(y){
 const limit=bands.find(base=>base>y+.0005)??Infinity
 if(limit!==storeyLimit)setLimit(limit)
}
export function setLimit(limit){
 floorFade.y=0
 if(storeyLimit!==limit)dirtyShadows()
 if(storeyLimit!==limit)selection.changed()
 storeyLimit=limit
 maskFloor(false,storeyLimit)
 for(let i=0;i<bands.length;i++){
  const group=levels[i?i+2:1],hide=bands[i]>=storeyLimit
  if(group.userData.cutaway!==hide)cutaway(group,hide)
 }
 for(const pawn of pawns.values())updateLevel(pawn)
 invalidate()
}
let landscapeGrid,landKey,meadowKey
// Only one opposite-mode assembly may be parked. Draw groups contain
// different picking data in Build and visibility data in Play. Never mix them.
let parkedShell,shellKey,structureZones=0
function structureKey(map,editing){
 const {terrain,fixtures,revision,doors,weather,...rest}=map
 if(!map.native)return null
 return JSON.stringify([editing,rest,structuralWeather(weather),fixtures.filter(f=>f.rail),doors?.map(({open,...d})=>d)])
}
function releaseShell(){
 if(!parkedShell)return
 const shell=parkedShell
 parkedShell=null
 for(const mat of shell.sectionMaterials.values())retireArchitecture(mat)
 for(const [,mesh] of shell.nodes){
  if(mesh.isInstancedMesh)mesh.dispose()
  else mesh.geometry.dispose()
  for(const mat of [mesh.material].flat())if(!Object.values(glows).includes(mat))retireArchitecture(mat)
 }
}
function swapShell(next,editing){
 if(!sharedScene||!next||!!draftWalls===editing)return
 const restore=parkedShell?.key===next?parkedShell:null
 if(!restore)releaseShell()
 const movingDoors=new Set(leaves.values())
 const nodes=[]
 if(shellKey){
  for(const [index,g] of levels.entries()){
   cutaway(g,false)
   for(const m of [...g.children]){
    if(m.userData.terrain||m.userData.meadow||movingDoors.has(m))continue
    if(m.userData.roofFaces){finishRoof(m);m.userData.cutaway=false}
    nodes.push([index,m]);g.remove(m)
   }
  }
 }
 parkedShell=shellKey?{key:shellKey,nodes,sectionMaterials,faceSerial,draftWalls,wallRuns,wallEnds,openingSides,
   partitions:partitions.filter(m=>!movingDoors.has(m)),treads,structureZones,
   slabs:surfaces.filter(m=>m.userData.slab)}:null
 if(parkedShell){
  sectionMaterials=new Map();treads=[];wallRuns=new Map();openingSides=new Map();partitions=[]
 }
 return restore
}
function restoreShell(shell,a){
 roofSignature=''
 ;({sectionMaterials,faceSerial,draftWalls,wallRuns,wallEnds,openingSides,partitions,treads,structureZones}=shell)
 for(const [index,m] of shell.nodes)levels[index].add(m)
 surfaces.push(...shell.slabs)
 hasRoof=levels[2].children.length>0
 zoneCount=structureZones
 updatePartitions(null)
 assembleFixtures(a,a.fixtures.filter(f=>!f.rail))
}
export function refreshDraft(map,retain=true,editing=false){
  populationVersion++
  if(!retain)releasePrograms()
  ghost(null)
  const next=structureKey(map,editing)
  const shell=swapShell(next,editing)
  shellKey=null
  for(const m of sectionMaterials.values())retireArchitecture(m)
  sectionMaterials.clear()
  faceHover.value=0;faceSerial=0
  if(!editing)selection.select([])
  selection.changed()
  draftWalls=editing?new Map():null
  const up=!levels[1].userData.cutaway,showRoof=roofEnabled,priorLimit=storeyLimit
  // A same-scene GM mode change reuses the live terrain, road texture
  // and meadow buffers. Never reuse mode-specific picking/visibility data.
  const nextLand=map.terrain?.samples?JSON.stringify([map.terrain,cellarDecks(map).map(o=>o.points)]):null
  const nextMeadow=map.terrain?.meadowSeed!=null?JSON.stringify([map.objects,map.rooms,map.fixtures]):null
  const reuse={decks:new Map(),shell}
  // A deck's holes are part of its geometry even when the slab itself
  // hasn't changed. Only reuse a complete match, never just the id.
  const decks=retain&&!shell?new Map(map.objects.filter(o=>['Floor','Foundation'].includes(o.kind)&&deckIndex(o)>=0)
    .map(o=>[o.id,JSON.stringify(deckParts(map,o))])):new Map()
  for(const group of levels){
    cutaway(group,false)
    for(const child of [...group.children]){
      const id=child.userData.slab,key=decks.get(id)
      if(key&&child.userData.deckStamp===key){
        if(!reuse.decks.has(id))reuse.decks.set(id,[])
        reuse.decks.get(id).push(child);group.remove(child);continue
      }
      if(retain&&nextLand&&nextLand===landKey){
        if(child.userData.terrain){reuse.land=child;group.remove(child);continue}
        if(child.userData.meadow&&nextMeadow&&nextMeadow===meadowKey){
          reuse.grass=child;group.remove(child);continue
        }
      }
      if(child.isInstancedMesh){
        child.dispose()
        if(!Object.values(glows).includes(child.material))retireArchitecture(child.material)
      }else if(child.userData.roofFaces){
        child.geometry.dispose()
        child.material.forEach(retireArchitecture)
      }else if(child.userData.meadow||child.userData.arch||surfaces.includes(child)){
        child.geometry.dispose()
        const mat=child.material
        if(retain&&editing&&(child.userData.terrain||child.userData.meadow)&&renderer.properties.get(mat).currentProgram){
          pendingGround.add(mat)
        }else retireArchitecture(mat)
      }else continue
      group.remove(child)
    }
  }
  for(const leaf of leaves.values()){leaf.removeFromParent();leaf.geometry.dispose()}
  highlightDoor(null);swings.clear();leaves.clear()
  for(const level of levels)level.clear()
  surfaces.length=0
  treads.length=0
  if(landscapeGrid){
    landscapeGrid.removeFromParent()
    landscapeGrid.geometry.dispose()
    landscapeGrid.material.dispose()
    landscapeGrid=null
  }
  landKey=nextLand;meadowKey=nextMeadow
  build(map,false,retain,reuse)
  shellKey=next
  if(retain&&map.undergroundFloors?.length&&(priorLimit===Infinity||bands.includes(priorLimit)))setLimit(priorLimit)
  else floor(retain&&up)
  if(hasRoof)roof(!retain||showRoof)
}
// All dimensions come from the existing compiled step. Keep the picking
// proxy and travel stops independent of the decorative nosing and stringers.
function stairPiece(o,t,i){
 const angle=t.angle??0,run=t.width,span=t.depth
 const c=Math.cos(angle),s=Math.sin(angle),rise=t.y-(o.stairs.steps[i-1]?.y??o.y)
 const stone=o.stairStyle==='stone',height=Math.max(0,t.y-o.y)
 const thick=Math.min(stone ? .17 : .145,height*.62)
 if(!thick)return
 const y=t.y-thick
 const gap=Math.min(.018,run*.04)
 if(stone){
  emit('entry',0x887564,t.x,o.y+(height-thick)/2,-t.z,run,height-thick,span,angle)
  emit('stepStone',0xb4a28c,t.x,y+thick/2,-t.z,run,thick,span,angle)
  return
 }
 emit('stepWood',0x925632,t.x,y+thick/2,-t.z,run-gap*1.6,thick,span,angle)
 // Angle the pair beneath each tread. A vertical bearing seats the foot
 // or a landing. The shear follows the climb without a projecting beam end.
 const offset=span*.36,breadth=Math.min(.32,span*.095)
 const pitch=Math.min(Math.max(0,rise),Math.max(0,y-o.y-.38))
 const depth=Math.min(.38,y-o.y-pitch)
 for(const sign of [-1,1]){
  const x=t.x-sign*s*offset,z=-t.z-sign*c*offset
  emit('beam',0x603719,x,y-(pitch+depth)/2,z,run,depth,breadth,angle,null,pitch)
  // The horizontal seat is housed into the stringer and touches the board.
  if(pitch>.01){
   const seat=pitch*.65,offset=run*.1
   emit('beam',0x603719,x+c*offset,y-seat/2,z-s*offset,run*.43,seat,breadth*.82,angle)
  }
 }
}
function deckParts(a,o){
 return [o,a.objects.flatMap(s=>s.stairs?.slab===o.id?s.stairs.cuts:[]),a.objects.filter(c=>c.kind==="FloorCut"&&c.floorOwner===o.id).map(c=>c.points)]
}
function assemble(a,qa,decks){
 const envelopes=new Map()
 const contacts=wallContacts(a.objects)
 if(!previewGroup)wallEnds=contacts
 for(let o of a.objects){level=storeyGroup(o.y,o.id)
 if(['Floor','Foundation'].includes(o.kind)){
  groundBatch=true
  const parts=deckParts(a,o),cached=decks?.get(o.id)
  if(cached){
   const [,holes,cuts]=parts
   if(o.kind==='Foundation'&&o.depth>0&&o.overhang!=null&&!holes.length&&!cuts.length)coping(o)
   for(const mesh of cached){levels[level].add(mesh);surfaces.push(mesh)}
   decks.delete(o.id)
  }else{
   const start=surfaces.length
   slab(...parts)
   if(!previewGroup&&deckIndex(o)>=0){
    const stamp=JSON.stringify(parts)
    for(let i=start;i<surfaces.length;i++)surfaces[i].userData.deckStamp=stamp
   }
  }
  groundBatch=false
 }
 if(o.kind==='Wall'){
  const plan=draftWalls&&!previewGroup?spansFor(o):null
  if(plan)draftWalls.set(o.id,plan)
  let shell
  if(!previewGroup&&!draftWalls&&level>0){
   const rise=Math.max(1,o.rise??10),key=o.y+':'+rise
   if(!envelopes.has(key))envelopes.set(key,envelope(a.objects,o.y,rise,ceilingTiles))
   shell=envelopes.get(key)
  }
  try{wall(o,qa||a.native,a,plan,null,contacts,shell)}
  finally{outerSkin=false}
 }
 if(draftWalls&&o.kind==='Stairs')buildHost=o.id
 if(o.stairs){zone=newZone();for(const [index,t] of o.stairs.steps.entries()){const h=o.stairs.filled?t.y-o.y:1
   sides=inside(a,t.x,t.y-.05,t.z)
   if(o.stairStyle==='stone'||o.stairStyle==='wood')stairPiece(o,t,index)
   else emit(o.entry?'entry':'box',o.entry?0x998877:0x684029,t.x,t.y-h/2,-t.z,t.width,h,t.depth,t.angle??0)
   sides=null
   treads.push({entryWidth:o.entry&&o.entry.foundationId===o.stairs.slab?t.depth:0,slab:o.stairs.slab,angle:t.angle,center:new V(t.x,t.y-h/2,-t.z),stop:o.stairs.stops[index],level,bounds:new T.Box3().setFromCenterAndSize(new V(t.x,t.y-h/2,-t.z),new V(t.width,h,t.depth))})}}
 else if(o.kind==='Stairs'){let h=0;for(let i=1;i<o.points.length;i++){const {L,line}=segment(o.points[i-1],o.points[i],o.y);for(let j=0;j<L;j+=.75)line(0x684029,j+.375,h+=.5,.73,o.width)}}
 buildHost=null;zone=0
 }
 if(!previewGroup)structureZones=zoneCount
 assembleFixtures(a,a.fixtures)
}
export function patchProps(a,removed,added,lightsChanged){
 if(!draftWalls)return false
 ghost(null)
 if(removed.length){
  const ids=new Set(removed.map(f=>f.id))
  if(lightsChanged)for(let i=emitters.length-1;i>=0;i--)if(ids.has(emitters[i].fixture))emitters.splice(i,1)
  if(removed.some(f=>!f.rail))props.remove(ids)
  for(const id of ids)pinned.delete(id)
 }
 if(a.buildHierarchy?.pins?.length){
  const floors=new Map(a.buildHierarchy.floors.map(f=>[f.id,f.y]))
  const ids=new Set(added.map(f=>f.id))
  for(const [id,key] of a.buildHierarchy.pins)if(ids.has(id)&&Number.isFinite(floors.get(key)))pinned.set(id,floors.get(key))
 }
 const offset=emitters.length
 const railsChanged=removed.some(f=>f.rail)||added.some(f=>f.rail)
 assembleFixtures(a,railsChanged?added.filter(f=>!f.rail):added)
 if(railsChanged){shellKey=null;patchRails(a)}
 if(lightsChanged){
  fireShelter(emitters.slice(offset),[...levels[2].children,...surfaces.filter(m=>m.userData.slab)],y=>undergroundAt(a,y))
  const order=new Map(a.fixtures.map((f,i)=>[f.id,i]))
  emitters.sort((x,y)=>order.get(x.fixture)-order.get(y.fixture))
  if(packedLights)draftLighting()
  else{
   // A move, recolor or range adjustment keeps the same program.
   // Reserve extra slots only for a changed count or shadow layout.
   const slots=Math.min(lampCapacity,emitters.length)
   const casters=slots===emitters.length?Math.min(2,emitters.filter(s=>s.blaze).length):0
   reserveDraft=slots!==lamps.children.length||casters!==lamps.children.filter(l=>l.userData.flame).length
   cachedSun.clear()
   for(const l of lamps.children)l.shadow.dispose()
   lamps.clear()
   if(reserveDraft)reserveLights()
   else playLighting()
   dirtyShadows()
  }
  if(added.some(f=>f.asset!=='Light'))dirtyShadows()
 }
 meadowKey=null
 for(const g of levels)for(const child of g.children)if(child.userData.meadow)child.patchProps?.(removed,added)
 populationVersion++;selection.changed();invalidate()
 return true
}
// Keep one already-linked architectural material per program while the
// GM swaps modes on this scene. Compiling a clone can produce a different
// variant for instancing, textures and the number of shadow lights.
// Keep the program alive until Three has acquired it for the replacement.
// Only rendered terrain and grass qualify. Retire the old masks after one frame.
const pendingGround=new Set()
function releaseGround(){
 for(const mat of pendingGround)mat.dispose()
 pendingGround.clear()
}
const leases=new Map(),retired=new WeakSet()
let sharedScene=false
export function holdPrograms(){sharedScene=true}
export function releasePrograms(){
 releaseGround()
 sharedScene=false;releaseShell();releasePreviews()
 for(const mat of leases.values())mat.dispose()
 leases.clear()
}
function retireArchitecture(mat){
 if(retired.has(mat))return
 if(sharedScene&&mat.isMeshStandardMaterial&&!mat.roadMap&&!mat.paintMap&&leases.size<40){
  const program=renderer.properties.get(mat).currentProgram
  if(program&&!leases.has(program)){
   leases.set(program,mat);retired.add(mat)
   delete mat.onBeforeCompile
   return
  }
 }
 mat.dispose()
}
// Prepare timber when the GM chooses the tool, ahead of the first click.
export function warmRails(){
 if(!draftWalls||sectionMaterials.has('draftRail'))return
 const material=sectionMaterial('draftRail',{color:0x643921,roughness:.87})
 material.userData.detail='timber'
 const sample=new T.InstancedMesh(shapes.box,material,1)
 applyReveal(sample)
 const batch=new T.Group()
 batch.add(sample)
 renderer.compile(batch,cam,scene)
 sample.dispose()
}
// Rebuild the joined rails together, keeping slabs, stairs and furniture.
function patchRails(a){
 partitions=partitions.filter(m=>!m.userData.draftRail)
 for(const g of levels)for(const m of [...g.children])if(m.userData.draftRail){
  cutaway(m,false);m.removeFromParent();m.dispose()
 }
 assembleFixtures(a,a.fixtures.filter(f=>f.rail))
 flush()
 for(const g of levels)for(const m of g.children)if(m.userData.draftRail){
  applyReveal(m)
  if(g.userData.cutaway)cutaway(m,true)
 }
 geometryChanged();dirtyShadows()
}
function assembleFixtures(a,fixtures){
 const supports=new Map(a.objects.map(o=>[o.id,o]))
 for(let f of fixtures){
   if(f.rail){
     if(draftWalls)buildHost=f.id
     for(const {p,q,base,post} of railRuns(a.objects,f,a.fixtures)){
       level=storeyGroup(base,f.id)
       const u=new V(p.x,p.y,-p.z),v=new V(q.x,q.y,-q.z)
       const mid=u.clone().lerp(v,.5),length=u.distanceTo(v)
       if(length<.001)continue
       const axis=v.sub(u).normalize(),ref=Math.abs(axis.y)>.99?new V(0,0,1):new V(0,1,0)
       const lateral=ref.cross(axis).normalize()
       const rotation=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(axis,lateral,axis.clone().cross(lateral)))
       sides=ghostBuilding?null:inside(a,mid.x,base+.05,-mid.z)
       box(0x643921,mid.x,mid.y,mid.z,length,.22,post?.22:.2,rotation,{timber:true,paint:[-1,-1,-1,-1]})
       sides=null
     }
     buildHost=null
   }else if(f.mount){
     const base=legacyName(f)==='Torch'?supports.get(f.host)?.y:f.mount.center.y
     level=storeyGroup(base,f.id)
     let best=Infinity
     for(const {p,q,L,pair} of wallRuns.get(f.host)?.filter(Boolean)??[]){
      const u=(q.x-p.x)/L,v=(q.y-p.y)/L
      const x=f.mount.center.x-p.x,z=f.mount.center.z-p.y
      const t=Math.max(0,Math.min(L,x*u+z*v))
      const d=Math.hypot(x-t*u,z-t*v)
      if(d<best){best=d;sides=pair(t)}
     }
     if(!wallRuns.has(f.host)){const {x,y,z}=f.mount.center;sides=inside(a,x,y+.05,z)}
     partHost=f.id;zone=newZone();prop(f,a);partHost=null;zone=0;sides=null
   }
 }
}
const paintCaches=new WeakMap()
let standalonePaint=false
function soilKey(t){
 const {samples,base,layers,...rest}=t
 return JSON.stringify([rest,layers?.filter(l=>l?.tool!=='Paint')])
}
export function patchPaint(data){
 const mesh=surfaces.find(m=>m.userData.terrain)
 const cache=paintCaches.get(mesh)
 if(!cache||!mesh.parent||!data.terrain)return false
 if(!draftWalls&&(!standalonePaint||ground.samples!==data.terrain.samples||
    ground.base!==data.terrain.base||soilKey(ground)!==soilKey(data.terrain)))return false
 const mat=mesh.material,t=data.terrain,field=paintField(t,cache)
 // Switching between painted and plain soil needs a different shader.
 if(!field||!mat.paintMap)return false
 const changed=updatePaintMap(mat.paintMap,field)
 if(changed&&t.meadowSeed!=null){
  const group=mesh.parent,old=group.children.find(m=>m.userData.meadow)
  const next=meadowMesh(data,true,field,cache.meadow??={},mat.roadMap?.roadMask.value.image??null)
  if(old){
   group.remove(old);old.geometry.dispose()
   if(renderer.properties.get(old.material).currentProgram)pendingGround.add(old.material)
   else old.material.dispose()
  }
  if(next){applyReveal(next);group.add(next)}
 }
 ground=t
 playMap={...playMap,terrain:t}
 landKey=JSON.stringify([t,cellarDecks(data).map(o=>o.points)])
 invalidate()
 return true
}
export function build(a,qa,retainCamera=false,reuse={}){
 releaseBlocks()
 standalonePaint=reuse.paintable===true
 prepareClimate(a)
 prepareWeather(a)
 frameBounds=mapFrame(a)
 playMap=a;prepareUpper=!draftWalls&&!reuse.shell
 pinned=new Map()
 if(draftWalls&&a.buildHierarchy?.pins?.length){
  const floors=new Map(a.buildHierarchy.floors.map(f=>[f.id,f.y]))
  for(const [id,key] of a.buildHierarchy.pins)if(Number.isFinite(floors.get(key)))pinned.set(id,floors.get(key))
  for(const wall of a.objects)if(pinned.has(wall.id))for(const op of wall.openings??[])pinned.set(op.id,pinned.get(wall.id))
 }
 openingPaint=paints(a)
 zoneCount=zone=0
 geometryChanged()
 partitions.length=0;openingSides.clear();wallRuns.clear();sides=null;wallKey=wallStatus=undefined
 upperY=Math.min(...a.objects.filter(o=>o.kind==='Floor'&&o.y>5).map(o=>o.y))
 bands=a.storeys?.length?a.storeys:[upperY]
 upperY=bands[0]
 while(levels.length<bands.length+2){const group=new T.Group();levels.push(group);scene.add(group)}
 cachedSun.clear();for(const l of lamps.children)l.shadow.dispose();lamps.clear();emitters.length=0
 ceilingTiles=draftWalls?null:ceilingGroups(a.objects)
 shadowCeilings(a)
 lightBounds(a)
 ground=a.terrain
 home=!ground?[3,1,0]:a.native?[ground.west+ground.w/2,0,-ground.south-ground.h/2]:qa?[50,0,-50]:[73,1,-60];focus=qa?[26,66,77]:[8,23,34]
 if(a.camera){home=[a.camera.x,a.camera.y,-a.camera.z];focus=[0,Math.sin(pitch(52))*52,Math.cos(pitch(52))*52]}
 level=a.undergroundFloors?.length?storeyGroup(0):0
 if(ground){
 const cache=(draftWalls||standalonePaint)?(paintCaches.get(reuse.land)??{}):undefined
 const field=reuse.land&&reuse.grass?null:paintField(ground,cache)
 let roadPixels=reuse.land?.material.roadMap?.roadMask.value.image??null
 const decks=cellarDecks(a)
 if(reuse.land){levels[level].add(reuse.land);surfaces.push(reuse.land)}else if(ground.samples||field||decks.length){
 const t=ground.samples?ground:{...ground,samples:new Float32Array((ground.w+1)*(ground.h+1))},faces=new Map(t.faces?.map(f=>[f.cell,f]))
 const tri=new T.BufferGeometry(),rock=new T.Color(t.rock??0x858581),earth=new T.Color(0x547260)
 const shades=[rock,new T.Color(0x696e77),new T.Color(0xb8b2a8)]
 let count=t.w*t.h
 for(const rule of faces.values())if(rule.mode==='Cliff'&&rule.profile>0)count+=63
 if(count>1250000)throw Error('Too many detailed cliff cells. Reduce the profiled area.')
 const land=landIndex(t),soil=land>=0?new Uint8Array(count*6):null
 const positions=new Float32Array(count*18),colors=new Float32Array(count*18)
 let index=0
 for(let j=0;j<t.h;j++)for(let i=0;i<t.w;i++){
  const x=t.west+i,z=t.south+j,rule=faces.get(i+','+j)
  const steep=cliff(t,x+.5,z+.5,faces)
  const color=steep?shades[rule?.shade]??rock:earth
  const n=steep&&rule?.profile>0?8:1
  const angle=(rule?.bandAngle??0)*Math.PI/180
  const scale=Math.max(.1,Math.min(200,rule?.bandScale??4))
  function put(u,v){
   const y=profileHeight(t,i,j,u,v,n>1?rule.profile:0)
   const band=steep&&rule?1+.13*Math.sin(6.283185*(y+((x+u)*Math.cos(angle)+(z+v)*Math.sin(angle))*.35)/scale):1
   if(soil)soil[index/3]=steep?0:1
   positions[index]=x+u;colors[index++]=color.r*band
   positions[index]=y;colors[index++]=color.g*band
   positions[index]=-z-v;colors[index++]=color.b*band
  }
  for(let r=0;r<n;r++)for(let col=0;col<n;col++){
   const a=col/n,b=(col+1)/n,c=r/n,d=(r+1)/n
   put(a,c);put(b,c);put(b,d)
   put(a,c);put(b,d);put(a,d)
  }
 }
 tri.setAttribute('position',new T.BufferAttribute(positions.subarray(0,index),3))
 tri.setAttribute('color',new T.BufferAttribute(colors.subarray(0,index),3))
 if(soil)tri.setAttribute('karsSoil',new T.BufferAttribute(soil.subarray(0,index/3),1))
 if(decks.length)excavate(tri,decks)
 tri.computeVertexNormals()
 const mesh=new T.Mesh(tri,new T.MeshStandardMaterial({vertexColors:true,flatShading:true}))
 mesh.castShadow=mesh.receiveShadow=true
 if(soil){
  Object.assign(mesh.material.userData,{land,paint:t.surfaceColor,biome:t.biome})
  if(cache)paintCaches.set(mesh,cache)
  mesh.material.paintMap=paintMap(t,field,mesh.material)
  mesh.material.roadMap=roadMap(t,mesh.material)
  roadPixels=mesh.material.roadMap?.roadMask.value.image??null
 }
 // Shade expensive terrain after nearer opaque objects.
 mesh.renderOrder=1
 mesh.userData.terrain=true
 indexTerrain(mesh)
 levels[level].add(mesh);surfaces.push(mesh)
 }else emit(landIndex(ground)>=0?'soil'+landIndex(ground):'plainEarth',0x273e41,ground.west+ground.w/2,-.5,-ground.south-ground.h/2,ground.w,1,ground.h)
 const grass=reuse.grass??meadowMesh(a,true,field,undefined,roadPixels)
 if(grass)levels[level].add(grass)
 if(qa){
 const t=a.terrain,g=new T.PlaneGeometry(t.w,t.h,t.w,t.h);g.rotateX(-Math.PI/2)
 const v=g.attributes.position;for(let i=0;i<v.count;i++)v.setY(i,t.heights[(t.h-Math.floor(i/(t.w+1)))*(t.w+1)+i%(t.w+1)])
 g.computeVertexNormals();g.translate(t.w/2+t.west,0,-t.h/2-t.south);scene.add(new T.Mesh(g,new T.MeshStandardMaterial({color:0x597367})))

 }
 if(!a.native){const grid=new T.GridHelper(300,60,0x8aaba2,0xa4b9af);grid.position.set(75,.025,-60);grid.material.transparent=true;grid.material.opacity=.19;scene.add(grid);landscapeGrid=grid}
 }
 if(!retainCamera)props.clear(false)
 props.beginReuse()
 try{if(reuse.shell)restoreShell(reuse.shell,a);else assemble(a,qa,reuse.decks)}finally{props.endReuse()}
 // On a local handoff keep the Play light layout until an edit
 // actually needs a different shader variant.
 if(!draftWalls)reserveDraft=false
 const full=globalThis.game?.user?.isGM&&emitters.length<=lampCapacity&&emitters.filter(s=>s.blaze).length>=2
 if(full||draftWalls&&(!sharedScene||reserveDraft))reserveLights()
 else{packedLights=false;playLighting()}
 if(!reuse.shell)roofParts(a.objects)
 fireShelter(emitters,[...levels[2].children,...surfaces.filter(m=>m.userData.slab)],y=>undergroundAt(a,y))
 roof(true)
 flush();for(const group of levels)group.traverse(applyReveal);floor(false);if(!retainCamera)reset()
}
export function upstairs(y){return y>=upperY-.0005}
function updateLevel(p){
 const q=p.position
 p.visible=q.y<storeyLimit-.0005||!!playMap&&!draftWalls&&openSky(playMap,{x:q.x,y:q.y,z:-q.z},storeyLimit)
}
export function updateFog(){
 refreshFog(scene,setting('fogSoftness',2.5))
 maskFloor(false,storeyLimit);invalidate()
}
export function exploration(source,states){
 populationVersion++
 horizon(null,0,scene)
 scene.background.setHex(hasUnderground(source)?0x10121a:0x12212a)
 updatePartitions(hasUnderground(source)?new Map(states).set(null,0):source?states:null)
 shroud(scene,source,states,setting('fogSoftness',2.5))
 maskFloor(false,storeyLimit);invalidate()
}
export function floor(up){setLimit(up?Infinity:upperY)}
export function reset(){controls.target.set(...home);cam.position.copy(controls.target).add(new V(...focus));controls.update()}
// The tabletop cylinder is narrower than its gameplay space. Never use
// miniature dimensions for rules distance, adjacency or melee reach.
import {miniDiameter,structuralWeather} from './scene.mjs'
export {miniDiameter}
const pawns=new Map(),flights=new Map()
export function holdFlight(id,allowed,speed){
 const pawn=pawns.get(id)
 if(!pawn||!allowed())return
 const {x,y,z}=pawn.position
 flights.set(id,{allowed,track:transit({x,y,z:-z},speed),selected:pawn.children[3].visible})
}
export function releaseFlight(id){
 if(id)flights.delete(id)
 else flights.clear()
 invalidate()
}
export function flySegment(id,points){
 flights.get(id)?.track.append(points,performance.now())
 invalidate()
}
export function inFlight(id){return !!pilot(id)}
export function landed(id){return flights.get(id)?.track.done(performance.now())??true}
function pilot(id){
 const f=flights.get(id)
 if(!f||f.allowed())return f
 flights.delete(id)
 return null
}
// Presentation only. A travelled displacement overrides any stationary
// turn before the new position is drawn. Never use planned endpoints.
const rotating=new Map()
function applyYaw(p,yaw){
 p.userData.facingYaw=yaw
 const figure=p.children.find(o=>o.userData.figure)
 if(figure)figure.rotation.y=yaw+figure.userData.offsetYaw
}
function faceMotion(p,dx,dz){
 if(!p.visible||p.userData.team===3||Math.abs(dx)+Math.abs(dz)<1e-6)return
 steer(p,Math.atan2(dx,dz),true)
}
export function faceTarget(a,b){
 const p=pawns.get(a),q=pawns.get(b)
 if(!p||!q||!p.visible||!q.visible||p.userData.team===3||q.userData.team===3||!point(a)||!point(b))return false
 const dx=q.position.x-p.position.x,dz=q.position.z-p.position.z
 if(Math.hypot(dx,dz)<.0001)return false
 steer(p,Math.atan2(dx,dz),false)
 return true
}
function steer(p,goal,travel){
 const prior=rotating.get(p)
 if(prior?.travel===travel&&Math.cos(goal-prior.goal)>1-1e-8)return
 const from=p.userData.facingYaw??p.userData.nativeYaw??0
 const delta=goal-from,angle=Math.atan2(Math.sin(delta),Math.cos(delta))
 if(Math.abs(angle)<1e-6){rotating.delete(p);return}
 const duration=travel?100+80*Math.abs(angle)/Math.PI:Math.max(100,Math.abs(angle)*1000/Math.PI)
 // A curved path supplies a new tangent before every draw. Advance from
 // the previous rendered sample even if several updates shared a frame.
 const now=performance.now()
 const start=travel&&prior?.travel?Math.max(prior.last,now-50):now
 rotating.set(p,{from,angle,goal,travel,start,last:start,duration})
 invalidate()
}
function rotateFigures(now){
 for(const [p,t] of rotating){
  if(!p.visible||pawns.get(p.userData.id)!==p||p.userData.team===3){rotating.delete(p);continue}
  const u=Math.max(0,Math.min(1,(now-t.start)/t.duration))
  t.last=now
  const progress=t.travel?u*(2-u):u*u*(3-2*u)
  applyYaw(p,t.from+t.angle*progress)
  dirtyTokenShadows(u<1)
  if(u>=1)rotating.delete(p)
  else again=true
 }
}
function animateFlights(now){
 for(const [id,f] of flights){
  const p=pawns.get(id)
  if(!p)continue
  if(!pilot(id)){p.visible=false;continue}
  const q=f.track.sample(now)
  faceMotion(p,q.x-p.position.x,-q.z-p.position.z)
  p.position.set(q.x,q.y,-q.z);p.visible=true
  p.children[3].visible=f.selected
  if(turnId===id){turnMarker.position.copy(p.position);turnMarker.position.y+=.14}
  if(!f.track.done(now)){motion();dirtyTokenShadows(true);again=true}
 }
}
// Retain the public helpers for integrations. Selection and targeting use their own cues.
export function teamColor(){return '#e6dfc8'}
export function teamBases(){}
const reveals=new Map()
function revealPawns(now){
 for(const [pawn,start] of reveals){
  const progress=start==null?0:Math.min(1,Math.max(0,(now-start)/1000))
  const alpha=progress*progress*(3-2*progress)
  for(const part of pawn.children.slice(0,3)){
   part.material.transparent=progress<1
   part.material.opacity=alpha
  }
  // The GLB is shared between instances, so fade a private group by
  // substituting per-instance materials only during this transition.
  const model=pawn.children.find(m=>m.userData.figure)
  model?.traverse(m=>{
   if(!m.isMesh)return
   if(m.userData.tokenEffect){m.material.uniforms.fade.value=alpha;return}
   if(progress<1){
    if(!m.userData.normal){
     m.userData.normal=m.material;m.material=figureFinish(m.material.clone(),true);m.material.transparent=true
    }
    m.material.opacity=alpha
   }else if(m.userData.normal){
    m.material.dispose();m.material=m.userData.normal;delete m.userData.normal
   }
  })
  if(progress>=1||!pawn.parent)reveals.delete(pawn)
  else again=true
 }
}
// A remote seat may be a few frames ahead of the owner on an interrupted
// move. Return along the old segment to the turn before catching up.
// This temporary display state never feeds game geometry or exploration.
const turning=new Map()
export function redirectPose(id,p){
 const pawn=pawns.get(id)
 if(!pawn?.visible)return
 const pivot=new V(p.x,p.y,-p.z)
 if(pawn.position.distanceTo(pivot)<.05)return
 turning.set(id,{pawn,start:pawn.position.clone(),pivot,goal:pivot.clone(),time:performance.now()})
 invalidate()
}
function settleTurns(now){
 for(const [id,t] of turning){
  if(pawns.get(id)!==t.pawn||pilot(id)){turning.delete(id);continue}
  const fraction=Math.min(1,(now-t.time)/140)
  if(fraction<.5)t.pawn.position.lerpVectors(t.start,t.pivot,fraction*2)
  else{
   faceMotion(t.pawn,t.goal.x-t.pivot.x,t.goal.z-t.pivot.z)
   t.pawn.position.lerpVectors(t.pivot,t.goal,fraction*2-1)
  }
  updateLevel(t.pawn);dirtyTokenShadows(true)
  if(fraction>=1)turning.delete(id)
  else again=true
 }
}
// Preserve dressed GM miniatures off-scene while building. Returning to
// Play still reconciles every id, model, pose and permission before painting.
const parked=new Map()
export function dropParked(){if(parked.size)sync(new Map(),new Set())}
export function parkPawns(){
 for(const [id,p] of pawns){
  p.removeFromParent();reveals.delete(p);rotating.delete(p);parked.set(id,p)
 }
 pawns.clear()
}
export function sync(list,selected){
 if(parked.size){
  for(const [id,p] of parked){pawns.set(id,p);scene.add(p)}
  parked.clear()
 }
 invalidate()
 for(let [id,p] of pawns)if(!list.has(id)&&!pilot(id)){
  dirtyTokenShadows(false);scene.remove(p)
  release(p);p.children.forEach(m=>m.material.dispose());p.children[3].geometry.dispose()
  pawns.delete(id);populationVersion++
 }
 for(let [id,t] of list){
 const small=!!t.small,figureHeight=(t.height||5)*(small?2/3:1)
 let p=pawns.get(id)
 if(p&&(p.userData.small!==small||p.userData.height!==t.height||p.userData.diameter!==t.diameter)){
   reveals.delete(p);rotating.delete(p);dirtyTokenShadows(false)
   p.removeFromParent();release(p);p.children.forEach(m=>m.material.dispose());p.children[3].geometry.dispose()
   p=null
 }
 if(!p){
 p=new T.Group();Object.assign(p.userData,{small,figureHeight,height:t.height,diameter:t.diameter});const d=miniDiameter(t),h=figureHeight
 for(let [w,b,y,c] of [[d,h*.06,h*.03,0x1c2025],[d,h*.04,h*.08,0xf4bf69],[d,h*.9,h*.55,0xe6dfc8]]){
 let m=new T.Mesh(shapes.cyl,figureFinish(new T.MeshStandardMaterial({color:c}),true));m.scale.set(w,b,w);m.position.y=y;m.castShadow=m.receiveShadow=true;m.userData.id=id;p.add(m)}
 let ring=new T.Mesh(new T.TorusGeometry(d*.59,d*.035,8,48),new T.MeshBasicMaterial({color:0xffeeb0}));ring.rotation.x=Math.PI/2;ring.position.y=.12;p.add(ring)
 populationVersion++;scene.add(p);pawns.set(id,p);if(t.fade)reveals.set(p,null)}
 p.userData.ghost=!!t.ghost
 if(p.userData.team!==t.team||!p.userData.ready){
   p.userData.id=id
   p.userData.team=t.team
   p.children[2].material.color.set(teamColor(t.team))
 }
 if(p.position.x!==t.point.x||p.position.y!==t.point.y||p.position.z!==-t.point.z||!p.userData.ready){
   if(p.userData.ready)motion()
   dirtyTokenShadows(p.userData.ready)
 }
 const nativeYaw=-T.MathUtils.degToRad(t.rotation||0)
 const resetYaw=p.userData.nativeYaw!==nativeYaw||(p.userData.savedYaw!=null&&!t.heading)
 if(resetYaw&&p.userData.ready){
  applyYaw(p,nativeYaw)
  dirtyTokenShadows(false);invalidate()
 }
 if(resetYaw||t.team===3){
  rotating.delete(p);p.userData.facingYaw=undefined;p.userData.nativeYaw=nativeYaw
 }
 if(t.team!==3&&t.heading){
  if(!p.userData.ready||p.userData.teamWasUnknown)applyYaw(p,t.heading.yaw)
  else if(t.heading.attack&&p.userData.savedYaw!==t.heading.yaw&&!pilot(id))steer(p,t.heading.yaw,false)
 }
 p.userData.teamWasUnknown=t.team===3
 if(p.userData.ready&&!pilot(id)&&!turning.has(id)){
  const dx=t.point.x-p.position.x,dz=-t.point.z-p.position.z
  // The last displayed delta may span several bends on a slow receiver.
  // Use the committed tangent only once the actual endpoint is displayed.
  if(t.reached&&t.heading&&t.team!==3&&(Math.abs(dx)+Math.abs(dz)>1e-6||p.userData.savedYaw!==t.heading.yaw))steer(p,t.heading.yaw,true)
  else faceMotion(p,dx,dz)
 }
 p.userData.savedYaw=t.heading?.yaw
 dress(p,small?{...t,height:figureHeight}:t,()=>{prepareDrag=true;populationVersion++;dirtyTokenShadows(false);invalidate()})
 p.userData.ready=true
 if(!pilot(id))(turning.get(id)?.goal??p.position).set(t.point.x,t.point.y,-t.point.z)
 updateLevel(p);p.children[3].visible=selected instanceof Set?selected.has(id):id===selected
 }}
let highlighted
export function highlight(id){
 if(id===highlighted)return
 for(const token of [highlighted,id]){
   const body=pawns.get(token)?.children[2]
   if(body)body.material.emissive.set(token===id?0x716037:0)
 }
 highlighted=id
 invalidate()
}
export function point(id){
  const pawn=pawns.get(id)
  const mesh=pawn??leaves.get(id)
  if(!mesh||!mesh.visible||!mesh.parent.visible||mesh.parent.userData.cutaway)return null
  const q=mesh.position.clone()
  if(pawn)q.y+=pawn.userData.figureHeight*.8
  return project(q.x,q.y,-q.z)
}
export function projectLight(x,y,z){
  const p=new V(x,y,-z).project(cam)
  return [(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2,p.z]
}
// Only the pinned HUD needs the low point of the projected sole and bevel.
const baseClip=new T.Matrix4()
export function baseBottom(pawn,bottom){
 const base=pawn.children[0],indices=base.geometry.userData.lowerEdge
 if(!indices||!base.visible)return bottom
 base.updateWorldMatrix(true,false)
 const m=baseClip.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(base.matrixWorld).elements
 const pos=base.geometry.attributes.position
 let low=bottom
 for(const i of indices){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
  const w=m[3]*x+m[7]*y+m[11]*z+m[15]
  if(w>cam.near)low=Math.max(low,(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/w)*innerHeight/2)
 }
 return low
}
export function project(x,y,z){
  const q=new V(x,y,-z).project(cam)
  return [(q.x+1)*innerWidth/2,(1-q.y)*innerHeight/2]
}
export function pick(e,drop=false,only=null){
 const ray=new T.Raycaster()
 ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
 const first=ray.intersectObjects((only?[pawns.get(only)]:[...pawns.values()]).filter(p=>p?.visible),true).find(h=>
  h.object.userData.id&&(!drop||h.object.visible&&h.object.material.visible!==false&&h.object.material.opacity>0))
 if(!first)return
 // Test the real deck triangles only up to the pawn hit. This includes
 // foundations and non-walkable slabs but leaves stair cuts open.
 ray.far=first.distance-.001
 if(opaqueFog(ray)||surfaces.some(m=>m.userData.slab!=null&&m.visible&&
    m.parent.visible&&!m.parent.userData.cutaway&&ray.intersectObject(m,false).length))return
 if(drop){
  // Never drop onto the hidden fallback cylinder, through fog, or on
  // another pawn behind a solid wall. The focused body cuts its own hole.
  if(first.object.userData.id!==observed&&(!clearClick(ray,first)||ray.intersectObjects([...leaves.values()].filter(m=>m.visible&&m.parent.visible&&!m.parent.userData.cutaway),false).length))return
 }
 return first.object.userData.id
}
export function center(id){if(!pawns.has(id))return;const delta=pawns.get(id).position.clone().sub(controls.target);cam.position.add(delta);controls.target.add(delta);controls.update();invalidate()}
const overlays=new Set(),preDraw=new Set()
export function beforeDraw(handler){preDraw.add(handler);return ()=>preDraw.delete(handler)}
export function onOverlay(draw){overlays.add(draw);return ()=>overlays.delete(draw)}
let prepareDrag=false
// Submit the hidden floor once behind the initial loading curtain. A zero-area
// scissor keeps it out of the framebuffer while using the real display shaders.
function primeUpper(){
 prepareUpper=false
 const hidden=levels.filter((g,i)=>i!==2&&g.userData.cutaway)
 if(!hidden.length)return
 const restore=[],show=m=>{if(!m.visible){restore.push(m);m.visible=true}}
 const box=renderer.getScissor(new T.Vector4()),test=renderer.getScissorTest()
 try{
  for(const group of hidden)cutaway(group,false)
  for(const p of pawns.values())show(p)
  props.exposeUpper(show)
  renderer.setScissorTest(true);renderer.setScissor(0,0,0,0)
  renderer.render(scene,cam)
 }finally{
  renderer.setScissor(box);renderer.setScissorTest(test)
  for(const m of restore)m.visible=false
  for(const group of hidden)cutaway(group,true)
 }
}
// A low camera may see the underside without selecting the next level.
// Only restore structural meshes for the color pass. Keep discovery masks,
// shadow passes, raycasts, door controls and pawn selection on the active floor.
const skinRestore=[]
function showOverhead(){
 const under=cam.position.y+cam.near<storeyLimit
 if(draftWalls||!Number.isFinite(storeyLimit)||!under&&!overheadRooms.size)return
 for(let i=0;i<bands.length;i++){
  const group=levels[i?i+2:1]
  if(!group.userData.cutaway)continue
  for(const m of group.children){
   if(!m.visible||!original.has(m))continue
   const {slab,soffit,overhead,eave}=m.userData
   if(!(overhead&&(under||overheadRooms.has(eave))||
        soffit>cam.position.y+cam.near&&(under||overheadRooms.has(ceilingTiles?.get(slab)??slab))))continue
   skinRestore.push(m,m.material)
   m.material=original.get(m)
  }
 }
}
// Seed the existing camera depth buffer without rearranging any color
// draws. No additional target or texture. Never participate in picking,
// shadows, a floor transition or a miniature cutaway.
const coversByPart=new WeakMap(),coversNow=[]
function deckPrepass(m){
 const cached=coversByPart.get(m)
 if(cached)return cached.material
 const deckDepth=new T.MeshBasicMaterial({colorWrite:false})
 deckDepth.onBeforeCompile=shader=>liftDeck(shader,m.material.userData.deckTop)
 m.geometry.addEventListener('dispose',()=>deckDepth.dispose())
 return deckDepth
}
const capDepth=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide})
const wallDepth=new T.MeshBasicMaterial({colorWrite:false})
// Pack the exact same unit boxes, with the same instance transforms,
// across materials. Rebuild only when a partition or a cutaway changes.
let blockDepth
const groupsDepth=[],identityDepth=new T.Matrix4()
function releaseBlocks(){
 groupsDepth.length=0
 blockDepth?.dispose()
 blockDepth=null
}
function fillBlocks(){
 let index=0,count=0,changed=false
 for(const group of levels)if(group.visible)for(const m of group.children){
  if(!m.userData.blockDepth||!m.visible||!m.count||original.has(m)||!m.material.visible||
     !m.material.depthWrite||m.material.transparent||m.material.side!==T.FrontSide)continue
  m.updateWorldMatrix(true,false)
  if(!identityDepth.equals(m.matrixWorld))continue
  const attr=m.instanceMatrix
  if(groupsDepth[index]!==attr||groupsDepth[index+1]!==attr.version||groupsDepth[index+2]!==m.count){
   groupsDepth[index]=attr;groupsDepth[index+1]=attr.version;groupsDepth[index+2]=m.count
   changed=true
  }
  index+=3;count+=m.count
 }
 if(index!==groupsDepth.length){changed=true;groupsDepth.length=index}
 if(!count)return
 if(!blockDepth||blockDepth.instanceMatrix.count<count){
  blockDepth?.dispose()
  blockDepth=new T.InstancedMesh(cube,wallDepth,2**Math.ceil(Math.log2(count)))
  blockDepth.frustumCulled=false;blockDepth.renderOrder=-40
  changed=true
 }
 if(changed){
  let pos=0
  for(let i=0;i<index;i+=3){
   const n=16*groupsDepth[i+2]
   blockDepth.instanceMatrix.array.set(groupsDepth[i].array.subarray(0,n),pos)
   pos+=n
  }
  blockDepth.instanceMatrix.needsUpdate=true
  blockDepth.count=count
 }
 coversNow.push(blockDepth);scene.add(blockDepth)
}
function depthFirst(){
 if(draftWalls||floorFade.y>0||miniRect.z>0||tiles.value>0||!hasRoof)return
 const add=(m,mat)=>{
  let part=coversByPart.get(m)
  if(!part){
   part=new T.Mesh(m.geometry,mat)
   part.matrixAutoUpdate=false
   part.renderOrder=-40
   coversByPart.set(m,part)
  }
  m.updateWorldMatrix(true,false)
  part.matrix.copy(m.matrixWorld)
  coversNow.push(part);scene.add(part)
 }
 for(const m of levels[2].children){
  if(!m.userData.roofFaces||!levels[2].visible||!m.visible||original.has(m)||fadingRoofs.has(m))continue
  if(!m.material.every(mat=>mat.visible&&mat.opacity===1&&mat.depthWrite))continue
  add(m,capDepth)
 }
 fillBlocks()
 for(const m of surfaces){
  if(!m.userData.slab||!m.parent?.visible||!m.visible||original.has(m)||!m.material.visible||!m.material.depthWrite)continue
  if(m.userData.y>0)add(m,m.material.userData.deck==null?wallDepth:deckPrepass(m))
 }
}
export function render(){
 const before=performance.now()
 const revealingRooms=tickRooms(before)
 if(revealingRooms)again=true
 animateFlights(before);settleTurns(before);rotateFigures(before);revealPawns(before);stepCamera();controls.update()
 if(!draftWalls&&containOrbit(frameBounds,controls.target,cam.position,controls.getDistance()))cam.updateMatrixWorld()
 clearFoundation();ceiling();fadeRoofs(performance.now());swingFrame(performance.now());reprojectDoor()
 for(const handler of preDraw)handler()
 lightFrame(before)
 if(prepareDrag){prepareDrag=false;preparePreviews(renderer,scene,cam,pawns)}
 uploadFog(renderer)
 projectAreas(renderer,scene)
 projectLamps(renderer,scene,lamps.children,setting('shaderStyle','core')==='grim')
 const restore=prepareBuffer()
 updateReveal()
 let targeted=false
 for(const pawn of pawns.values()){
  if(pawn.userData.edge!=null&&!pawn.children[2].visible)targeted=true
  if(pawn.children[2].visible&&pawn.userData.edge!=null)fallbackEdge(pawn,pawn.userData.edge)
  else if(pawn.userData.outline)pawn.userData.outline.visible=false
 }
 try{
 if(simpleTokens&&renderer.shadowMap.enabled)tokenContacts.prepare(pawns,renderer.shadowMap.needsUpdate)
 cachedSun.draw(scene,cam,pawns,leaves,lamps)
 if(prepareUpper&&painted&&!localSwap&&populated())primeUpper()
 if(draftWalls)selection.paint()
 // Keep shadow-only shells for shadow refreshes. Neither color nor depth
 // receives these materials, so skip their ordinary draws on cached frames.
 const skip=!renderer.shadowMap.enabled||(!renderer.shadowMap.autoUpdate&&!renderer.shadowMap.needsUpdate)
 if(skip)for(const mask of masks.values())mask.visible=false
 try{prepareVeils(pawns);showOverhead();depthFirst();renderer.render(scene,cam)}
 finally{
  for(const part of coversNow)scene.remove(part)
  coversNow.length=0
  restoreVeils()
  for(let i=0;i<skinRestore.length;i+=2)skinRestore[i].material=skinRestore[i+1]
  skinRestore.length=0
  if(skip)for(const mask of masks.values())mask.visible=true
 }
 }finally{tokenContacts.restore()}
 glow(renderer,cam,setting('shaderStyle','core')==='grim',controls.getDistance())
 releaseGround()
 if(targeted)figureEdges(renderer,cam,pawns)
 else clearEdges()
 displayFrames++
 // Retain the matching blur until the first reduced frame has been drawn.
 if(reduced&&entering)clearTransition()
 if(restore)easeDetail(false)
 const drawn=performance.now()
 roomFrameDrawn(before,drawn)
 for(const [pawn,start] of reveals)if(start==null)reveals.set(pawn,drawn)
 for(const draw of overlays)draw()
 if(painted&&!revealingRooms)completedFrame()
 return renderer.info.render
}

function treadHit(ray,t,hit){
 if(!t.angle)return ray.intersectBox(t.bounds,hit)
 const axis=new V(0,1,0),local=ray.clone()
 local.origin.sub(t.center).applyAxisAngle(axis,-t.angle).add(t.center)
 local.direction.applyAxisAngle(axis,-t.angle)
 if(!local.intersectBox(t.bounds,hit))return false
 hit.sub(t.center).applyAxisAngle(axis,t.angle).add(t.center)
 return true
}
export function walkPoint(e,y,options){return groundPoint(e,y,true,options)}
export function groundPoint(e,y,walking=false,{preferStairs=e.shiftKey,radius=0}={}){
  const p=hitPoint(e,y,walking,preferStairs,radius)
  return p&&known(p)?p:null
}
function hitPoint(e,y,walking,preferStairs,radius){
  const ray=new T.Raycaster()
  ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
  const hits=ray.intersectObjects(surfaces.filter(m=>!m.parent.userData.cutaway&&(!walking||!m.userData.noWalk)),false).filter(h=>h.object.userData.terrain||h.face.normal.y>.99)
  const surface=hits[0]
  if(walking){
    const hit=new V()
    let distance=Infinity,step,nearest=9,snap
    for(const tread of treads){
      if(levels[tread.level].userData.cutaway||!treadHit(ray.ray,tread,hit))continue
      const d=hit.distanceTo(ray.ray.origin)
      if(!preferStairs&&d>=distance)continue
      if(hits.some(h=>h.distance<d-.001&&(!preferStairs||!tread.slab||h.object.userData.slab!==tread.slab)))continue
      let stop=tread.stop
      if(tread.entryWidth){
       // Keep the selected tread height and the transverse position of the click.
       const x=-Math.sin(tread.angle),z=Math.cos(tread.angle)
       const margin=Math.max(0,tread.entryWidth/2-radius)
       const offset=T.MathUtils.clamp((hit.x-stop.x)*x+(-hit.z-stop.z)*z,-margin,margin)
       stop={x:stop.x+x*offset,y:stop.y,z:stop.z+z*offset}
      }
      if(preferStairs){
       // Overlapping tread boxes can hide the center of the preceding
       // step. Resolve near-center clicks in CSS pixels, independent of DPR.
       const p=stop,[x,y]=project(p.x,p.y,p.z)
       const delta=Math.hypot(e.clientX-x,e.clientY-y)
       if(delta<nearest){nearest=delta;snap=p}
      }
      if(d<distance){distance=d;step=stop}
    }
    if(snap)return snap
    if(step)return step
  }
  if(surface)return {x:surface.point.x,y:surface.object.userData.y??surface.point.y,z:-surface.point.z}
  const p=ray.ray.intersectPlane(new T.Plane(new V(0,1,0),0),new V())
  return ground&&!ground.samples&&storeyLimit>0&&!surfaces.some(m=>m.userData.terrain)&&p&&p.x>=ground.west&&p.x<=ground.west+ground.w&&-p.z>=ground.south&&-p.z<=ground.south+ground.h?{x:p.x,y:0,z:-p.z}:null
}

const leaves=new Map()
// Intersect the leaf face with the frame projected onto it. A simple
// perimeter on the outside edge disappears behind the jamb and lintel.
const edgeInk=strokeMaterial(3,false),lastEye=new V()
edgeInk.uniforms.tint.value.setHex(0xffdf95)
const doorEdges=[]
function contour(leaf){
 const {x:w,y:h}=leaf.scale,d=leaf.userData.state
 const eye=cam.position.clone().sub(leaf.position).applyQuaternion(leaf.quaternion.clone().invert())
 const side=eye.z<0?-1:1,z=.102*side
 const inset=Math.min(.17,w*.07,h*.07),a=w/2-inset
 const width=d.double?2*w:w
 const rise=d.arch?Math.min(width/2,h*.4):0
 const arc=d.double?Math.PI/2:Math.PI
 const rim=[new V(-a,-h/2+.05,z)]
 const count=d.arch?32:1
 for(let i=0;i<=count;i++){
  const angle=i*arc/count
  rim.push(new V((d.double?a:0)-(d.double?2:1)*a*Math.cos(angle),
   h/2-rise+(rise?Math.max(0,rise-inset)*Math.sin(angle):-inset),z))
 }
 rim.push(new V(a,-h/2+.05,z))
 let loop=rim
 if(!d.open&&Math.abs(eye.z)>.57){
  const projection=(Math.abs(eye.z)-Math.abs(z))/(Math.abs(eye.z)-.56)
  const frame=rim.map(p=>eye.clone().lerp(p,projection))
  for(let i=0;i<frame.length&&loop.length;i++){
   const p=frame[i],q=frame[(i+1)%frame.length]
   const distance=v=>(q.y-p.y)*(v.x-p.x)-(q.x-p.x)*(v.y-p.y)
   const clipped=[]
   let prior=loop.at(-1),u=distance(prior)
   for(const v of loop){
    const t=distance(v)
    if((u<0)!==(t<0))clipped.push(prior.clone().lerp(v,u/(u-t)))
    if(t>=0)clipped.push(v)
    prior=v;u=t
   }
   loop=clipped
  }
 }
 for(const v of loop)v.divide(leaf.scale)
 if(loop.length)loop.push(loop[0])
 lastEye.copy(cam.position)
 return strokeGeometry(loop)
}
function reprojectDoor(){
 if(lastEye.equals(cam.position))return
 for(const edge of doorEdges){
  edge.geometry.dispose()
  edge.geometry=contour(edge.parent)
 }
}
export function highlightDoor(id,group){
 const targets=(group??[{id}]).map(l=>leaves.get(l.id)).filter(Boolean)
 if(doorEdges.length===targets.length&&targets.every((l,i)=>doorEdges[i].parent===l))return
 for(const edge of doorEdges.splice(0)){
  original.delete(edge)
  edge.removeFromParent()
  edge.geometry.dispose()
 }
 for(const leaf of targets){
  const doorEdge=stroke(contour(leaf),edgeInk)
  doorEdge.userData.doorOutline=true
  doorEdges.push(doorEdge)
  leaf.add(doorEdge)
 }
 invalidate()
}

function doorMesh(d,w,h,paint){
 if(d.bars===true)return new T.Mesh(grille(w,h,d.arch,d.double,rgb(paint?.hardware)),ironwork.clone())
 return new T.Mesh(doorGeometry(d,w,h),doorFinish(paint))
}
function doorFinish(paint){
 const mat=new T.MeshStandardMaterial({color:0x783f28})
 Object.assign(mat.userData,{detail:'door',paint:rgb(paint?.door)})
 return mat
}
const ironwork=new T.MeshStandardMaterial({vertexColors:true,metalness:.42,roughness:.53})
// Normalized geometry lets a moving leaf keep its hinge transform and picking mesh.
function doorGeometry(state,width,height){
 // A single contiguous face keeps its centre pickable and follows the
 // jamb curve without the stair-step silhouette of vertical box strips.
 const half=state.arch?.5:Math.max(.001,.5-.045/width)
 const profile=new T.Shape()
 const foot=-.5+Math.min(.05,.041/height)
 profile.moveTo(-half,foot)
 const n=state.arch?(state.double?12:24):1
 for(let i=0;i<=n;i++){
  const u=Math.cos(Math.PI*i/n*(state.double?.5:1))
  const x=state.arch?(1-u)*(state.double?1:.5)-.5:i?half:-half
  const h=crown(state.double?width*2:width,height,state.arch,u)
  profile.lineTo(x,(h-Math.min(.1,height*.05))/height-.5)
 }
 profile.lineTo(half,foot)
 return new T.ExtrudeGeometry(profile,{depth:1,bevelEnabled:false}).translate(0,0,-.5)
}
// Animate only the visible leaf. Native door state continues to govern
// permissions, sight and navigation as soon as the change is committed.
const swings=new Map()
function swingFrame(now){
 if(!swings.size)return
 for(const [leaf,f] of swings){
  const t=Math.max(0,Math.min(1,(now-f.start)/340))
  const angle=f.from+f.delta*t*t*(3-2*t)
  leaf.rotation.y=angle
  leaf.position.x=f.hinge.x+Math.cos(angle)*f.radius
  leaf.position.z=-f.hinge.z-Math.sin(angle)*f.radius
  if(t===1){
   leaf.rotation.y=f.yaw
   leaf.position.x=f.x;leaf.position.z=f.z
   swings.delete(leaf)
  }
 }
 geometryChanged()
 dirtyShadows(swings.size>0,true)
 if(swings.size)again=true
}
export function doors(states){
  geometryChanged()
  invalidate()
  for(const state of states){
    const {id,hinge:a,tip:b}=state
    const height=state.height??8,width=Math.hypot(a.x-b.x,a.z-b.z)
    let leaf=leaves.get(id)
    if(!leaf){
      const paint=openingPaint.get(state.opening)
      leaf=doorMesh(state,width,height,paint)
      leaf.userData.paint=paint
      const mat=leaf.material
      leaf.geometry.addEventListener('dispose',()=>retireArchitecture(mat))
      const leafZone=newZone()
      tagZone(leaf,leafZone)
      leaf.castShadow=leaf.receiveShadow=true
      if(!state.bars){
       const band=new T.Mesh(fittings(width,height,state.arch,state.double,rgb(paint?.hardware)),ironwork)
       tagZone(band,leafZone)
       leaf.geometry.addEventListener('dispose',()=>band.geometry.dispose())
       leaf.add(band)
      }
      leaf.traverse(applyReveal)
      levels[storeyGroup(a.y,state.opening)].add(leaf)
      if(leaf.parent.userData.cutaway)cutaway(leaf,true)
      sides=openingSides.get(state.opening);trackPartition(leaf);sides=null
      leaf.visible=!covered(leaf.userData.sides,wallStatus)
      leaves.set(id,leaf)
    }
    // The open flag changes before the leaf reaches its final angle.
    const x=(a.x+b.x)/2,y=a.y+height/2,z=-(a.z+b.z)/2,yaw=Math.atan2(b.z-a.z,b.x-a.x)
    if(!leaf.userData.state||leaf.position.x!==x||leaf.position.y!==y||leaf.position.z!==z||
       leaf.scale.x!==width||leaf.scale.y!==height||leaf.rotation.y!==yaw)dirtyShadows(false,true)
    leaf.traverse(m=>{if(state.open)m.layers.disable(7);else blocker(m)})
    const previous=leaf.userData.state
    leaf.userData.state=state
    leaf.scale.set(width,height,.18)
    leaf.position.y=y
    if(previous&&!draftWalls&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
     if(previous.open!==state.open){
      const from=leaf.rotation.y,delta=Math.atan2(Math.sin(yaw-from),Math.cos(yaw-from))
      swings.set(leaf,{from,delta,hinge:a,radius:width/2,start:performance.now(),yaw,x,z})
     }
     if(swings.has(leaf))continue
    }
    swings.delete(leaf)
    leaf.position.set(x,y,z)
    leaf.rotation.y=yaw
  }
}
export function pickDoor(e){
  const ray=new T.Raycaster()
  ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
  const hits=ray.intersectObjects([...leaves.values()].filter(m=>m.visible&&m.parent.visible&&!m.parent.userData.cutaway),false)
  const first=hits[0]
  if(!first)return
  if(clearClick(ray,first))return first.object.userData.state
}
function clearClick(ray,first){
  // Door clicks use the same nearest visible solids as the scene.
  // Exclude cutaway shadow casters and the leaf's own handle.
  ray.far=first.distance-.001
  if(opaqueFog(ray))return false
  const blockers=[]
  for(const level of levels)if(!level.userData.cutaway)level.traverseVisible(m=>{
   if(m.isMesh&&!m.userData.state&&m.parent!==first.object&&!original.has(m)&&!m.material.transparent)blockers.push(m)
  })
  for(const m of props.solids())blockers.push(m)
  for(const m of props.scenery())blockers.push(m)
  return !ray.intersectObjects(blockers,false).length
}

// Use the authored opening even after the panel has swung away.
// This is a pointer hit volume only. It never enters collision or sight.
export function pickFrame(e){
  const ray=new T.Raycaster()
  ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
  const probe=new T.Ray(),box=new T.Box3(),hit=new V(),axis=new V(0,1,0)
  let first
  for(const m of leaves.values()){
   if(!m.visible||!m.parent.visible||m.parent.userData.cutaway)continue
   const d=m.userData.state,a=d.hinge,b=d.closed,h=d.height??8
   const dx=b.x-a.x,dz=b.z-a.z,w=Math.hypot(dx,dz)
   if(w<.01)continue
   const angle=-Math.atan2(dz,dx)
   probe.copy(ray.ray)
   probe.origin.sub(new V(a.x,a.y,-a.z)).applyAxisAngle(axis,angle)
   probe.direction.applyAxisAngle(axis,angle)
   box.min.set(-.115,0,-.565);box.max.set(w+.115,h+.115,.565)
   if(!probe.intersectBox(box,hit))continue
   const u=1-Math.min(1,Math.max(0,hit.x/w))*(d.double?1:2)
   if(hit.y>crown(d.double?w*2:w,h,d.arch,u)+.115)continue
   const distance=probe.origin.distanceTo(hit)
   if(!first||distance<first.distance)first={object:m,distance}
  }
  // Projecting trim belongs to the same frame, even after the leaf swings.
 for(const level of levels)if(!level.userData.cutaway)for(const m of level.children){
  if(!m.visible||!m.userData.openingTrim)continue
  const hit=ray.intersectObject(m,false)[0]
  if(!hit||first&&hit.distance>=first.distance)continue
  let nearest=Infinity
  for(const leaf of leaves.values()){
   const d=leaf.userData.state
   if(!leaf.visible||!leaf.parent.visible||leaf.parent.userData.cutaway||d.opening!==m.userData.openingTrim)continue
   const distance=Math.hypot(hit.point.x-(d.hinge.x+d.closed.x)/2,hit.point.z+(d.hinge.z+d.closed.z)/2)
   if(distance<nearest){nearest=distance;first={object:leaf,distance:hit.distance}}
  }
 }
 if(first&&clearClick(ray,first))return first.object.userData.state
}
export function doorAnchor(d,group=[d]){
 if(group.length===2){
  const [a,b]=group.map(l=>l.hinge)
  for(const h of [.5,.3,.72]){
   const [clientX,clientY]=project((a.x+b.x)/2,a.y+(d.height??8)*h,(a.z+b.z)/2)
   if(clientX<0||clientY<0||clientX>=innerWidth||clientY>=innerHeight)continue
   const hit=pickFrame({clientX,clientY})
   if(group.some(l=>l.id===hit?.id))return [clientX,clientY]
  }
 }
 for(const leaf of group){
  const point=leafAnchor(leaf)
  if(point)return point
 }
}
function leafAnchor(d){
 const a=d.hinge,b=d.closed
 // Prefer a stable anchor on the aperture. If its centre is obscured,
 // offer only a point that the same depth-tested pointer can actually hit.
 for(const [end,height] of [[b,.5],[b,.3],[b,.72],[d.open&&d.swung,.5]]){
  if(!end)continue
  const [clientX,clientY]=project((a.x+end.x)/2,a.y+(d.height??8)*height,(a.z+end.z)/2)
  if(clientX<0||clientY<0||clientX>=innerWidth||clientY>=innerHeight)continue
  const hit=end===b?pickFrame({clientX,clientY}):pickDoor({clientX,clientY})
  if(hit?.id===d.id)return [clientX,clientY]
 }
}


// The construction plane is an editor aid only. It never becomes a walkable surface.
export {canvas as surface, scene as space, cam as camera, controls as orbit, pawns}

const turnMarker=new T.Group()
const arc=new T.RingGeometry(.66,.73,28,1,0,Math.PI*.56).rotateX(-Math.PI/2)
const gold=new T.MeshBasicMaterial({color:0xffc540,side:T.DoubleSide})
for(let i=0;i<3;i++){
 const part=new T.Mesh(arc,gold)
 part.rotation.y=i*Math.PI*2/3
 turnMarker.add(part)
}
turnMarker.visible=false;scene.add(turnMarker)
let turnId
export function turn(id){
 turnId=id
 const p=pawns.get(id)
 turnMarker.visible=!!p?.visible
 if(p){
  turnMarker.position.copy(p.position);turnMarker.position.y+=.14
  turnMarker.scale.setScalar(miniDiameter(p.userData))
 }
 invalidate()
}

const shell=[]
for(const h of [-.5,.5])for(let i=0;i<64;i++){
 for(const j of [i,i+1])shell.push(new V(.51*Math.sin(j*Math.PI/32),h,.51*Math.cos(j*Math.PI/32)))
}
for(const s of [-.51,.51])shell.push(new V(s,-.5,0),new V(s,.5,0))
const cage=strokeGeometry(shell,true)
export function outline(id,color){
 const p=pawns.get(id)
 if(!p||p.userData.edge===color)return
 p.userData.edge=color
 invalidate()
}
function fallbackEdge(p,color){
 let lines=p.userData.outline
 if(!lines){
  lines=stroke(cage,strokeMaterial(2.6,false))
  lines.scale.set(miniDiameter(p.userData),p.userData.figureHeight,miniDiameter(p.userData))
  lines.position.y=p.userData.figureHeight/2;lines.renderOrder=9;p.add(lines);p.userData.outline=lines
 }
 lines.visible=true;lines.material.uniforms.tint.value.set(color)
 lines.onBeforeRender=()=>{
  lines.material.uniforms.viewport.value.set(innerWidth,innerHeight)
  lines.rotation.y=Math.atan2(cam.position.x-p.position.x,cam.position.z-p.position.z)
  lines.updateMatrixWorld()
 }
}

let observed,following,lastFeet,verticalDebt=0
const floorFade=new T.Vector2()
const foundationRay=new T.Raycaster(new V(),new V(0,-1,0))
// Constrain the near plane without changing the user's orbit radius or focus.
function clearFoundation(){
 const c=cam.position,t=controls.target
 if(draftWalls||t.y<-.1||!ground&&surfaces.length===0)return
 const margin=Math.max(.38,cam.near*2)
 let min=storeyLimit<=0?-Infinity:(terrainHeight(ground,{x:c.x,z:-c.z})??-Infinity)+margin
 for(const m of surfaces){
  const y=m.userData.y
  if(!m.userData.foundation||m.parent.userData.cutaway||y+margin<=Math.max(c.y,min))continue
  const g=m.geometry
  if(!g.boundingBox)g.computeBoundingBox()
  const b=g.boundingBox
  if(c.y<b.min.y-margin||c.x<b.min.x-margin||c.x>b.max.x+margin||c.z<b.min.z-margin||c.z>b.max.z+margin)continue
  foundationRay.ray.origin.set(T.MathUtils.clamp(c.x,b.min.x+.001,b.max.x-.001),y+1,T.MathUtils.clamp(c.z,b.min.z+.001,b.max.z-.001))
  if(foundationRay.intersectObject(m,false).length)min=y+margin
 }
 if(c.y>=min-.0001)return
 const r=c.distanceTo(t),dy=Math.min(min-t.y,r*.99999)
 const f=Math.sqrt(Math.max(0,r*r-dy*dy))/Math.max(.00001,Math.hypot(c.x-t.x,c.z-t.z))
 c.set(t.x+(c.x-t.x)*f,t.y+dy,t.z+(c.z-t.z)*f)
 cam.lookAt(t);cam.updateMatrixWorld();again=true
}
function trackHeight(dt){
 if(floorFade.y>0){floorFade.y=Math.max(0,floorFade.y-dt/.36);again=true}
 const p=pawns.get(observed)
 if(!p||draftWalls){lastFeet=undefined;verticalDebt=0;return}
 const pos=p.position,y=pos.y,prior=lastFeet??y
 lastFeet=y
 if(y!==prior){
  const h=.85*(p.userData.height||5),eye=y+h
  const edge=bands.find(b=>Number.isFinite(b)&&(prior+h<b)!==(eye<b))
  if(edge!=null&&treads.some(t=>{
   const dx=pos.x-t.center.x,dz=pos.z-t.center.z,a=t.angle||0
   return Math.abs(t.bounds.max.y-y)<1.6&&Math.abs(dx*Math.cos(a)-dz*Math.sin(a))<=t.bounds.max.x-t.center.x+.4&&Math.abs(dz*Math.cos(a)+dx*Math.sin(a))<=t.bounds.max.z-t.center.z+.4
  })){
   const hidden=storeyLimit<=edge
   floorAt(eye)
   if(hidden&&storeyLimit>edge)floorFade.set(edge-.55,1)
  }
 }
 if(following){verticalDebt=0;return}
 verticalDebt+=y-prior
 if(verticalDebt){
  const d=Math.abs(verticalDebt)<.002?verticalDebt:verticalDebt*(1-Math.exp(-14*dt))
  controls.target.y+=d;cam.position.y+=d;verticalDebt-=d;again=true
 }
}
const keys=new Set()
let stamp=0,yawSpeed=0
export function observe(id){
 if(id!==observed){following=false;lastFeet=pawns.get(id)?.position.y;verticalDebt=0}
 observed=id
}
export function follow(id){observe(id);following=!!id;if(id)invalidate()}
export function releaseCamera(){tokenContacts.dispose();clearGlow();releaseLampAtlas();dropFence();cachedSun.clear();clearEdges();clearReveal();keys.clear();yawSpeed=0;following=false;observed=null}
export function key(code,held){
 if(held){keys.add(code);if(!['KeyQ','KeyE'].includes(code))following=false}
 else keys.delete(code)
 invalidate()
}
window.addEventListener('blur',()=>keys.clear())
canvas.addEventListener('pointerdown',e=>{if(e.button===2)following=false})
function pitch(distance){
 const u=T.MathUtils.clamp((distance-14)/58,0,1)
 return T.MathUtils.degToRad(20+30*u*u*(3-2*u))
}
let previous=controls.getDistance(),adjusting=false
controls.addEventListener('change',()=>{
 const d=controls.getDistance()
 if(savedAngle!=null){previous=d;return}
 if(!adjusting&&Math.abs(d-previous)>.001){
  const angle=controls.getPolarAngle()+pitch(previous)-pitch(d)
  previous=d
  const polar=new T.Spherical(d,angle,controls.getAzimuthalAngle())
  cam.position.copy(controls.target).add(new V().setFromSpherical(polar))
  adjusting=true;controls.update();adjusting=false
 }
})
function stepCamera(){
 const now=performance.now(),dt=Math.min(.05,(now-stamp)/1000)
 stamp=now
 trackHeight(dt)
 if(following&&pawns.get(observed)?.visible){
  const delta=pawns.get(observed).position.clone()
  if(!draftWalls)containOrbit(frameBounds,delta,null,controls.getDistance())
  delta.sub(controls.target)
  if(delta.lengthSq()>.00001){
   delta.multiplyScalar(1-Math.exp(-12*dt))
   again=true
  }
  cam.position.add(delta);controls.target.add(delta)
 }
 if(!keys.size&&Math.abs(yawSpeed)<.003){yawSpeed=0;return}
 const held=k=>Number(keys.has('Key'+k))
 const direction=new V(held('D')-held('A'),0,held('S')-held('W')).normalize()
 const up=new V(0,1,0)
 // Poll every frame so Shift can change while a direction stays held.
 const speed=globalThis.game?.keyboard?.isModifierActive?.('SHIFT')?1.3:.65
 direction.applyAxisAngle(up,controls.getAzimuthalAngle()).multiplyScalar(dt*controls.getDistance()*speed)
 yawSpeed+=((held('Q')-held('E'))*T.MathUtils.degToRad(100)-yawSpeed)*(1-Math.exp(-18*dt))
 cam.position.sub(controls.target).applyAxisAngle(up,yawSpeed*dt)
 controls.target.add(direction)
 cam.position.add(controls.target)
 again=true
}
// Crop a depth-only pass to the actual miniature, excluding the selection
// ring and HUD. Use the main viewport's pixel lattice at every render scale.
const silhouette=new T.Scene()
silhouette.matrixWorldAutoUpdate=false
const solid=new T.MeshBasicMaterial({colorWrite:false})
const miniDepth={value:null},miniRect=new T.Vector4()
const bounds=new T.Box3(),projection=new T.Matrix4()
let maskTarget
// Rasterize the blockers into separate 16x16 tiles at the miniature's
// projection. Only a sample in front of real miniature depth can light a
// tile. Four 8x8 reductions stay within its edges, even for adjacent IDs.
// No GPU readback, world material changes, or second shadow update.
const zoneScene=new T.Scene(),zoneAim=new T.Vector4(),crop=new T.Vector4()
const tiles={value:0},hits={value:null}
let atlas
zoneScene.matrixWorldAutoUpdate=false
zoneScene.overrideMaterial=new T.ShaderMaterial({
 uniforms:{tiles,crop:{value:crop},mini:{value:miniRect},body:miniDepth},
 depthTest:false,depthWrite:false,
 vertexShader:`
 attribute float karsGroup;
 uniform vec4 crop;
 uniform float tiles;
 flat varying vec2 tile;
 void main(){
  mat4 mv=modelViewMatrix;
  #ifdef USE_INSTANCING
   mv=mv*instanceMatrix;
  #endif
  mat4 clip=projectionMatrix*mv;
  for(int i=0;i<4;i++)clip[i].xy=clip[i].xy*crop.xy+clip[i].w*crop.zw;
  #ifdef USE_INSTANCING
   // Unit primitives only. Woodland batches have already been crop-culled.
   vec4 e=.5*(abs(clip[0])+abs(clip[1])+abs(clip[2]));
   if(karsGroup>=0.&&any(greaterThan(abs(clip[3].xy)-e.xy,vec2(clip[3].w+e.w)))){
    gl_Position=vec4(2.,2.,2.,1.);return;
   }
  #endif
  tile=vec2(mod(abs(karsGroup),tiles),floor(abs(karsGroup)/tiles));
  vec4 q=clip*vec4(position,1.);
  q.xy=(q.xy+(2.*tile+1.-tiles)*q.w)/tiles;
  gl_Position=q;
 }`,
 fragmentShader:`
 flat varying vec2 tile;
 uniform vec4 mini;
 uniform highp sampler2D body;
 void main(){
  vec2 uv=gl_FragCoord.xy/16.-tile;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.))))discard;
  float d=texelFetch(body,ivec2(uv*mini.zw),0).r;
  if(d>=1.||gl_FragCoord.z>=d)discard;
  gl_FragColor=vec4(1.);
 }`
})
const cropFrustum=new T.Frustum(),cropMatrix=new T.Matrix4()
function markZones(p,w,h){
 if(!zoneCount)return
 const size=Math.max(4,T.MathUtils.ceilPowerOfTwo(Math.sqrt(zoneCount+1)))
 if(size*16>renderer.capabilities.maxTextureSize)return
 if(!atlas||atlas.width!==size*16){
  atlas?.dispose()
  atlas=new T.WebGLRenderTarget(size*16,size*16,{format:T.RedFormat,depthBuffer:false,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
 }
 const {x,y,z:dx,w:dy}=miniRect
 crop.set(w/dx,h/dy,(w-2*x)/dx-1,(h-2*y)/dy-1)
 const c=p.position.clone()
 c.y+=p.userData.figureHeight/2
 zoneAim.set(c.x,c.y,c.z,Math.max(7.5,c.distanceTo(cam.position)*.10625))
 const parts=zoneScene.children
 for(const group of levels)if(!group.userData.cutaway){
  group.updateMatrixWorld()
  group.traverseVisible(m=>{
   if(m.isMesh&&m.geometry.attributes.karsGroup&&!original.has(m))parts.push(m)
  })
 }
 // Cull fixtures against the same projection used by the tile shader.
 cropMatrix.set(crop.x,0,0,crop.z,0,crop.y,0,crop.w,0,0,1,0,0,0,0,1).multiply(projection)
 cropFrustum.setFromProjectionMatrix(cropMatrix)
 for(const m of props.solids())if(m.geometry.attributes.karsGroup&&cropFrustum.intersectsObject(m))parts.push(m)
 for(const m of props.woodland(cropFrustum))parts.push(m)
 try{
  tiles.value=size
  renderer.setRenderTarget(atlas)
  renderer.render(zoneScene,cam)
  hits.value=atlas.texture
 }finally{parts.length=0}
}
function clearReveal(){
 atlas?.dispose();atlas=null;tiles.value=0;hits.value=null
 maskTarget?.dispose()
 maskTarget=null;miniDepth.value=null;miniRect.z=0
}
function updateReveal(){
 tiles.value=0;hits.value=null
 miniRect.z=0;miniDepth.value=null
 const p=pawns.get(observed)
 if(!p?.visible||!p.parent||p.children[0].material.opacity<=0)return
 cam.updateMatrixWorld()
 p.updateMatrixWorld(true)
 bounds.makeEmpty()
 const parts=silhouette.children
 for(const [i,part] of p.children.entries()){
  if(!part.visible||i>=3&&!part.userData.figure)continue
  parts.push(part)
  bounds.expandByObject(part)
 }
 if(!parts.length)return
 const w=canvas.width,h=canvas.height
 projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
 if(bounds.distanceToPoint(cam.position)<cam.near)bounds.setFromCenterAndSize(new V(),new V(2,2,2))
 else bounds.applyMatrix4(projection)
 const x=Math.max(0,Math.floor((bounds.min.x+1)*w/2)-2)
 const y=Math.max(0,Math.floor((bounds.min.y+1)*h/2)-2)
 const width=Math.min(w,Math.ceil((bounds.max.x+1)*w/2)+2)-x
 const height=Math.min(h,Math.ceil((bounds.max.y+1)*h/2)+2)-y
 const prior=renderer.getRenderTarget(),shadows=renderer.shadowMap.enabled
 try{
  if(!(width>0&&height>0))return
  if(!maskTarget||width>maskTarget.width||height>maskTarget.height){
   const rw=Math.ceil(Math.max(width,maskTarget?.width??0)/128)*128
   const rh=Math.ceil(Math.max(height,maskTarget?.height??0)/128)*128
   clearReveal()
   maskTarget=new T.WebGLRenderTarget(rw,rh,{format:T.RedFormat,depthTexture:new T.DepthTexture(rw,rh)})
  }
  maskTarget.viewport.set(-x,-y,w,h)
  // Respect cutout textures and sidedness on imported figures.
  silhouette.overrideMaterial=p.children[2].visible?solid:null
  renderer.shadowMap.enabled=false
  renderer.setRenderTarget(maskTarget)
  renderer.render(silhouette,cam)
  miniDepth.value=maskTarget.depthTexture
  miniRect.set(x,y,width,height)
  markZones(p,w,h)
 }finally{
  parts.length=0
  renderer.setRenderTarget(prior)
  renderer.shadowMap.enabled=shadows
 }
}
function surfaceShader(mat,finish){
 const {deck,land,flat,detail,layer,glazing}=mat.userData
 if(glazing){
  mat.customProgramCacheKey=()=>'kars-lead-v1-'+!!mat.userData.reveal
  return leaded
 }
 const kind=detail??(finish?'wall':deck!=null?'deck':land!=null?'land':flat!=null?'flat':null)
 if(!kind)return
 const coat=relief(mat,kind,layer??deck??land??flat??0,()=>{populationVersion++;invalidate()})
 mat.customProgramCacheKey=()=>'kars-relief-v1-'+kind+(mat.userData.previewTint?'-ghost':'')+(mat.roadMap?'-roads':'')+(mat.paintMap?'-paint':'')
 return shader=>{
  if(finish)finishShader(shader)
  coat(shader)
 }
}
function applyReveal(mesh,architecture=true){
  if(mesh.isMesh&&!mesh.userData.ground)blocker(mesh)
 if(!mesh.isMesh)return
 const originalMat=original.get(mesh)??mesh.material
 if(architecture&&mesh.userData.propHost==null&&!mesh.userData.ground&&!mesh.userData.terrain&&!mesh.userData.meadow&&mesh.castShadow&&!originalMat?.transparent)barrier(mesh)
 for(const mat of [originalMat].flat()){
  if(!mat?.isMeshStandardMaterial||mat.userData.reveal)continue
  mat.userData.reveal=true
  const finish=!!mesh.geometry.attributes.karsFinish
  const surface=surfaceShader(mat,finish)
  if(mesh.userData.meadow)mat.customProgramCacheKey=()=> 'kars-meadow-1'
  mat.onBeforeCompile=shader=>{
   // Keep ground-facing light on both sides of thin leaf blades.
   if(mesh.userData.meadow)shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;')
   surface?.(shader)
   environmentShader(shader)
   terrainMist(shader)
   materialContact(shader)
   shade(shader,!!(mesh.userData.slab||mesh.userData.terrain||mesh.userData.ground))
   shader.uniforms.karsFloorFade={value:floorFade}
   shader.uniforms.karsMini={value:miniRect}
   shader.uniforms.karsDepth=miniDepth
   Object.assign(shader.uniforms,{karsTiles:tiles,karsHits:hits,karsAim:{value:zoneAim}})
   shader.vertexShader=`
    attribute float karsGroup;
    uniform float karsTiles;
    uniform highp sampler2D karsHits;
    flat varying float karsActive;
   `+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    karsActive=0.;
    if(${mesh.userData.terrain?'false':'karsTiles>0.&&karsGroup>0.'}){
     ivec2 p=2*ivec2(mod(karsGroup,karsTiles),floor(karsGroup/karsTiles));
     karsActive=texelFetch(karsHits,p,3).r+texelFetch(karsHits,p+ivec2(1,0),3).r+
      texelFetch(karsHits,p+ivec2(0,1),3).r+texelFetch(karsHits,p+ivec2(1),3).r;
    }`)
   shader.fragmentShader=`
    flat varying float karsActive;
    uniform vec4 karsAim;
    uniform vec2 karsFloorFade;
    uniform vec4 karsMini;
    uniform highp sampler2D karsDepth;
   `+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
    #include <clipping_planes_fragment>
    vec2 pixel=gl_FragCoord.xy-karsMini.xy;
    float fade=0.;
    if(karsFloorFade.y>0.&&cameraPosition.y-(vViewPosition*mat3(viewMatrix)).y>=karsFloorFade.x)fade=karsFloorFade.y;
    if(all(greaterThanEqual(pixel,vec2(0.)))&&all(lessThan(pixel,karsMini.zw))){
     float bodyDepth=texelFetch(karsDepth,ivec2(pixel),0).r;
     if(bodyDepth<1.&&gl_FragCoord.z<bodyDepth)fade=1.;
    }
    if(karsActive>0.){
     vec3 ray=-vViewPosition;
     vec3 aim=(viewMatrix*vec4(karsAim.xyz,1.)).xyz;
     float depth=dot(aim,ray)/max(dot(ray,ray),.0001);
     vec3 worldRay=ray*mat3(viewMatrix);
     vec3 target=karsAim.xyz-cameraPosition;
     if(depth>1.&&dot(target.xz,target.xz-worldRay.xz)>0.&&cameraPosition.y+worldRay.y>karsAim.y-2.3){
      float radius=length(aim-ray*depth)/karsAim.w;
      fade=max(fade,1.-smoothstep(.66,1.,radius));
     }
    }
    if(fade>0.&&fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))>=1.-fade)discard;
   `)
  }
  mat.needsUpdate=true
 }
}

let savedAngle
export function tactical(){
 const current=controls.getPolarAngle(),next=savedAngle??.00087
 savedAngle=savedAngle==null?current:null
 const offset=new V().setFromSpherical(new T.Spherical(controls.getDistance(),next,controls.getAzimuthalAngle()))
 cam.position.copy(controls.target).add(offset)
 controls.update();invalidate()
}
export function terrainHit(e){
 if(storeyLimit<=0)return null
 const mesh=surfaces.find(m=>m.userData.terrain)
 if(!mesh){
  const p=plane(e,0)
  return p&&ground&&p.x>=ground.west&&p.x<=ground.west+ground.w&&p.z>=ground.south&&p.z<=ground.south+ground.h?p:null
 }
 const ray=new T.Raycaster()
 ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
 const p=ray.intersectObject(mesh,false)[0]?.point
 return p?{x:p.x,y:p.y,z:-p.z}:null
}
export function plane(e,y){
 const ray=new T.Raycaster()
 ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
 const p=ray.ray.intersectPlane(new T.Plane(new V(0,1,0),-y),new V())
 return p&&{x:p.x,y,z:-p.z}
}
export function focusAt(p){
 const d=new V(p.x,p.y,-p.z).sub(controls.target)
 controls.target.add(d);cam.position.add(d);controls.update();invalidate()
}
export function quality(){
 resize()
 // The light's caster count selects the receiver shader variant. Changing
 // only shadowMap.enabled leaves the old shadow texture visible until reload.
 simpleTokens=setting('tokenShadows','simple')==='simple'
 sun.castShadow=renderer.shadowMap.enabled=setting('shadows',true)
 for(const lamp of lamps.children)lamp.castShadow=sun.castShadow&&!!lamp.userData.flame
 if(!sun.castShadow)cachedSun.clear()
 dirtyShadows();invalidate()
}
export function report(){
 const avg=xs=>xs.reduce((a,b)=>a+b,0)/Math.max(1,xs.length)
 return {shadowCache:cachedSun.stats,samples:intervals.length,fps:intervals.length?1000/avg(intervals):null,frameMs:avg(intervals),
  p95Ms:[...intervals].sort((a,b)=>a-b)[Math.ceil(.95*intervals.length)-1]??null,cpuMs:avg(costs),
  heapBytes:performance.memory?.usedJSHeapSize??null,geometry:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
  calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,assets:assetStats(),cap:setting('fps',30),
  shadows:renderer.shadowMap.enabled,aa:renderer.getContext().getContextAttributes()?.antialias,ratio:renderer.getPixelRatio()}
}
export function diagnostics(){
 return {propLighting:props.diagnostics(),assets:assetStats(),pixelRatio:renderer.getPixelRatio(),moving,lamps:lamps.children.length,emitters:emitters.length,lit:lamps.children.filter(l=>l.intensity>0).length,leaves:leaves.size,treads:treads.length,surfaces:surfaces.length,
  storeyLimit,upperVisible:!levels[1].userData.cutaway,roofs:levels[2].children.length,
  hiddenRoofs:levels[2].children.filter(m=>m.userData.cutaway).length,
  camera:cam.position.toArray(),focus:controls.target.toArray()}
}

// Draft previews use the same mesh builders in a temporary, synchronous
// assembly context. Their spatial lists never enter Play or author picking.
let previewGroup
// Keep only materials used by the current preview. Disposing the last
// reference between pointer events also evicts Three's compiled program.
let previewMaterials=new Map()
function previewMaterial(mat,next,finish=false){
 mat.color?.lerp(new T.Color(0x71ffcc),.65)
 mat.emissive?.setHex(0x12564a)
 mat.userData.previewTint=true
 mat.transparent=true;mat.opacity=.62;mat.depthWrite=false
 // Stock, untextured ghost materials only. Use linear colors to avoid
 // aliasing distinct shades rounded to the same RGB by toJSON.
 if(!mat.isMeshStandardMaterial||mat.map)return mat
 const spec=mat.toJSON()
 delete spec.uuid
 const key=JSON.stringify([spec,mat.color.toArray(),mat.emissive.toArray()])
 const retained=next.get(key)??previewMaterials.get(key)
 if(retained&&retained!==mat)mat.dispose()
 if(!retained){
  const surface=surfaceShader(mat,finish)
  if(surface)mat.onBeforeCompile=surface
 }
 next.set(key,retained??mat)
 return retained??mat
}
export function ghost(data,map){
 if(data?.fixtures?.length&&!data.objects?.length&&!data.doors?.length&&previewGroup&&!previewGroup.children.length&&props.move(data.fixtures,true))return
 props.clear(true)
 const previous=new Set(previewMaterials.values()),next=new Map()
 if(previewGroup){
  previewGroup.removeFromParent()
  previewGroup.traverse(m=>{
   if(!m.isMesh)return
   if(m.isInstancedMesh)m.dispose()
   if(!Object.values(shapes).includes(m.geometry))m.geometry.dispose()
   for(const mat of [m.material].flat())if(!previous.has(mat)&&mat!==previewGroup.userData.railGhost)mat.dispose()
  })
  previewGroup=null;invalidate()
 }
 if(!data){for(const mat of previous)mat.dispose();previewMaterials.clear();return}
 const saved={levels,surfaces,treads,partitions,wallRuns,openingSides,batches,level,sides,groundBatch,partHost}
 const lights=emitters.length
 const objects=data.objects??[],fixtures=data.fixtures??[]
 const railOnly=!objects.length&&fixtures.length&&fixtures.every(f=>f.rail)
 previewGroup=new T.Group()
 try{
  levels=levels.map(()=>new T.Group());surfaces=[];treads=[];partitions=[]
  wallRuns=new Map();openingSides=new Map();batches=new Map()
  ghostBuilding=true
  try{
   // A rail ghost needs the existing guide, stair mouths and matching returns.
   // Only batch the new run. Never rebuild the supporting scene for hover.
   if(railOnly)assembleFixtures(map,fixtures)
   else assemble({...map,objects,fixtures,doors:data.doors??[]},true)
  }finally{ghostBuilding=false}
  flush()
  const seams=roofSeams(objects)
  for(const o of objects)if(o.roof){
   const m=makeRoof([o],false,seams);if(m)levels[2].add(m)
  }
  for(const d of data.doors??[]){
   const a=d.hinge,b=d.tip??(d.open?d.swung:d.closed)
   const w=Math.hypot(a.x-b.x,a.z-b.z),h=d.height??8
   const color=paints({objects}).get(d.opening)??openingPaint.get(d.opening)
   const leaf=doorMesh(d,w,h,color)
   leaf.position.set((a.x+b.x)/2,a.y+h/2,-(a.z+b.z)/2)
   leaf.rotation.y=Math.atan2(b.z-a.z,b.x-a.x)
   leaf.scale.set(w,h,.18);levels[0].add(leaf)
   if(d.bars)continue
   const fittingsPreview=new T.Mesh(fittings(w,h,d.arch,d.double,rgb(color?.hardware)),ironwork.clone())
   fittingsPreview.position.copy(leaf.position);fittingsPreview.rotation.copy(leaf.rotation)
   fittingsPreview.scale.copy(leaf.scale);levels[0].add(fittingsPreview)
  }
  for(const g of levels)for(const m of [...g.children]){
   if(m.material===glows.shade){m.dispose();continue}
   const finish=!!m.geometry.attributes.karsFinish
   if(finish)m.material.userData.wallPanel=true
   // Keep the single timber ghost program warm between runs. The draft
   // owns it and releases it with the other section materials on refresh.
   if(railOnly&&draftWalls&&m.material.userData?.detail==='timber'){
    const cached=sectionMaterials.get('railGhost')
    if(cached)m.material.dispose()
    else sectionMaterials.set('railGhost',previewMaterial(m.material,new Map()))
    m.material=previewGroup.userData.railGhost=sectionMaterials.get('railGhost')
   }else m.material=Array.isArray(m.material)
    ?m.material.map(mat=>previewMaterial(mat,next))
    :previewMaterial(m.material,next,finish)
   m.castShadow=m.receiveShadow=false
   m.raycast=()=>{}
   previewGroup.add(m)
  }
  scene.add(previewGroup);invalidate()
 }finally{
  for(const [key,mat] of previewMaterials)if(!next.has(key))mat.dispose()
  previewMaterials=next
  emitters.length=lights
  ;({levels,surfaces,treads,partitions,wallRuns,openingSides,batches,level,sides,groundBatch,partHost}=saved)
 }
}
export function authorSurface(e){
 const ray=new T.Raycaster()
 ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},cam)
 const targets=levels.flatMap(g=>g.userData.cutaway?[]:g.children.filter(m=>m.visible&&(m.userData.hosts||surfaces.includes(m))))
 const matrix=new T.Matrix4()
 for(const hit of ray.intersectObjects(targets.concat(props.targets()),false)){
  const m=hit.object,host=m.userData.propHost??m.userData.hosts?.[hit.instanceId]??null
  if(!host&&m.isInstancedMesh)continue
  if(host&&m.isInstancedMesh){m.getMatrixAt(hit.instanceId,matrix);matrix.premultiply(m.matrixWorld)}
  else matrix.copy(m.matrixWorld)
  const n=hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(matrix))
  if(n.y<.01)continue
  const {x,y,z}=hit.point
  return {x,y,z:-z,host,normal:{x:n.x,y:n.y,z:-n.z}}
 }
 return null
}

// Prepare off-camera materials once behind the initial Play shield.
export async function warmScene(){await renderer.compileAsync(scene,cam)}
