// This state belongs to a placed token, never its actor or prototype.
const id='kars-3d-support'
const docOf=t=>t?.document??t
export const isGhost=t=>docOf(t)?.flags?.[id]?.ghost===true
const pending=new WeakSet()
export async function setGhost(t,on){
 const doc=docOf(t)
 if(!game.user.isGM||typeof on!=='boolean'||!canvas.ready||!doc||doc.parent!==canvas.scene||
    canvas.scene.tokens.get(doc.id)!==doc||!doc.canUserModify(game.user,'update')||
    pending.has(doc)||isGhost(doc)===on)return false
 pending.add(doc)
 try{
  const key='flags.'+id+'.'
  const patch=on?{hidden:true,[key+'ghost']:true,[key+'ghostWasHidden']:!!doc.hidden}:
   {hidden:doc.flags[id].ghostWasHidden!==false,[key+'ghost']:new foundry.data.operators.ForcedDeletion(),[key+'ghostWasHidden']:new foundry.data.operators.ForcedDeletion()}
  if(on)for(const name of ['interrupt','answer','doorRequest','travel']){
   if(Object.hasOwn(doc.flags?.[id]??{},name))patch[key+name]=new foundry.data.operators.ForcedDeletion()
  }
  return !!await doc.update(patch,{animate:false,karsGhostRestore:!on})&&isGhost(doc)===on
 }finally{pending.delete(doc)}
}

export function toggleButton(btn,t,on,available){
 btn.dataset.id=t.id
 btn.title=on?'Ghost token':'Restore token'
 btn.setAttribute('aria-label',btn.title)
 btn.type='button'
 const icon=document.createElement('i')
 icon.className='fa-solid fa-ghost'
 btn.append(icon)
 btn.onclick=async e=>{
  e.stopPropagation()
  if(!available())return
  btn.disabled=true
  try{await setGhost(t,on)}
  catch(error){console.warn('Kars ghost',error);ui.notifications.warn('Token could not be updated.')}
  finally{btn.disabled=false}
 }
}
function guardGetter(proto,key,deny){
 let parent=proto
 while(parent&&!Object.hasOwn(parent,key))parent=Object.getPrototypeOf(parent)
 const desc=parent&&Object.getOwnPropertyDescriptor(parent,key)
 if(!desc?.get||parent===proto&&!desc.configurable)return
 Object.defineProperty(proto,key,{...desc,get(){
  return deny(this)?false:desc.get.call(this)
 }})
}
export function installGhost(changed){
 // Run after system class registration. PF2e party vision can include
 // hidden owners. Veto the source itself, leaving authored settings intact.
 const proto=globalThis.CONFIG?.Token?.objectClass?.prototype
 if(!proto)return
 guardGetter(proto,'hasSight',isGhost)
 guardGetter(proto,'isVisible',t=>!game.user.isGM&&isGhost(t))
 guardGetter(CONFIG.Combatant?.documentClass?.prototype,'visible',c=>!game.user.isGM&&isGhost(c.token))
 for(const key of ['_isVisionSource','_isLightSource','_canControl','_canDrag','_canHover','_canTarget','_canConfigure','setTarget']){
  const original=proto[key]
  if(typeof original!=='function')continue
  Object.defineProperty(proto,key,{configurable:true,writable:true,value:function(...args){
   if(isGhost(this)&&!(key==='setTarget'&&args[0]===false))return false
   return original.apply(this,args)
  }})
 }
 Hooks.on('preMoveToken',doc=>{if(isGhost(doc))return false})
 Hooks.on('preUpdateToken',(doc,data,options)=>{
  if(isGhost(doc)&&game.user.isGM&&options?.karsGhostRestore===true&&pending.has(doc))return
  if(!isGhost(doc)&&(game.user.isGM||!Object.hasOwn(data,'flags')&&!Object.keys(data).some(k=>k.startsWith('flags.'))))return
  const keys=Object.keys(foundry.utils.flattenObject(data))
  const protectedFlag=keys.some(k=>/^flags\.kars-3d-support\.(?:-=)?ghost(?:WasHidden)?$/.test(k))
  if(!game.user.isGM&&protectedFlag)return false
  if(!isGhost(doc))return
  if(keys.some(k=>['x','y','elevation','level','rotation'].includes(k)))return false
  if(data.hidden===false||!game.user.isGM)return false
 })
 Hooks.on('targetToken',(user,t,on)=>{
  if(on&&user===game.user&&isGhost(t))t.setTarget(false,{releaseOthers:false})
 })
 Hooks.on('updateToken',(doc,data)=>{
  if(doc.parent!==canvas.scene)return
  const f=data.flags?.[id]
  if(!isGhost(doc)&&!(f&&typeof f==='object'&&('ghost' in f||'-=ghost' in f)))return
  const t=doc.object
  if(t&&isGhost(doc)){
   if(t.controlled)t.release()
   if(game.user.targets.has(t))t.setTarget(false,{releaseOthers:false})
   t.stopAnimation()
  }
  if(t&&canvas.ready)t.initializeSources()
  if(doc.inCombat)ui.combat?.render()
  changed(doc)
 })
}