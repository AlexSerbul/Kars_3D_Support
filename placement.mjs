import {modelFor} from './forms.mjs'
import {miniaturePreview} from './preview.mjs'
import {id,smallFigure} from './scene.mjs'
import {previewChoice} from './wildcard.mjs'

// Browsers protect drag data during dragover. Read only a local Actor UUID
// during dragstart and never import a compendium entry just to preview it.
export function placement(v,playing,basis,levelAt){
 const preview=miniaturePreview(v)
 let state
 const enabled=()=>game.user.isGM&&playing()&&game.user.can('TOKEN_CREATE')
 function clear(){state=null;preview.clear()}
 function paint(s){
  if(s!==state||!s.token||!s.dest||!s.model)return
  if(!enabled()||canvas.scene!==s.scene)return clear()
  const token=s.token,board=basis(),target=board.toBoard(s.dest)
  const pos=CONFIG.Token.objectClass._getDropActorPosition(token,target,{snap:s.snap})
  const center=token.getCenterPoint({...pos,width:token.width,height:token.height,shape:token.shape})
  const point=board.fromBoard(center.x,center.y,pos.elevation??target.elevation)
  const ft=canvas.grid.distance
  preview.show({id:'actor-placement',height:Math.max(token.depth||0,token.width)*ft,
   diameter:token.width*ft,small:smallFigure({actor:s.actor},game.system.id),
   model:s.model,rotation:token.rotation||0,pose:'idle'},point)
 }
 async function begin(e){
  clear()
  if(!enabled()||!e.dataTransfer)return
  const data=foundry.applications.ux.TextEditor.implementation.getDragEventData(e)
  if(data?.type!=='Actor'||!(/^(Actor\.|Compendium\.)/.test(data.uuid)))return
  const s=state={scene:canvas.scene,uuid:data.uuid}
  try{
   const actor=s.actor=await fromUuid(s.uuid)
   if(state!==s||!actor?.isOwner||actor.documentName!=='Actor')return
   s.token=await actor.getTokenDocument({},{parent:s.scene})
   if(state!==s)return
   const cfg=s.token.flags?.[id]?.miniature??{}
   s.choice=await previewChoice(s.scene,cfg.asset)
   s.model=modelFor(s.token,s.choice?{...cfg,asset:s.choice.asset}:cfg,actor)
   paint(s)
  }catch{if(state===s)clear()}
 }
 window.addEventListener('dragstart',e=>begin(e).catch(clear))
 window.addEventListener('dragend',clear)
 window.addEventListener('blur',clear)
 window.addEventListener('drop',clear)
 window.addEventListener('keydown',e=>{if(e.key==='Escape')clear()})
 function leave(){if(state)state.dest=null;preview.clear()}
 v.surface.addEventListener('dragleave',leave)
 v.surface.addEventListener('dragover',e=>{
  if(!state||!enabled())return
  const dest=v.walkPoint(e,0)
  if(!dest||levelAt(dest.y)!==canvas.level.id)return leave()
  state.dest=dest;state.snap=!e.shiftKey
  try{paint(state)}catch{leave()}
 })
 return {clear,take(data){
  const choice=state?.uuid===data.uuid&&state?.scene===canvas.scene?state?.choice:null
  clear()
  return choice
 }}
}
