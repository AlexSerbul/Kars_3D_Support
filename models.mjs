import {loganCrown,attachCrown} from './logan.mjs'
import {figureFinish} from './grim.mjs'
import {modelURL} from './environment.mjs'
import {shapeOptions} from './base-choice.mjs'
import * as T from './three.module.js'
import {resolveAsset,id,defaultMini,miniaturePath} from './scene.mjs'
import {applyTokenBase} from './token-base.mjs'
import {attachWraith} from './wraith.mjs'
const cache=new Map(),active=new WeakMap()
const clamp=(x,lo,hi,def)=>Number.isFinite(x)?Math.min(hi,Math.max(lo,x)):def
const local=key=>typeof key==='string'&&/^(?:modules|worlds|assets)\/(?:[\p{L}\p{N} _().-]|%20)+(?:\/(?:[\p{L}\p{N} _().-]|%20)+)*$/u.test(key)&&!key.split('/').some(p=>p==='.'||p==='..')
const file=key=>resolveAsset(key)??(local(key)&&/\.glb$/i.test(key)?key:null)
const maps=new Map()
import {bounded,download} from './transfer.mjs'
// Preloading never populates the live model cache until a renderer
// claims the asset. Limit speculative retention across scene changes.
const staged=new Map()
let stagedBytes=0
function claim(url){
 const entry=staged.get(url)
 if(!entry)return
 stagedBytes-=entry.weight
 staged.delete(url)
 return entry
}
export async function stageAsset(url){
 if(staged.has(url))return staged.get(url).promise
 if(cache.has(url)||maps.has(url))return
 const entry={size:0,weight:0}
 const model=/[.]glb$/i.test(url)
 staged.set(url,entry)
 entry.promise=bounded((signal,touch)=>model?load(url,entry,signal,touch):readTexture(url,signal,touch)).catch(()=>null)
 const asset=await entry.promise
 if(staged.get(url)!==entry)return
 if(!asset){claim(url);return}
 entry.weight=model?entry.size:asset.image.width*asset.image.height*4
 stagedBytes+=entry.weight
 for(const [path,item] of staged){
  if(stagedBytes<=96*1024*1024&&staged.size<=96)break
  if(item.weight)claim(path)
 }
}
export function sceneDownloads(entries,figures){
 const paths=new Set()
 function add(url){
  if(url&&/[.]glb$/i.test(url)&&!cache.has(url))paths.add(url)
 }
 for(const entry of entries)add(modelURL(entry))
 for(const model of figures){
  const url=file(miniaturePath(model?.asset))
  add(url)
  if(!url||url===defaultMini)continue
  const path=model?.texture
  if(local(path)&&/[.](png|jpe?g|webp)$/i.test(path)&&!maps.has(path))paths.add(path)
 }
 return paths
}
function override(path){
 if(!local(path)||!/[.](png|jpe?g|webp)$/i.test(path))return null
 if(!maps.has(path)){
  const prior=claim(path)
  const read=()=>bounded((signal,touch)=>readTexture(path,signal,touch))
  maps.set(path,(prior?prior.promise.then(data=>data??read()):read()).catch(()=>{maps.delete(path);return null}))
 }
 return maps.get(path)
}
async function readTexture(path,signal,touch){
  const image=await download(path,signal,touch,16777216)
  if(image.size>16777216||!/^image\/(png|jpeg|webp)$/i.test(image.type))throw Error('Unsupported texture')
  const data=await createImageBitmap(image,{colorSpaceConversion:'none',premultiplyAlpha:'none'})
  if(signal.aborted){data.close();return null}
  if(Math.max(data.width,data.height)>4096){data.close();throw Error('Oversize texture')}
  const tex=new T.Texture(data)
  tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;tex.needsUpdate=true
  return tex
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
 // A cohort may share one metres-to-tabletop ratio. Do not normalize
 // each member back to the same height or change existing v1 assets.
 const reference=meta.referenceHeight
 const height=Number.isFinite(reference)&&reference>=n/4&&reference<=n*4?reference:n
 return {height,x:c[0],z:c[1]}
}
async function load(url,entry,signal,touch){
 const [{GLTFLoader},{clone},blob]=await Promise.all([
  import('./GLTFLoader.js'),import('./SkeletonUtils.js'),download(url,signal,touch,33554432)
 ])
 const buffer=await blob.arrayBuffer()
 const json=inspectGLB(buffer)
 const meta=json.scenes?.[json.scene??0]?.extras?.karsMiniature
 const manager=new T.LoadingManager()
 manager.setURLModifier(uri=>{if(!uri.startsWith('blob:'))throw Error('Embedded resources only');return uri})
 const {scene}=await new GLTFLoader(manager).parseAsync(buffer,'')
 signal.throwIfAborted()
 const bounds=new T.Box3().setFromObject(scene)
 if(bounds.isEmpty()||!(bounds.max.y>bounds.min.y))throw Error('Empty model')
 entry.ready=true;entry.size=buffer.byteLength
 return {scene,bounds,crown:loganCrown(json,buffer),wraith:json.scenes?.[json.scene??0]?.extras?.karsEffect==='invidiak-v1',fit:miniatureFit(meta,bounds),clone,ground:new Map()}
}
function get(url){
 if(!cache.has(url)||cache.get(url).retryAt<performance.now()){
  const prior=claim(url),entry=prior??{size:0}
  cache.set(url,entry)
  const read=()=>bounded((signal,touch)=>load(url,entry,signal,touch))
  entry.promise=(prior?prior.promise.then(asset=>asset??read()):read()).catch(error=>{
   entry.failed=true;entry.retryAt=performance.now()+5000
   console.warn('Kars model unavailable',url,error)
   return null
  })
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
export function animateTokenEffects(pawns,frustum,now){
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
function disposeEntry(old){
 old?.group?.removeFromParent()
 old?.cleanup.forEach(fn=>fn())
 old?.group?.traverse(o=>{o.skeleton?.dispose();if(o.userData.normal)o.material.dispose();if(o.userData.ownedMaterial)(o.userData.normal??o.material).dispose()})
}
export function release(pawn){
 disposeEntry(active.get(pawn))
 active.delete(pawn)
 pawn.children[2].visible=true
}
export function dress(pawn,t,refresh){
 const cfg=t.model??{},url=t.team===3?null:file(miniaturePath(cfg.asset))
 const base=Array.isArray(cfg.candidates)?cfg.original:null,baseURL=base&&file(miniaturePath(base.asset))
 if(t.team!==3&&base){
  if(url&&!cache.has(url))get(url)
  if(baseURL&&!cache.has(baseURL))get(baseURL)
  for(const path of cfg.candidates){
   const target=file(miniaturePath(path))
   if(target&&!cache.has(target))get(target)
  }
 }
 const show=cfg.showBase!==false
 applyTokenBase(pawn,t)
 pawn.children[2].position.y=t.height*(show?.55:.45)
 const signature=JSON.stringify([url,base,cfg.texture,show,cfg.scale,cfg.offsetX,cfg.offsetY,cfg.offsetZ,cfg.yaw,t.pose==='prone',t.ghost])
 if(active.get(pawn)?.signature===signature)return
 const old=active.get(pawn)
 const keep=!!(url&&old?.group&&old.ghost===!!t.ghost&&(base||old.dynamic))
 if(!keep)release(pawn)
 const entry={signature,cleanup:[],dynamic:!!base,ghost:!!t.ghost}
 if(keep){
  entry.group=old.group;entry.cleanup=old.cleanup;entry.wake=old.wake
 }
 active.set(pawn,entry)
 for(const m of pawn.children.slice(0,3)){
  m.material.transparent=!!t.ghost;m.material.opacity=t.ghost ? .36 : 1;m.castShadow=!t.ghost
 }
 if(base&&baseURL!==defaultMini)override(base.texture)
 if(!url||!/[.]glb$/i.test(url))return
 entry.pending=true
 pawn.children[2].visible=false
 Promise.all([get(url),url===defaultMini?null:override(cfg.texture)]).then(([asset,texture])=>{
  if(active.get(pawn)!==entry)return
  if(!asset&&base&&baseURL!==url){
   dress(pawn,{...t,model:base},refresh)
   const fallback=active.get(pawn)
   fallback.signature=signature
   fallback.dynamic=true
   return
  }
  if(keep){disposeEntry(entry);entry.group=entry.wake=null;entry.cleanup=[]}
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
   group.rotation.y=group.userData.offsetYaw+(pawn.userData.facingYaw??pawn.userData.nativeYaw??-T.MathUtils.degToRad(t.rotation||0))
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
   m.material=figureFinish(m.material,!!m.userData.ownedMaterial)
  })
  pawn.children[2].visible=false
  if((asset.wraith||asset.crown)&&!t.ghost){
   const wake=asset.crown?attachCrown(offset):attachWraith(offset,pawn.userData.id)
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
 const content='<label>GLB path or registered key <input name="asset"></label><label>Scale <input type="number" min=".1" max="4" step=".01" name="scale"></label><label>Facing offset <input name="yaw" type="number" min="-360" max="360"></label><label>Base <select name="base">'+shapeOptions+'</select></label>'
 const result=await foundry.applications.api.DialogV2.prompt({window:{title:'3D miniature'},content,
 render:(event,dialog)=>{for(const [k,v] of Object.entries({asset:'',scale:1,yaw:0,base:'world',...cfg})){
  const el=dialog.element.querySelectorAll('input,select')
  for(const field of el)if(field.name===k)field.value=v
 }},
 ok:{label:'Save',callback:(e,b)=>Object.fromEntries(new FormData(b.form))},rejectClose:false})
 if(!result)return
 if(result.asset&&!file(result.asset))return ui.notifications.warn('Use a registered model or a local GLB under modules, worlds or assets.')
 await t.document.setFlag(id,'miniature',{...cfg,...result,scale:Number(result.scale),yaw:Number(result.yaw)})
}

export function propModel(entry){
 const url=modelURL(entry)
 return url?get(url):Promise.resolve(null)
}
