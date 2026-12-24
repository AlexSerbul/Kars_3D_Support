import {budget} from './ring.mjs'
import {id} from './scene.mjs'
import {atDistance,trigger,length} from './navigation.mjs'
import {center,reaches} from './spatial.mjs'
import {reachOf,tolerance} from './melee.mjs'

const unknown=t=>t.actor.hasCondition('undetected')||t.actor.hasCondition('unnoticed')
function ready(t){
 return budget(t)?.reaction&&t.actor.canAttack&&t.actor.items.some(i=>['reactive-strike','attack-of-opportunity'].includes(i.slug))
}
export function reactions({root,body,allowed,clear}){
 const prompts=new Map()
 function events(t,action,execute=false){
  if(!game.combat?.started||action.mode==='step')return []
  const list=[]
  for(const other of canvas.tokens.placeables){
   if(other===t||!allowed(other)||!other.actor.isOfType('creature')||!t.actor.isEnemyOf(other.actor))continue
   if((execute||game.user.isGM)&&!ready(other))continue
   const threat=body(other),mover=body(t)
   if(!execute&&unknown(other))continue
   const observed=!unknown(t)
   if(!observed&&(execute||game.user.isGM))continue
   const reach=reachOf(other),extra=tolerance()
   const feet=trigger(action,p=>{
    const at={...mover,...p}
    return reaches(threat,at,reach,extra)&&clear(center(threat),center(at))
   })
   if(feet===null)continue
   const prior=list.find(x=>Math.abs(x.feet-feet)<.05)
   if(prior)prior.reactors.push(other)
   else list.push({feet,p:atDistance(action.path,feet),reactors:[other]})
  }
  return list.sort((a,b)=>a.feet-b.feet)
 }
 function sync(){
  const current=new Set()
  if(!root.hidden&&game.combat?.started)for(const t of canvas.tokens.placeables.filter(allowed)){
   const pending=t.document.getFlag(id,'interrupt')
   if(!pending||pending.combat!==game.combat.id||pending.expires<Date.now())continue
   for(const other of canvas.tokens.placeables.filter(allowed)){
    if(!other.isOwner||!ready(other)||unknown(t)||!pending.reactors.includes(other.id)||other.document.getFlag(id,'answer')===pending.key)continue
    const key=pending.key+other.id
    current.add(key)
    if(prompts.has(key))continue
    const el=document.createElement('div')
    el.className='reaction-path'
    const title=document.createElement('strong')
    title.textContent='Reactive Strike · '+other.name
    el.append(title)
    for(const label of game.user.isGM?['Use reaction','Pass','Dismiss']:['Use reaction','Pass']){
     const b=document.createElement('button')
     b.textContent=label
     b.onclick=async()=>{
      if(other.document.getFlag(id,'answer')===pending.key||pending.expires<Date.now())return
      for(const btn of el.querySelectorAll('button'))btn.disabled=true
      if(t.document.getFlag(id,'interrupt')?.key!==pending.key)return
      const data={['flags.'+id+'.answer']:pending.key}
      if(label==='Use reaction'&&ready(other)){
       data['flags.'+id+'.budget']={...budget(other),reaction:false}
       other.actor.sheet.render(true,{token:other.document})
      }
      try{await other.document.update(data)}catch{for(const btn of el.querySelectorAll('button'))btn.disabled=false;ui.notifications.warn('Reaction not saved. Try again.')}
     }
     el.append(b)
    }
    root.append(el);prompts.set(key,el)
   }
  }
  for(const [k,el] of prompts)if(!current.has(k)){el.remove();prompts.delete(k)}
  let i=0
  for(const el of prompts.values())el.style.bottom=(182+i++*54)+'px'
 }
 async function wait(t,group){
  if(unknown(t))return true
  const reactors=group.reactors.filter(r=>allowed(r)&&ready(r))
  if(!reactors.length)return true
  const key=foundry.utils.randomID()
  const pending={key,combat:game.combat.id,reactors:reactors.map(r=>r.id),expires:Date.now()+120000}
  await t.document.setFlag(id,'interrupt',pending)
  try{
   while(!unknown(t)&&reactors.some(r=>allowed(r)&&ready(r)&&r.document.getFlag(id,'answer')!==key)){
    if(!game.socket.connected||!game.combat?.started||game.combat.id!==pending.combat||root.hidden||Date.now()>pending.expires||t.document.getFlag(id,'interrupt')?.key!==key)return false
    await new Promise(resolve=>setTimeout(resolve,120))
   }
   return !!t.actor.canAct&&length(body(t),group.p)<.15&&!game.paused
  }finally{
   if(t.document.getFlag(id,'interrupt')?.key===key)await t.document.unsetFlag(id,'interrupt')
  }
 }
 return {events,wait,sync}
}
