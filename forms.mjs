import {id,resolveAsset} from './scene.mjs'
import {isGhost} from './ghost.mjs'

export const identity=item=>item.sourceId??item._stats?.compendiumSource??item.flags?.core?.sourceId??item.uuid
const path=s=>typeof s==='string'&&s.length<1024&&/^(modules|worlds|assets)\/(?:[\p{L}\p{N} _().-]|%20)+(?:\/(?:[\p{L}\p{N} _().-]|%20)+)*\.glb$/iu.test(s)&&!s.split('/').some(a=>a==='.'||a==='..')
function validStage(rule){
 return rule.stageMode==null||rule.stageMode==='any'||
  (['exact','min','max'].includes(rule.stageMode)&&Number.isSafeInteger(rule.stage)&&rule.stage>=0)
}
function stageMatches(rule,item){
 if(rule.stageMode==null||rule.stageMode==='any')return true
 if(!validStage(rule))return false
 const badge=item.badge??item.system?.badge
 const value=item.type==='affliction'?
  (item.system?.status?.onset?null:item.stage??item.system?.status?.stage??item.system?.stage):
  (badge?.type==='counter'?badge.value:null)
 if(!Number.isSafeInteger(value)||value<0)return false
 return rule.stageMode==='exact'?value===rule.stage:rule.stageMode==='min'?value>=rule.stage:value<=rule.stage
}
export function valid(rule){
 if(!rule||typeof rule.id!=='string'||!rule.id||typeof rule.asset!=='string'||!path(resolveAsset(rule.asset)??rule.asset))return false
 if(rule.trigger==='dropdown')return typeof rule.name==='string'&&!!rule.name.trim()
 if(rule.trigger==='condition')return !!rule.condition
 if(rule.trigger==='effect')return !!rule.effect&&validStage(rule)
 return rule.trigger==='hp'&&Number.isFinite(rule.threshold)&&rule.threshold>=0&&
  (rule.hpMode==='fixed'||rule.hpMode==='percent'&&rule.threshold<=100)
}
export function matches(rule,actor,choice){
 if(!actor)return false
 switch(rule.trigger){
  case 'dropdown':return choice===rule.id
  case 'condition':return !!actor.hasCondition?.(rule.condition)
  case 'effect':{
   const match=e=>!e.isExpired&&!e.system?.expired&&e.active!==false&&
    (e.uuid===rule.effect||identity(e)===rule.effect)&&stageMatches(rule,e)
   return !!(actor.itemTypes?.effect?.some(match)||actor.itemTypes?.affliction?.some(match))
  }
  case 'hp':{
   const hp=actor.hitPoints??actor.system?.attributes?.hp
   return Number.isFinite(hp?.value)&&(rule.hpMode==='percent'?
    Number.isFinite(hp.max)&&hp.max>0&&hp.value*100<rule.threshold*hp.max:hp.value<rule.threshold)
  }
 }
 return false
}
export function rulesOf(doc){
 const list=doc?.flags?.[id]?.modelRules
 return Array.isArray(list)?list.filter(valid):[]
}
export function modelFor(doc,base=doc.flags?.[id]?.miniature,actor=doc.actor){
 const rules=rulesOf(doc)
 if(!rules.length||isGhost(doc))return base
 const choice=doc.flags[id].modelChoice
 const winner=rules.find(r=>matches(r,actor,choice))
 const model={...base,candidates:rules.map(r=>r.asset),original:base??{}}
 if(winner){
  model.asset=winner.asset
  model.texture=''
  for(const key of ['scale','offsetX','offsetY','offsetZ'])if(Number.isFinite(winner[key]))model[key]=winner[key]
 }
 return model
}
export function canEdit(user,doc){
 return !!(user?.isGM||user?.role>=2&&user.can('TOKEN_CONFIGURE')&&doc?.isOwner&&doc.canUserModify(user,'update'))
}
export function canSelect(doc){
 return !!(canvas.ready&&doc?.parent===canvas.scene&&canvas.scene?.tokens.get(doc.id)===doc&&
  !isGhost(doc)&&(game.user.isGM||!doc.hidden&&doc.object?.isVisible)&&doc.actor?.isOwner&&doc.isOwner&&doc.canUserModify(game.user,'update'))
}
export function mayChoose(doc,value){
 return typeof value==='string'&&canSelect(doc)&&(!value||rulesOf(doc).some(r=>r.trigger==='dropdown'&&r.id===value))
}
export function installGuards(){
 for(const key of ['Token','Actor'])Hooks.on('preUpdate'+key,(doc,patch)=>{
  if(game.user.isGM||!patch.flags&&!patch.prototypeToken&&!Object.keys(patch).some(k=>k.startsWith('flags.')||k.startsWith('prototypeToken.')))return
  const prefix=(key==='Actor'?'prototypeToken.':'')+'flags.'+id+'.'
  for(const [field,value] of Object.entries(foundry.utils.flattenObject(patch))){
   if(!field.startsWith(prefix))continue
   const name=field.slice(prefix.length).replace(/^[=-]=/,'').split('.')[0]
   if(name==='modelRules'&&!canEdit(game.user,doc))return false
   if(name==='modelChoice'&&(key!=='Token'||!mayChoose(doc,value)))return false
  }
 })
}