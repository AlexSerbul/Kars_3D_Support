import {rules} from './rules.mjs'
import {budget} from './ring.mjs'
import {id} from './scene.mjs'
import {atDistance,trigger,length} from './navigation.mjs'
import {center,reaches} from './spatial.mjs'
import {activeEncounter,reachOf,tolerance} from './melee.mjs'

const unknown=t=>rules?.unknown(t)
function ready(t){
 return reachOf(t)>0&&budget(t)?.reaction&&rules?.reactive(t)
}
export function reactions({root,body,allowed,clear}){
 const prompts=new Map()
 function events(t,action,execute=false){
  const combat=activeEncounter()
  if(!combat||!allowed(t)||!rules?.provokes(action.mode))return []
  const list=[]
  for(const other of canvas.tokens.placeables){
   if(other===t||!allowed(other)||!rules.creature(other)||!rules.enemy(t,other))continue
   if((execute||game.user.isGM)&&!ready(other))continue
   const threat=body(other),mover=body(t)
   if(!execute&&unknown(other))continue
   const observed=!unknown(t)
   if(!observed&&(execute||game.user.isGM))continue
   const reach=reachOf(other),extra=tolerance()
   if(!(reach>0))continue
   const feet=trigger(action,p=>{
    const at={...mover,...p}
    return reaches(threat,at,reach,extra)&&clear(center(threat),center(at))
   })
   if(feet===null)continue
   const prior=list.find(x=>Math.abs(x.feet-feet)<.05)
   if(prior)prior.reactors.push(other)
   else list.push({combat,feet,p:atDistance(action.path,feet),reactors:[other]})
  }
  return list.sort((a,b)=>a.feet-b.feet)
 }
 function reset(){
  for(const el of prompts.values())el.remove()
  prompts.clear()
 }
 function sync(){
  const combat=activeEncounter()
  if(!rules||!combat||root.hidden)return reset()
  const current=new Set()
  for(const t of canvas.tokens.placeables.filter(allowed)){
   const pending=t.document.getFlag(id,'interrupt')
   if(!pending||pending.combat!==combat.id||pending.expires<Date.now())continue
   for(const other of canvas.tokens.placeables.filter(allowed)){
    if(!other.isOwner||!ready(other)||unknown(t)||!pending.reactors.includes(other.id)||other.document.getFlag(id,'answer')===pending.key)continue
    const key=combat.id+':'+pending.key+':'+other.id
    current.add(key)
    if(prompts.has(key))continue
    const el=document.createElement('div')
    el.className='reaction-path'
    const title=document.createElement('strong')
    title.textContent=rules.reactionLabel+' · '+other.name
    el.append(title)
    for(const label of game.user.isGM?['Use reaction','Pass','Dismiss']:['Use reaction','Pass']){
     const b=document.createElement('button')
     b.textContent=label
     b.onclick=async()=>{
      if(prompts.get(key)!==el||root.hidden||!game.socket.connected||activeEncounter()!==combat||
         canvas.tokens.get(t.id)!==t||canvas.tokens.get(other.id)!==other||!allowed(t)||!allowed(other)||
         !other.isOwner||unknown(t)||!ready(other)||t.document.getFlag(id,'interrupt')?.key!==pending.key)return
      if(other.document.getFlag(id,'answer')===pending.key||pending.expires<Date.now())return
      for(const btn of el.querySelectorAll('button'))btn.disabled=true
      const data={['flags.'+id+'.answer']:pending.key}
      if(label==='Use reaction'&&ready(other)){
       data['flags.'+id+'.budget']=rules.changeBudget(budget(other),0,true)

      }
      try{
       if(activeEncounter()!==combat)return
       await other.document.update(data)
       if(label==='Use reaction'&&activeEncounter()===combat&&other.isOwner&&allowed(other))other.actor.sheet.render(true,{token:other.document})
      }catch{if(activeEncounter()!==combat)return;for(const btn of el.querySelectorAll('button'))btn.disabled=false;ui.notifications.warn('Reaction not saved. Try again.')}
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
  const current=()=>allowed(t)&&activeEncounter()===group.combat&&!root.hidden&&canvas.tokens.get(t.id)===t&&game.socket.connected
  if(!group.combat||!current())return false
  if(unknown(t))return true
  const reactors=group.reactors.filter(r=>allowed(r)&&ready(r))
  if(!reactors.length)return true
  const key=foundry.utils.randomID()
  const pending={key,combat:group.combat.id,reactors:reactors.map(r=>r.id),expires:Date.now()+120000}
  await t.document.setFlag(id,'interrupt',pending)
  try{
   while(current()&&!unknown(t)&&reactors.some(r=>allowed(r)&&ready(r)&&r.document.getFlag(id,'answer')!==key)){
    if(Date.now()>pending.expires||t.document.getFlag(id,'interrupt')?.key!==key)return false
    await new Promise(resolve=>setTimeout(resolve,120))
   }
   return current()&&rules.canAct(t)&&length(body(t),group.p)<.15&&!game.paused
  }finally{
   if(t.document.getFlag(id,'interrupt')?.key===key)await t.document.unsetFlag(id,'interrupt')
  }
 }
 return {events,wait,sync,reset}
}
