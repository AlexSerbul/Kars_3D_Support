import {id,defaultMini,miniaturePath} from './scene.mjs'

const normalize=s=>s.replace(/%20/gi,' ')
const valid=s=>/^(?:modules|worlds|assets)\/[\p{L}\p{N} _()./-]+$/u.test(s)&&s.split('/').every(x=>x&&x!=='.'&&x!=='..')
export function modelFolder(value){
 if(typeof value!=='string'||!value.endsWith('/'))return null
 const folder=normalize(value.slice(0,-1))
 return valid(folder)?folder:null
}
export async function chooseModel(value,user,picker,previous=null){
 const folder=modelFolder(value)
 if(!folder||!user.can('FILES_BROWSE'))return defaultMini
 let timer
 try{
  const response=await Promise.race([
   picker.browse('data',folder,{extensions:['.glb','.GLB']}),
   new Promise(resolve=>{timer=setTimeout(()=>resolve(null),4000)})
  ])
  const files=new Set()
  for(const entry of response?.files??[]){
   if(typeof entry!=='string')continue
   const path=normalize(entry)
   if(valid(path)&&path.slice(0,path.lastIndexOf('/'))===folder&&/\.glb$/i.test(path)&&miniaturePath(path)===path)files.add(path)
  }
  if(files.size>1&&typeof previous==='string')files.delete(normalize(previous))
  return [...files][Math.floor(Math.random()*files.size)]??defaultMini
 }catch{return defaultMini}
 finally{clearTimeout(timer)}
}

// Only one outstanding placement per scene and folder on this client. Read
// the persisted choice after earlier creations settle, including after reload.
const queues=new WeakMap(),recent=new WeakMap()
function sequence(scene,folder,fn){
 let slots=queues.get(scene)
 if(!slots)queues.set(scene,slots=new Map())
 const pending=(slots.get(folder)??Promise.resolve()).catch(()=>{}).then(fn)
 slots.set(folder,pending)
 return pending.finally(()=>{if(slots.get(folder)===pending)slots.delete(folder)})
}
function latest(scene,folder){
 let previous=null,serial=0
 for(const token of scene.tokens.contents){
  const flags=token.flags?.[id],asset=flags?.miniature?.asset
  if(typeof asset!=='string'||modelFolder(asset.slice(0,asset.lastIndexOf('/')+1))!==folder)continue
  const order=Number.isSafeInteger(flags.folderRoll)?flags.folderRoll:0
  if(order>=serial){serial=order;previous=asset}
 }
 const memory=recent.get(scene)?.get(folder)
 return memory&&memory.serial>serial?memory:{previous,serial}
}

// The ordinary v14 Actor drop has no asynchronous hook between preparing the
// token and sending its creation. Only folder drops use this parallel path.
export async function previewChoice(scene,path){
 const key=modelFolder(path)
 if(!key||!game.user.isGM)return null
 return sequence(scene,key,async()=>{
  const {previous,serial}=latest(scene,key)
  const asset=await chooseModel(path,game.user,foundry.applications.apps.FilePicker.implementation,previous)
  return {asset,key,previous,serial}
 })
}
export async function placeFolder(event,data,current,choice){
 if(!data.uuid||!game.user.can('TOKEN_CREATE')||!canvas.dimensions.rect.contains(data.x,data.y))return false
 const scene=canvas.scene
 let actor=data.uuid.startsWith('Actor.')?game.actors.get(data.uuid.slice(6)):await fromUuid(data.uuid)
 const path=()=>actor?.prototypeToken?.flags?.[id]?.miniature?.asset
 const folder=path()
 if(!current())return true
 if(!modelFolder(folder)||!actor.isOwner)return false
 if(actor.inCompendium){
  actor=await CONFIG.Actor.documentClass.create(game.actors.fromCompendium(actor),{fromCompendium:true})
 }
 const allowed=()=>current()&&canvas.scene===scene&&game.actors.get(actor?.id)===actor&&actor?.isOwner&&game.user.can('TOKEN_CREATE')&&path()===folder
 if(!allowed())return true
 const key=modelFolder(folder)
 return sequence(scene,key,async()=>{
  if(!allowed())return true
  const {previous,serial}=latest(scene,key)
  const asset=choice?.key===key&&choice.previous===previous&&choice.serial===serial&&game.user.can('FILES_BROWSE')?choice.asset:await chooseModel(folder,game.user,foundry.applications.apps.FilePicker.implementation,previous)
  if(!allowed())return true
  const token=await actor.getTokenDocument({
   hidden:game.user.isGM&&event.altKey,sort:Math.max(canvas.tokens.getMaxSort()+1,0)
  },{parent:scene})
  if(!allowed())return true
  const pos=CONFIG.Token.objectClass._getDropActorPosition(token,{x:data.x,y:data.y,elevation:data.elevation},{snap:!event.shiftKey})
  token.updateSource({...pos,['flags.'+id+'.miniature.asset']:asset,['flags.'+id+'.folderRoll']:serial+1})
  canvas.tokens.activate()
  const placed=await token.constructor.create(token,{parent:scene})
  if(placed&&asset!==defaultMini){
   if(!recent.has(scene))recent.set(scene,new Map())
   recent.get(scene).set(key,{previous:asset,serial:serial+1})
  }
  return true
 })
}
