import {id,defaultMini,miniaturePath} from './scene.mjs'

const normalize=s=>s.replace(/%20/gi,' ')
const valid=s=>/^(?:modules|worlds|assets)\/[\p{L}\p{N} _()./-]+$/u.test(s)&&s.split('/').every(x=>x&&x!=='.'&&x!=='..')
export function modelFolder(value){
 if(typeof value!=='string'||!value.endsWith('/'))return null
 const folder=normalize(value.slice(0,-1))
 return valid(folder)?folder:null
}
export async function chooseModel(value,user,picker){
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
  return [...files][Math.floor(Math.random()*files.size)]??defaultMini
 }catch{return defaultMini}
 finally{clearTimeout(timer)}
}

// The ordinary v14 Actor drop has no asynchronous hook between preparing the
// token and sending its creation. Only folder drops use this parallel path.
export async function placeFolder(event,data,current){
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
 const asset=await chooseModel(folder,game.user,foundry.applications.apps.FilePicker.implementation)
 if(!allowed())return true
 const token=await actor.getTokenDocument({
  hidden:game.user.isGM&&event.altKey,sort:Math.max(canvas.tokens.getMaxSort()+1,0)
 },{parent:scene})
 if(!allowed())return true
 const pos=CONFIG.Token.objectClass._getDropActorPosition(token,{x:data.x,y:data.y,elevation:data.elevation},{snap:!event.shiftKey})
 token.updateSource({...pos,['flags.'+id+'.miniature.asset']:asset})
 canvas.tokens.activate()
 await token.constructor.create(token,{parent:scene})
 return true
}
