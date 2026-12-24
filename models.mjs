import * as T from './three.module.js'
import {resolveAsset,id} from './scene.mjs'
const cache=new Map(),active=new WeakMap()
const clamp=(x,lo,hi,def)=>Number.isFinite(x)?Math.min(hi,Math.max(lo,x)):def
const file=key=>resolveAsset(key)??(/^(?:modules|worlds|assets)\/(?:[\w-]+\/)*[\w-]+\.glb$/i.test(key)?key:null)
export function assetStats(){
 const list=Array.from(cache.values())
 return {requested:list.length,failed:list.filter(e=>e.failed).length,loaded:list.filter(e=>e.ready).length,bytes:list.reduce((n,x)=>n+x.size,0)}
}
export function inspectGLB(buffer){
 const d=new DataView(buffer)
 if(d.byteLength>32*1024*1024||d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==d.byteLength||d.getUint32(16,true)!==0x4e4f534a)throw Error('Invalid GLB')
 const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,d.getUint32(12,true))))
 if(json.buffers?.length!==1||json.buffers[0].uri!=null||json.images?.some(i=>i.uri!=null||!['image/png','image/jpeg','image/webp'].includes(i.mimeType)))throw Error('Only embedded GLB resources supported')
 return json
}
async function load(url,entry){
 const [{GLTFLoader},{clone}]=await Promise.all([import('./GLTFLoader.js'),import('./SkeletonUtils.js')])
 const response=await fetch(globalThis.foundry?.utils?.getRoute?.(url)??url,{mode:'same-origin',redirect:'error',signal:AbortSignal.timeout(15000)})
 if(!response.ok||Number(response.headers.get('Content-Length'))>33554432)throw Error('Model unavailable')
 const buffer=await response.arrayBuffer()
 inspectGLB(buffer)
 const manager=new T.LoadingManager()
 manager.setURLModifier(uri=>{if(!uri.startsWith('blob:'))throw Error('Embedded resources only');return uri})
 const {scene,animations}=await new GLTFLoader(manager).parseAsync(buffer,'')
 const bounds=new T.Box3().setFromObject(scene)
 if(bounds.isEmpty()||!(bounds.max.y>bounds.min.y))throw Error('Empty model')
 entry.ready=true;entry.size=buffer.byteLength
 return {scene,animations,bounds,clone}
}
function get(url){
 if(!cache.has(url)){
  const entry={size:0}
  cache.set(url,entry)
  entry.promise=load(url,entry).catch(()=>{entry.failed=true;return null})
 }
 return cache.get(url).promise
}
export function release(pawn){
 const old=active.get(pawn)
 old?.group?.removeFromParent()
 old?.group?.traverse(o=>{o.skeleton?.dispose();if(o.userData.ghostMaterial||o.userData.normal)o.material.dispose()})
 active.delete(pawn)
 pawn.children[2].visible=true
}
const bases={round:new T.CylinderGeometry(.5,.5,1,40),square:new T.BoxGeometry(1,1,1),hex:new T.CylinderGeometry(.5,.5,1,6)}
export function dress(pawn,t,refresh){
 const cfg=t.model??{},url=file(cfg.asset),base=Object.hasOwn(bases,cfg.base)?cfg.base:'round'
 for(const m of pawn.children.slice(0,2))m.geometry=bases[base]
 const signature=JSON.stringify([url,cfg.scale,cfg.yaw,t.rotation,t.pose,t.ghost])
 if(active.get(pawn)?.signature===signature)return
 release(pawn)
 const entry={signature}
 active.set(pawn,entry)
 for(const m of pawn.children.slice(0,3)){
  m.material.transparent=!!t.ghost;m.material.opacity=t.ghost ? .36 : 1;m.castShadow=!t.ghost
 }
 if(!url?.endsWith('.glb'))return
 get(url).then(asset=>{
  if(!asset||active.get(pawn)!==entry)return
  const {scene,bounds,animations,clone}=asset
  const group=new T.Group(),model=clone(scene),offset=new T.Group()
  const scale=t.height*.9*clamp(cfg.scale,.1,4,1)/(bounds.max.y-bounds.min.y)
  offset.scale.setScalar(scale)
  offset.position.set(-(bounds.min.x+bounds.max.x)*scale/2,-bounds.min.y*scale,-(bounds.min.z+bounds.max.z)*scale/2)
  offset.add(model);group.add(offset)
  const clip=animations.find(c=>c.name.toLowerCase().includes(t.pose))
  if(clip){
   const mixer=new T.AnimationMixer(model)
   mixer.clipAction(clip).play()
   mixer.setTime(clip.duration*.5)
  }else if(t.pose==='prone'){
   offset.rotation.x=Math.PI/2
   offset.position.y=0
  }else if(t.pose==='combat')offset.rotation.x=.13
  group.rotation.y=T.MathUtils.degToRad(clamp(cfg.yaw,-360,360,0)-(t.rotation||0))
  group.position.y=t.height*.1-new T.Box3().setFromObject(group).min.y
  model.traverse(m=>{
   if(!m.isMesh)return
   m.castShadow=!t.ghost;m.receiveShadow=true
   if(t.ghost){
    m.material=m.material.clone();m.material.transparent=true;m.material.opacity=.36
    m.userData.ghostMaterial=true
   }
  })
  pawn.children[2].visible=false
  group.userData.figure=true;entry.group=group;pawn.add(group);refresh()
 }).catch(()=>{if(active.get(pawn)===entry)release(pawn)})
}
export async function configure(t){
 if(!t||!game.user.isGM)return ui.notifications.warn('Select one miniature as GM.')
 const cfg=t.document.getFlag(id,'miniature')??{}
 const content='<label>GLB path or registered key <input name="asset"></label><label>Scale <input type="number" min=".1" max="4" step=".01" name="scale"></label><label>Facing offset <input name="yaw" type="number" min="-360" max="360"></label><label>Base <select name="base"><option>round</option><option>square</option><option>hex</option></select></label>'
 const result=await foundry.applications.api.DialogV2.prompt({window:{title:'3D miniature'},content,
 render:(event,dialog)=>{for(const [k,v] of Object.entries({asset:'',scale:1,yaw:0,base:'round',...cfg})){
  const el=dialog.element.querySelectorAll('input,select')
  for(const field of el)if(field.name===k)field.value=v
 }},
 ok:{label:'Save',callback:(e,b)=>Object.fromEntries(new FormData(b.form))},rejectClose:false})
 if(!result)return
 if(result.asset&&!file(result.asset)?.endsWith('.glb'))return ui.notifications.warn('Use a registered model or a local GLB under modules, worlds or assets.')
 await t.document.setFlag(id,'miniature',{...result,scale:Number(result.scale),yaw:Number(result.yaw)})
}
