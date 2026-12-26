import * as T from './three.module.js'
import {resolveAsset,id,defaultMini,miniaturePath} from './scene.mjs'
import {attachWraith} from './wraith.mjs'
const cache=new Map(),active=new WeakMap()
const clamp=(x,lo,hi,def)=>Number.isFinite(x)?Math.min(hi,Math.max(lo,x)):def
const local=key=>typeof key==='string'&&/^(?:modules|worlds|assets)\/(?:[\p{L}\p{N} _().-]|%20)+(?:\/(?:[\p{L}\p{N} _().-]|%20)+)*$/u.test(key)&&!key.split('/').some(p=>p==='.'||p==='..')
const file=key=>resolveAsset(key)??(local(key)&&/\.glb$/i.test(key)?key:null)
const maps=new Map()
// Include imports, parsing and image decode in the existing network budget.
// Late decode completion never attaches to a fallback already on screen.
async function bounded(work){
 const signal=AbortSignal.timeout(15000)
 let abort
 const failed=new Promise((_,reject)=>{
  abort=()=>reject(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
 })
 try{return await Promise.race([work(signal),failed])}
 finally{signal.removeEventListener('abort',abort)}
}
function override(path){
 if(!local(path)||!/[.](png|jpe?g|webp)$/i.test(path))return null
 if(!maps.has(path))maps.set(path,bounded(async signal=>{
  const url=globalThis.foundry?.utils?.getRoute?.(path)??path
  const r=await fetch(url,{mode:'same-origin',redirect:'error',signal})
  if(!r.ok||Number(r.headers.get('Content-Length'))>16777216)throw Error('Texture unavailable')
  const image=await r.blob()
  if(image.size>16777216||!/^image\/(png|jpeg|webp)$/i.test(image.type))throw Error('Unsupported texture')
  const data=await createImageBitmap(image,{colorSpaceConversion:'none',premultiplyAlpha:'none'})
  if(signal.aborted){data.close();return null}
  if(Math.max(data.width,data.height)>4096){data.close();throw Error('Oversize texture')}
  const tex=new T.Texture(data)
  tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true
  return tex
 }).catch(()=>{maps.delete(path);return null}))
 return maps.get(path)
}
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
// Authored in glTF scene metres, after node transforms. A crouch, helmet
// or extended weapon should not rescale the body or move its foot pivot.
export function miniatureFit(meta,bounds){
 const {min,max}=bounds,h=max.y-min.y
 const legacy={height:h,x:(min.x+max.x)/2,z:(min.z+max.z)/2}
 const c=meta?.center,n=meta?.nominalHeight
 if(meta?.version!==1||!Number.isFinite(n)||n<h/4||n>h*4||
    !Array.isArray(c)||c.length!==2||!c.every(Number.isFinite)||
    c[0]<min.x||c[0]>max.x||c[1]<min.z||c[1]>max.z)return legacy
 return {height:n,x:c[0],z:c[1]}
}
async function load(url,entry,signal){
 const [{GLTFLoader},{clone}]=await Promise.all([import('./GLTFLoader.js'),import('./SkeletonUtils.js')])
 const response=await fetch(globalThis.foundry?.utils?.getRoute?.(url)??url,{mode:'same-origin',redirect:'error',signal})
 if(!response.ok||Number(response.headers.get('Content-Length'))>33554432)throw Error('Model unavailable')
 const buffer=await response.arrayBuffer()
 const json=inspectGLB(buffer)
 const meta=json.scenes?.[json.scene??0]?.extras?.karsMiniature
 const manager=new T.LoadingManager()
 manager.setURLModifier(uri=>{if(!uri.startsWith('blob:'))throw Error('Embedded resources only');return uri})
 const {scene}=await new GLTFLoader(manager).parseAsync(buffer,'')
 signal.throwIfAborted()
 const bounds=new T.Box3().setFromObject(scene)
 if(bounds.isEmpty()||!(bounds.max.y>bounds.min.y))throw Error('Empty model')
 entry.ready=true;entry.size=buffer.byteLength
 return {scene,bounds,wraith:json.scenes?.[json.scene??0]?.extras?.karsEffect==='invidiak-v1',fit:miniatureFit(meta,bounds),clone,ground:new Map()}
}
function get(url){
 if(!cache.has(url)){
  const entry={size:0}
  cache.set(url,entry)
  entry.promise=bounded(signal=>load(url,entry,signal)).catch(()=>{entry.failed=true;return null})
 }
 return cache.get(url).promise
}
// A decoded image can be shared, but UVs and sampler state come from the original material.
const variants=new WeakMap()
function materialTexture(texture,source,entry){
 if(!source)return texture
 if(!variants.has(texture))variants.set(texture,new WeakMap())
 const bySource=variants.get(texture)
 if(!bySource.has(source)){
  const map=texture.clone()
  for(const key of ['mapping','channel','wrapS','wrapT','magFilter','minFilter','anisotropy','rotation','matrixAutoUpdate'])map[key]=source[key]
  for(const key of ['offset','repeat','center','matrix'])map[key].copy(source[key])
  map.needsUpdate=true
  bySource.set(source,{map,uses:0})
 }
 const variant=bySource.get(source)
 variant.uses++
 entry.cleanup.push(()=>{if(!--variant.uses){variant.map.dispose();bySource.delete(source)}})
 return variant.map
}
// Requests belong to the instance currently attached to the pawn. An old
// appearance, hidden token or previous scene cannot hold the curtain.
export function animateWraiths(pawns,frustum,now){
 let live=false
 for(const pawn of pawns.values()){
  const wake=active.get(pawn)?.wake
  if(!wake||!pawn.visible||!pawn.parent?.visible||!wake.fx.visible)continue
  wake.fx.updateWorldMatrix(true,false)
  if(!frustum.intersectsObject(wake.fx))continue
  wake.uniforms.time.value=now*.001
  live=true
 }
 return live
}
export function dressing(pawn){return active.get(pawn)?.pending===true}
export function release(pawn){
 const old=active.get(pawn)
 old?.group?.removeFromParent()
 old?.cleanup.forEach(fn=>fn())
 old?.group?.traverse(o=>{o.skeleton?.dispose();if(o.userData.normal)o.material.dispose();if(o.userData.ownedMaterial)(o.userData.normal??o.material).dispose()})
 active.delete(pawn)
 pawn.children[2].visible=true
}
const bases={round:new T.CylinderGeometry(.5,.5,1,40),square:new T.BoxGeometry(1,1,1),hex:new T.CylinderGeometry(.5,.5,1,6)}
export function dress(pawn,t,refresh){
 const cfg=t.model??{},url=t.team===3?null:file(miniaturePath(cfg.asset)),base=Object.hasOwn(bases,cfg.base)?cfg.base:'round'
 const show=cfg.showBase!==false
 for(const m of pawn.children.slice(0,2)){m.geometry=bases[base];m.visible=show}
 pawn.children[2].position.y=t.height*(show?.55:.45)
 const signature=JSON.stringify([url,cfg.texture,show,cfg.scale,cfg.offsetX,cfg.offsetY,cfg.offsetZ,cfg.yaw,t.rotation,t.pose==='prone',t.ghost])
 if(active.get(pawn)?.signature===signature)return
 release(pawn)
 const entry={signature,cleanup:[]}
 active.set(pawn,entry)
 for(const m of pawn.children.slice(0,3)){
  m.material.transparent=!!t.ghost;m.material.opacity=t.ghost ? .36 : 1;m.castShadow=!t.ghost
 }
 if(!url||!/[.]glb$/i.test(url))return
 entry.pending=true
 pawn.children[2].visible=false
 Promise.all([get(url),url===defaultMini?null:override(cfg.texture)]).then(([asset,texture])=>{
  if(active.get(pawn)!==entry)return
  if(!asset){pawn.children[2].visible=true;return}
  const {scene,bounds,fit,clone}=asset
  const group=new T.Group(),model=clone(scene),offset=new T.Group()
  const scale=t.height*.9*clamp(cfg.scale,.1,4,1)/fit.height
  offset.scale.setScalar(scale)
  offset.position.set(-fit.x*scale,-bounds.min.y*scale,-fit.z*scale)
  offset.add(model);group.add(offset)
  if(t.pose==='prone'){
   offset.rotation.x=Math.PI/2
   offset.position.y=0
  }
  group.userData.offsetYaw=T.MathUtils.degToRad(clamp(cfg.yaw,-360,360,0))
   group.rotation.y=group.userData.offsetYaw+(pawn.userData.facingYaw??-T.MathUtils.degToRad(t.rotation||0))
  // A tilted bounding box can put empty corners below the feet. Measure
   // actual vertices once per static asset and pose. Yaw never changes Y.
   const tilt=offset.rotation.x
   if(!asset.ground.has(tilt))asset.ground.set(tilt,new T.Box3().setFromObject(group,true).min.y/scale)
   group.position.y=(show?t.height*.1:0)-asset.ground.get(tilt)*scale
  // Apply after measuring the unshifted figure. Offsets travel with the
  // figure's yaw and stay in feet regardless of model scale.
  offset.position.x+=clamp(cfg.offsetX,-20,20,0)
  offset.position.z+=clamp(cfg.offsetY,-20,20,0)
  offset.position.y+=clamp(cfg.offsetZ,-20,20,0)
  model.traverse(m=>{
   if(!m.isMesh)return
   m.castShadow=!t.ghost;m.receiveShadow=true
   m.userData.id=pawn.userData.id
   if(texture||t.ghost){
    m.material=m.material.clone();m.userData.ownedMaterial=true
    if(texture)m.material.map=materialTexture(texture,m.material.map,entry)
    if(t.ghost){m.material.transparent=true;m.material.opacity=.36}
   }
  })
  pawn.children[2].visible=false
  if(asset.wraith&&!t.ghost){
   const wake=attachWraith(offset,pawn.userData.id)
   entry.cleanup.push(wake.dispose)
   entry.wake=wake
  }
  group.userData.figure=true;entry.group=group;pawn.add(group)
 }).catch(()=>{if(active.get(pawn)===entry)pawn.children[2].visible=true}).finally(()=>{
  entry.pending=false
  if(active.get(pawn)===entry)refresh()
 })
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
 if(result.asset&&!file(result.asset))return ui.notifications.warn('Use a registered model or a local GLB under modules, worlds or assets.')
 await t.document.setFlag(id,'miniature',{...cfg,...result,scale:Number(result.scale),yaw:Number(result.yaw)})
}

export function propModel(entry){
 return get('modules/kars-scene-editor/Core/'+entry.file)
}
