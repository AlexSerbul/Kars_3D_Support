import {coreName,legacyName,fitLegacy,zoneColor} from './legacy.mjs'
import {footprint} from './navigation.mjs'
import {missingProp} from './missing-prop.mjs'
import {chimney} from './chimney.mjs'
import {taper} from './leader.mjs'
import * as T from './three.module.js'
import {catalog,isProp} from './environment.mjs'
import {sources,enabled} from './prop-light.mjs'
import {propModel} from './models.mjs'
import {propInstance} from './prop-zones.mjs'
import {attachFire} from './fire.mjs'

import {woodland} from './copse.mjs'
import {crownLine} from './tree-size.mjs'
// The Beacon's broad bed of coals lights from above its entire rim.
// Its own point shadow would project a hard disk many feet across.
// Apply its soft falloff in the light function. Keep all other occluders.
const beacon=spec=>spec?.id==='kars-scene-editor:object-beacon-brazier'
// A translucent lantern cage cannot be represented by an opaque point
// shadow at the flame. Skip just that emitter's cube faces. Three builds
// modelViewMatrix per draw, including cached shadow passes. Keep shared
// geometry, world transforms, sun and neighbouring lights untouched.
function sourceHousing(a,m){
 let z
 m.onBeforeShadow=(_r,_object,_eye,camera)=>{
  if(!a.lights.some(s=>s.fixedLamp?.shadow.camera===camera&&s.fixedLamp.userData.fireWidth>0))return
  z=m.modelViewMatrix.elements[14]
  m.modelViewMatrix.elements[14]=camera.far+100
 }
 m.onAfterShadow=()=>{
  if(z!==undefined){m.modelViewMatrix.elements[14]=z;z=undefined}
 }
}
export function propLayer({scene,invalidate,apply,dirty,visible,visibleFire,editing,eye,retirePreview,limit=()=>Infinity,tagZone}){
 let groveKey,forest
 const grove=woodland({scene,dirty,apply,invalidate,visible})
 const entries=new Set(),targets=[],solids=[]
 let docs=null,reusable=null
 function sync(documents){
  docs=documents
  for(const item of entries)for(const s of item.lights){
   const d=docs?.get(s.key)
   s.on=!docs||enabled(d)
   s.distance=d?Math.max(d.config.dim,d.config.bright):s.range
   s.inner=d?Math.max(0,d.config.bright??0):s.bright
   s.color.set(typeof d?.config.color==='string'?d.config.color:d?.config.color!=null?Number(d.config.color):s.pigment)
   item.fx?.setEnabled(s.i,s.on)
  }
  invalidate()
 }
 // Keep a bounded set of complete editor tree instances while Play uses
 // its own batched forest. They never enter Play's pick or shadow lists.
 const editTrees=new Map()
 const moving=new Set()
 function pose(a,mount){
  const {center:p,heading}=mount
  a.pose=mount
  a.root.position.set(p.x,p.y+(a.lift??0),-p.z);a.root.rotation.y=heading
  a.root.updateMatrixWorld(true)
 }
 function resetMoves(){
  if(!moving.size)return
  for(const a of moving)pose(a,a.fixture.mount)
  moving.clear();dirty();invalidate()
 }
 function discard(a){
  a.stack?.dispose()
  a.root.removeFromParent()
  for(const geometry of a.zones??[])geometry.dispose()
  if(a.inst){if(a.inst.fallback)a.fx?.dispose();a.inst.dispose(a.ghost&&!a.inst.fallback?retirePreview:undefined)}
  else a.fx?.dispose()
  entries.delete(a)
 }
 function remove(ids){
  // Remove pick and occlusion references before releasing instance resources.
  for(const list of [targets,solids]){
   let keep=0
   for(const item of list)if(!ids.has(item.a.fixture.id))list[keep++]=item
   list.length=keep
  }
  let changed=false
  for(const a of entries)if(!a.ghost&&ids.has(a.fixture.id)){
   if(a.fixture.asset!=='Light')changed=true
   discard(a)
  }
  if(changed)dirty()
 }
 function clear(ghost){
  if(!ghost){
   moving.clear();reusable=null
   for(const a of editTrees.values())discard(a)
   editTrees.clear()
  }
  for(const a of entries)if(a.ghost===ghost)discard(a)
  if(!ghost){targets.length=solids.length=0;docs=null;grove.clear();groveKey=forest=null}
 }
 // A synchronous rebuild may borrow static instances only within this scene.
 // Snapshot the original value on placement, since a draft can mutate in place.
 // Rebind emitters on every assembly. Never borrow a prior lamp or its state.
 function beginReuse(){
  resetMoves()
  docs=null;forest=[];reusable=new Map()
  if(!grove.complete()){grove.clear();groveKey=null}
  if(editing()){
   grove.park(true)
   for(const [id,a] of editTrees)reusable.set(id,a)
   editTrees.clear()
  }
  targets.length=solids.length=0
  for(const a of entries)if(!a.ghost){
   if(!editing()&&a.editorTree&&a.loaded&&a.signature&&editTrees.size<128&&!editTrees.has(a.fixture.id)){
    a.root.removeFromParent();entries.delete(a);editTrees.set(a.fixture.id,a)
   }else if(a.signature&&(a.pending||a.loaded)&&!reusable.has(a.fixture.id))reusable.set(a.fixture.id,a)
   else discard(a)
  }
 }
 function endReuse(){
  if(!editing()&&forest){
   // Include render order, floor and reveal id as well as placement data.
   const key=JSON.stringify(forest.map(([,f,level,zone])=>[f,level,zone]))
   if(key!==groveKey){
    grove.clear()
    for(const row of forest)grove.add(...row)
    groveKey=key
   }
   grove.park(false)
  }
  forest=null
  if(reusable)for(const a of reusable.values())discard(a)
  reusable=null
 }
 function bindPart(a,m){
  const item={a,m}
  targets.push(item)
  if(a.flat)return
  solids.push(item)
  // Keep per-placement IDs off the shared GLB. Reuse the same attribute
  // if the assembly order changes, and reset it to zero in Build.
  const group=m.geometry.attributes.karsGroup
  if(group){
   if(group.array[0]!==a.zone){group.array.fill(a.zone);group.needsUpdate=true}
  }else if(a.zone){
   if(m!==a.stack?.body){
    m.geometry=m.geometry.clone()
    ;(a.zones??=[]).push(m.geometry)
   }
   tagZone(m,a.zone)
  }
 }
 // Floor decoration is a decal. Keep upward faces, UVs and color channels.
 // Bake child transforms into the plane without touching cached GLB geometry.
 function flatten(object,a){
  object.updateMatrixWorld(true)
  object.traverse(m=>{
   if(!m.isMesh||m.userData.karsEffect)return
   const g=m.geometry.clone().applyMatrix4(m.matrixWorld),pos=g.attributes.position
   const indices=[],at=i=>g.index?g.index.getX(i):i
   for(let i=0;i<(g.index?.count??pos.count);i+=3){
    const x=at(i),y=at(i+1),z=at(i+2)
    if((pos.getZ(y)-pos.getZ(x))*(pos.getX(z)-pos.getX(x))>(pos.getX(y)-pos.getX(x))*(pos.getZ(z)-pos.getZ(x)))indices.push(x,y,z)
   }
   for(let i=0;i<pos.count;i++)pos.setY(i,0)
   g.setIndex(indices);g.computeVertexNormals()
   g.applyMatrix4(m.matrixWorld.clone().invert());g.computeBoundingBox();g.computeBoundingSphere()
   m.geometry=g;(a.zones??=[]).push(g)
   Object.assign(m.material,{polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-3})
  })
 }
 function add(f,level,sides,ghost,emitters,zone=0){
  const spec=catalog.get(coreName(f)),old=legacyName(f)
  if(!spec&&f.asset!=='Light')return false
  // Optional static scenery may share one draw per material in outdoor
  // Play. Retain per-instance objects for paint, flame, floor and room work.
  const scenery=spec&&isProp(spec.id)&&spec.mount==='ground'&&!f.host&&
   !spec.tags.some(t=>t==='floor'||t==='floor-decor')
  if(!ghost&&!editing()&&(spec?.category==='forest'||scenery)&&!sides&&!spec.fire.length&&!f.overrides&&!f.colors&&!f.tint&&!f.roll){
   if(forest)forest.push([spec,f,level,zone])
   else{groveKey=null;grove.add(spec,f,level,zone)}
   return true
  }
  const lights=ghost?[]:sources(f).map(s=>({...s,level,sides,position:new T.Vector3(s.point.x,s.point.y,-s.point.z),
   on:true,pigment:s.color,color:new T.Color(s.color),distance:s.range,intensity:s.power}))
  if(beacon(spec))for(const light of lights)light.beacon=true
  emitters.push(...lights)
  const editorTree=!!spec?.tree&&editing()
  const signature=!ghost&&f.id&&spec&&(!spec.tree||editorTree)?JSON.stringify(f):null
  const prior=signature&&reusable?.get(f.id)
  if(prior&&prior.signature===signature){
   reusable.delete(f.id)
   if(!entries.has(prior)){entries.add(prior);scene.add(prior.root)}
   Object.assign(prior,{fixture:f,level,sides,zone,lights})
   for(const s of lights)prior.fx?.setEnabled(s.i,s.on)
   for(const m of prior.parts)bindPart(prior,m)
   return true
  }
  const {center:p,scale,heading}=f.mount
  const root=new T.Group()
  root.position.set(p.x,p.y,-p.z);root.rotation.y=heading;root.scale.setScalar(scale/(spec ? .3048 : 1))
  const a={root,level,sides,lights,ghost,fixture:f,signature,zone,editorTree,parts:[]}
  scene.add(root);entries.add(a)
  if(!spec)return true
  a.pending=true
  propModel(spec).then(model=>{
   if(!entries.has(a))return
   if(!model&&!old)throw Error('Missing core prop '+spec.id)
   const overrides={}
   for(const channel of spec.channels){
    const value=zoneColor(f,channel.id)
    if(Number.isInteger(value)&&value>=0&&value<=0xffffff)overrides[channel.id]='#'+value.toString(16).padStart(6,'0')
   }
   const state=Object.keys(overrides).length?{version:1,asset:spec.id,overrides}:undefined
   const inst=a.inst=model?propInstance(T,model.scene,spec,state):missingProp(f)
   if(model&&spec.tags.includes('auto-fit')&&f.height>0){
    inst.object.scale.y*=f.height/(spec.physicalSizeFeetXYZ[1]*scale)
   }
   if(model&&old){
    const y=root.position.y
    fitLegacy(root,inst.object,f,spec,footprint(f))
    a.lift=root.position.y-y
    if(a.pose)pose(a,a.pose)
   }
   if(!model){
    inst.fallback=true;root.scale.setScalar(scale)
    if(old==='Torch'&&!ghost)inst.fire=attachFire(T,inst.object,{fire:[{position:[0,1.37,-.58],height:1.12,kind:'blaze'}]})
   }
   const flat=spec.tags?.includes('floor')||spec.tags?.includes('floor-decor')
   a.flat=flat
   if(flat)flatten(inst.object,a)
   root.add(inst.object);a.fx=inst.fire
   a.stack=chimney(f,inst.object,ghost)
   if(spec.tree&&!ghost&&!editing()){
    a.limit=crownLine(spec.tree,scale,p.y);a.crown=[]
    inst.object.traverse(m=>{if(m.isMesh&&spec.tree.upper.includes(m.material.name))a.crown.push(m)})
   }
   if(ghost)inst.fire?.dispose()
   inst.object.traverse(m=>{
    if(!m.isMesh||m.userData.karsEffect)return
    if(m.material.name==="leader"&&a.crown){a.fade=taper(m,spec);a.crown=a.crown.filter(x=>x!==m)}
    if(ghost){
     m.castShadow=false
     m.material.color.lerp(new T.Color(0x8effdb),.48);m.material.transparent=true;m.material.opacity=.49;m.material.depthWrite=false
    }else{
     m.castShadow=!flat;m.receiveShadow=true;m.userData.propHost=f.id
     // Every physical fixture can obstruct a pawn, regardless of its catalog revision.
     if(a.lights.length&&(spec.tags?.includes('lamp')||beacon(spec)))sourceHousing(a,m)
     a.parts.push(m);bindPart(a,m);apply(m)
    }
   })
   for(const s of a.lights)a.fx?.setEnabled(s.i,s.on)
   root.updateMatrixWorld(true);a.loaded=!!model;if(!ghost)dirty();invalidate()
  }).catch(e=>console.warn('Core prop failed',e)).finally(()=>{
   a.pending=false
   if(entries.has(a))invalidate()
  })
  return true
 }
 // Core previews use a uniform root scale. Legacy fits, chimneys, missing
 // assets and committed moves still require the exact authored dimensions.
 function poseKey(f,resize){
  const {id,bundle,host,mount,...rest}=f
  const {center,heading,...shape}=mount
  if(resize){delete rest.scale;delete shape.scale}
  return JSON.stringify([rest,shape])
 }
 function move(items,ghost){
  if(!items.length)return false
  const roots=Array.from(entries).filter(a=>a.ghost===ghost)
  if(ghost&&roots.length!==items.length)return false
  const byId=ghost?null:new Map(roots.map(a=>[a.fixture.id,a]))
  const list=items.map((f,i)=>ghost?roots[i]:byId.get(f.id))
  if(items.some((f,i)=>{
   const a=list[i]
   if(!a||!f.mount||f.rail||(!ghost&&a.lights.length))return true
   const resize=ghost&&a.loaded&&!a.stack&&!legacyName(a.fixture)&&!catalog.get(a.fixture.asset)?.tags.includes('auto-fit')
   return poseKey(f,resize)!==poseKey(a.fixture,resize)
  }))return false
  for(const [i,f] of items.entries()){
   if(!ghost)moving.add(list[i])
   else if(list[i].fixture.mount.scale!==f.mount.scale){
    list[i].root.scale.setScalar(f.mount.scale/.3048)
    list[i].fixture=f
   }
   pose(list[i],f.mount)
  }
  invalidate()
  return true
 }
 function frame(now){
  const y=eye();grove.frame(y)
  let animate=false
  for(const a of entries){
   const show=a.ghost||visible(a)
   if(a.root.visible!==show){a.root.visible=show;dirty()}
   if(a.fade)a.fade.value=y>=a.limit?1:0
   if(a.crown)for(const mesh of a.crown)if(mesh.visible!==(y>=a.limit)){mesh.visible=!mesh.visible;dirty()}
   if(!a.root.visible||!a.fx||a.ghost)continue
   const active=a.lights.some(s=>s.on)&&visibleFire(a)
   a.fx.mesh.visible=active
   if(a.stack){
    const plume=a.stack.mesh
    const old=a.stack.body.geometry
    plume.visible=a.stack.cut(limit())&&active
    if(old!==a.stack.body.geometry)tagZone(a.stack.body,a.zone)
    if(active)plume.material.uniforms.time.value=now*.001
   }
   if(active){a.fx.update(now*.001);animate=true}
  }
  return animate
 }
 function ready(count){
  for(const a of entries)if(!a.ghost){
   if(count){count.total++;if(a.pending)count.pending++}
   else if(a.pending)return false
  }
  return grove.ready(count)
 }
 function exposeUpper(visit){for(const a of entries)if(a.level&&a.level!==2&&!a.ghost)visit(a.root)}
 return {exposeUpper,sync,clear,beginReuse,endReuse,remove,add,move,resetMoves,frame,ready,woodland:grove.occluders,scenery:grove.scenery,*solids(){for(const {a,m} of solids)if(visible(a)&&m.visible)yield m},*flames(){for(const a of entries)if(a.root.visible&&a.fx&&!a.ghost){yield a.fx;if(a.stack)yield a.stack}},diagnostics:()=>({forest:grove.stats(),props:entries.size+grove.stats().instances,effects:[...entries].filter(a=>!a.ghost&&a.fx?.mesh.visible&&a.root.visible).length,enabled:[...entries].flatMap(a=>a.lights).filter(s=>s.on).length}),targets:()=>targets.filter(t=>visible(t.a)).map(t=>t.m).concat([...grove.scenery()])}
}
