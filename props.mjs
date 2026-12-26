import {taper} from './leader.mjs'
import * as T from './three.module.js'
import {catalog} from './core-index.mjs'
import {sources,enabled} from './prop-light.mjs'
import {propModel} from './models.mjs'
import {propInstance} from './prop-zones.mjs'
import {attachFire} from './fire.mjs'

import {woodland} from './copse.mjs'
import {crownLine} from './tree-size.mjs'
export function propLayer({scene,invalidate,apply,dirty,visible,visibleFire,editing,eye}){
 const grove=woodland({scene,dirty,apply,invalidate,visible})
 const entries=new Set(),targets=[]
 let docs=null
 function sync(documents){
  docs=documents
  for(const item of entries)for(const s of item.lights){
   const d=docs?.get(s.key)
   s.on=!docs||enabled(d)
   s.distance=d?Math.max(d.config.dim,d.config.bright):s.range
   s.color.set(typeof d?.config.color==='string'?d.config.color:d?.config.color!=null?Number(d.config.color):s.pigment)
   item.fx?.setEnabled(s.i,s.on)
  }
  invalidate()
 }
 function clear(ghost){
  for(const a of entries)if(a.ghost===ghost){
   a.root.removeFromParent()
   if(a.inst)a.inst.dispose()
   else a.fx?.dispose()
   entries.delete(a)
  }
  if(!ghost){targets.length=0;docs=null;grove.clear()}
 }
 function add(f,level,sides,ghost,emitters){
  const spec=catalog.get(f.asset)
  if(!spec&&!['Torch','Light'].includes(f.asset))return false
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
  if(!spec){
   if(f.asset==='Torch'&&!ghost)a.fx=attachFire(T,root,{fire:[{position:[0,1.37,-.58],height:1.12,kind:'blaze'}]})
   return true
  }
  a.pending=true
  propModel(spec).then(model=>{
   if(!entries.has(a))return
   if(!model)throw Error('Missing core prop '+spec.id)
   const inst=a.inst=propInstance(T,model.scene,spec)
   root.add(inst.object);a.fx=inst.fire
   if(spec.tree&&!ghost&&!editing()){
    a.limit=crownLine(spec.tree,scale,p.y);a.crown=[]
    inst.object.traverse(m=>{if(m.isMesh&&spec.tree.upper.includes(m.material.name))a.crown.push(m)})
   }
   if(ghost)inst.fire?.dispose()
   inst.object.traverse(m=>{
    if(!m.isMesh||m.userData.karsEffect)return
    if(m.material.name==="leader"&&a.crown){a.fade=taper(m,spec);a.crown=a.crown.filter(x=>x!==m)}
    if(ghost){
     m.material.color.set(0x8effdb);m.material.transparent=true;m.material.opacity=.49;m.material.depthWrite=false
    }else{
     m.castShadow=m.receiveShadow=true;m.userData.propHost=f.id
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
   if(active){a.fx.update(now*.001);animate=true}
  }
  return animate
 }
 function ready(){
  for(const a of entries)if(!a.ghost&&a.pending)return false
  return grove.ready()
 }
 return {sync,clear,add,frame,ready,*flames(){for(const a of entries)if(a.root.visible&&a.fx&&!a.ghost)yield a.fx},diagnostics:()=>({forest:grove.stats(),props:entries.size+grove.stats().instances,effects:[...entries].filter(a=>!a.ghost&&a.fx?.mesh.visible&&a.root.visible).length,enabled:[...entries].flatMap(a=>a.lights).filter(s=>s.on).length}),targets:()=>targets.filter(t=>visible(t.a)).map(t=>t.m)}
}
