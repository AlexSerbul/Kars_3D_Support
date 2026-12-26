import {coreName,legacyName,fitLegacy,zoneColor} from './legacy.mjs'
import {footprint} from './navigation.mjs'
import {missingProp} from './missing-prop.mjs'
import {chimney} from './chimney.mjs'
import {taper} from './leader.mjs'
import * as T from './three.module.js'
import {catalog} from './core-index.mjs'
import {sources,enabled} from './prop-light.mjs'
import {propModel} from './models.mjs'
import {propInstance} from './prop-zones.mjs'
import {attachFire} from './fire.mjs'

import {woodland} from './copse.mjs'
import {crownLine} from './tree-size.mjs'
export function propLayer({scene,invalidate,apply,dirty,visible,visibleFire,editing,eye,tagZone}){
 const grove=woodland({scene,dirty,apply,invalidate,visible})
 const entries=new Set(),targets=[],solids=[]
 let docs=null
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
 function clear(ghost){
  for(const a of entries)if(a.ghost===ghost){
   a.stack?.dispose()
   a.root.removeFromParent()
   for(const geometry of a.zones??[])geometry.dispose()
   if(a.inst){if(a.inst.fallback)a.fx?.dispose();a.inst.dispose()}
   else a.fx?.dispose()
   entries.delete(a)
  }
  if(!ghost){targets.length=solids.length=0;docs=null;grove.clear()}
 }
 function add(f,level,sides,ghost,emitters,zone=0){
  const spec=catalog.get(coreName(f)),old=legacyName(f)
  if(!spec&&f.asset!=='Light')return false
  if(!ghost&&!editing()&&spec?.category==='forest'&&!sides&&!spec.fire.length&&!f.overrides&&!f.colors&&!f.tint&&!f.roll){
   grove.add(spec,f,level);return true
  }
  const {center:p,scale,heading}=f.mount
  const root=new T.Group()
  root.position.set(p.x,p.y,-p.z);root.rotation.y=heading;root.scale.setScalar(scale/(spec ? .3048 : 1))
  const lights=ghost?[]:sources(f).map(s=>({...s,level,sides,position:new T.Vector3(s.point.x,s.point.y,-s.point.z),
   on:true,pigment:s.color,color:new T.Color(s.color),distance:s.range,intensity:s.power}))
  emitters.push(...lights)
  const a={root,level,sides,lights,ghost}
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
   if(model&&old)fitLegacy(root,inst.object,f,spec,footprint(f))
   if(!model){
    inst.fallback=true;root.scale.setScalar(scale)
    if(old==='Torch'&&!ghost)inst.fire=attachFire(T,inst.object,{fire:[{position:[0,1.37,-.58],height:1.12,kind:'blaze'}]})
   }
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
     m.material.color.lerp(new T.Color(0x8effdb),.48);m.material.transparent=true;m.material.opacity=.49;m.material.depthWrite=false
    }else{
     m.castShadow=m.receiveShadow=true;m.userData.propHost=f.id
     if(old){
      solids.push({a,m})
      // Keep per-instance reveal IDs off the shared GLB template.
      if(zone){
       m.geometry=m.geometry.clone()
       ;(a.zones??=[]).push(m.geometry)
       tagZone(m,zone)
      }
     }
     targets.push({a,m});apply(m)
    }
   })
   for(const s of lights)a.fx?.setEnabled(s.i,s.on)
   root.updateMatrixWorld(true);dirty();invalidate()
  }).catch(e=>console.warn('Core prop failed',e)).finally(()=>{
   a.pending=false
   if(entries.has(a))invalidate()
  })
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
    plume.visible=active
    if(active)plume.material.uniforms.time.value=now*.001
   }
   if(active){a.fx.update(now*.001);animate=true}
  }
  return animate
 }
 function ready(){
  for(const a of entries)if(!a.ghost&&a.pending)return false
  return grove.ready()
 }
 return {sync,clear,add,frame,ready,*solids(){for(const {a,m} of solids)if(visible(a)&&m.visible)yield m},*flames(){for(const a of entries)if(a.root.visible&&a.fx&&!a.ghost){yield a.fx;if(a.stack)yield a.stack}},diagnostics:()=>({forest:grove.stats(),props:entries.size+grove.stats().instances,effects:[...entries].filter(a=>!a.ghost&&a.fx?.mesh.visible&&a.root.visible).length,enabled:[...entries].flatMap(a=>a.lights).filter(s=>s.on).length}),targets:()=>targets.filter(t=>visible(t.a)).map(t=>t.m)}
}
