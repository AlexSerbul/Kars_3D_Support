import {sameBody} from './cover.mjs'
import {tracking,reached} from './tracking.mjs'
import {scheduler} from './queries.mjs'
import {knowledge} from './exploration.mjs'
import {roomAt,crossesLocked} from './rooms.mjs'
import {id} from './scene.mjs'
let asPlayer=false,runner,records,pending=false
export const previewing=()=>asPlayer
export function acceptedBy(a,b){return !detected||!!records?.get(a.id+':'+b.id)?.sees}
export function stats(){return {...runner?.stats}}
export const visionReady=()=>!pending
export function cached(a,b){return pending?null:records?.get(a.id+':'+b.id)}
export function sightContext(a,b,from,to){
 const first=checkpoints.get(a.id),second=checkpoints.get(b.id)
 const record=cached(a,b)
 const current=record&&sameBody(first?.point,from)&&sameBody(second?.point,to)
 return {record:current?record:null,count:first?.count??5,restricted:!!detected||asPlayer}
}
export function previewVision(){if(game.user.isGM){asPlayer=!asPlayer;resetVision();ui.notifications.info(asPlayer?'Previewing selected token vision':'GM view')}}
// Foundry emits this acknowledgement only after the native dialog is
// confirmed. One GM invalidates the scene, including disconnected users.
// A unique generation defeats delayed user writes and clock skew.
export function nativeFog(){
 let queue=Promise.resolve()
 game.socket.on('resetFog',({sceneId}={})=>{
  if(!game.user.isGM||game.users.activeGM?.id!==game.user.id)return
  queue=queue.then(async()=>{
   const scene=game.scenes.get(sceneId)
   if(scene?.getFlag(id,'scene')?.version!==1)return
   const key='rooms.'+sceneId
   const forgotten=game.users.filter(u=>u.getFlag(id,key)!=null).map(u=>({
    _id:u.id,['flags.'+id+'.'+key]:new foundry.data.operators.ForcedDeletion()
   }))
   try{
    if(forgotten.length)await User.updateDocuments(forgotten)
   }finally{
    await scene.setFlag(id,'fogGeneration',foundry.utils.randomID())
   }
  }).catch(err=>{console.error('Kars 3D fog reset',err);ui.notifications.warn('Could not complete the 3D fog reset. Check room exploration.')})
 })
}
const saves=new Map()
function persist(user,store,next){
 const state=saves.get(store)??{}
 state.next=next;saves.set(store,state)
 if(state.saving)return
 state.saving=true
 ;(async()=>{
  try{
   while(state.next){
    const payload=state.next
    state.next=null;state.current=payload
    await user.setFlag(id,store,payload)
   }
  }catch{ui.notifications.warn('Could not save room exploration.')}
  finally{saves.delete(store)}
 })()
}
let authorized=new Set(),audience,ownership,last,states=new Map(),detected=null
const checkpoints=new Map()
export function movement(doc,move,basis,body,refresh,exploration=false){
 const t=doc.object
 if(!t||!move.passed?.waypoints?.length||!checkpoints.has(t.id))return
 const entry=checkpoints.get(t.id),shape=body(t)
 const center=doc.getCenterPoint({x:0,y:0,elevation:0,width:doc.width,height:doc.height,shape:doc.shape})
 const path=move.passed.waypoints.map(q=>({...shape,...basis.fromBoard(q.x+center.x,q.y+center.y,q.elevation),explicit:exploration||q.explicit}))
 entry.path=path;entry.moving=true
 const done=()=>{if(entry.path===path&&t.document.parent===canvas.scene){
  entry.moving=false;reached(entry,body(t),true);entry.path=null;refresh()
 }}
 queueMicrotask(()=>Promise.resolve(t.movementAnimationPromise).then(done,done))
}
function sample(t,body){
 const now=body(t)
 let entry=checkpoints.get(t.id)
 if(!entry||entry.point.radius!==now.radius||entry.point.height!==now.height){
  entry=tracking(now);checkpoints.set(t.id,entry)
 }else if(entry.moving)reached(entry,now)
 else if(Math.hypot(now.x-entry.last.x,now.y-entry.last.y,now.z-entry.last.z)>.001){
  // A direct GM placement or document correction is not traversed space.
  entry=tracking(now);checkpoints.set(t.id,entry)
 }
 return entry.point
}
export function resetVision(terminate=true){
 authorized.clear();audience=ownership=null;checkpoints.clear()
 if(terminate)runner?.reset();pending=false;records=null;last=null;states=new Map();detected=null}
export function lit(map,p){
 return (states.get(roomAt(map,p))??(map.underground?0:2))===2
}
export function detectedByUser(t){return !detected||detected.has(t.id)}
let discoveryEnabled
export function exploredPair(map,pair){
 if(!pair||pending||!last||game.users.activeGM||game.user.isGM)return false
 const sc=canvas.scene,uid=game.user.id,settings=sc.getFlag(id,'exploration')?.[uid]??{}
 const memory=game.user.getFlag(id,'rooms.'+sc.id)
 return pair.every(group=>{
  if(!states.get(group)||settings.policy?.[group]==='hide')return false
  if(settings.policy?.[group]==='reveal')return true
  return memory?.rooms?.includes(group)&&(memory.generation??null)===(sc.getFlag(id,'fogGeneration')??null)&&
   (memory.epoch??null)===(settings.epoch??null)&&(memory.reset?.[group]??null)===(settings.reset?.[group]??null)
 })
}
export function lockedGroups(map){
 return game.user.isGM||game.users.activeGM?[]:[...new Set((map.rooms??[]).filter(r=>!r.orphan&&!states.get(r.group)).map(r=>r.group))]
}
export function routeAllowed(map,path){
 if(game.user.isGM||game.users.activeGM)return true
 return !crossesLocked(map.rooms,path,group=>!states.get(group))
}
export function vision({map,v,native,body,clear,refresh,changed}){
 if(!map.underground&&!map.rooms?.some(r=>!r.orphan)||game.user.isGM&&!asPlayer){
  if(last!==map){resetVision();last=map;v.exploration(null)}
  return
 }
 const scene=canvas.scene,uid=game.user.id
 const online=!!game.users.activeGM
 if(online!==discoveryEnabled){
  discoveryEnabled=online
  resetVision();changed?.()
 }
 const all=canvas.tokens.placeables.filter(t=>native(t)&&(!asPlayer||!t.document.hidden)),own=all.filter(t=>asPlayer?t.controlled:t.isOwner)
 const selection=own.filter(t=>t.controlled)
 const observers=selection.length?selection:own
 const rules=scene.getFlag(id,'exploration')??{},settings=rules[uid]??{}
 const generation=scene.getFlag(id,'fogGeneration')??null
 const sources=JSON.stringify([scene.id,uid,asPlayer,own.map(t=>t.id).sort()])
 const audienceKey=JSON.stringify([sources,observers.map(t=>t.id).sort()])
 if(audience!==audienceKey){
  // Discard stale authorization immediately, even while a job is in flight.
  pending=true
  if(ownership===sources){
   // Expanding from a selection to the whole party must not drop a
   // still-valid target. Keep only prior detections witnessed by a
   // participating observer. The current provider mask still applies.
   detected=new Set(all.filter(t=>own.includes(t)||detected?.has(t.id)
    &&observers.some(a=>acceptedBy(a,t))).map(t=>t.id))
  }else{
   records=null;detected=new Set(own.map(t=>t.id))
   changed?.();runner?.reset();last=null
   // No paths accrued before gaining control or during lost control.
   const next=new Set(own.map(t=>t.id))
   for(const [token,entry] of checkpoints)if(!authorized.has(token)||!next.has(token))entry.trail=[]
   authorized=next
   if(!own.length)checkpoints.clear()
   ownership=sources
  }
  audience=audienceKey
 }
 if(!own.length){
  for(const t of [...game.user.targets])t.setTarget(false,{releaseOthers:false})
  const key=JSON.stringify([audienceKey,map.revision,map.doors.map(d=>d.open),generation,settings])
  if(last===key)return
  return apply(key,new Map(),{records:new Map(),discoveries:new Map(),history:new Map()})
 }
 const bodies=new Map(all.map(t=>[t.id,sample(t,body,refresh)]))
 const counts=new Map(all.map(t=>[t.id,checkpoints.get(t.id).count]))
 const key=JSON.stringify([scene.id,generation,map.revision,map.doors.map(d=>d.open),all.map(t=>[t.id,t.isOwner,t.controlled,bodies.get(t.id),counts.get(t.id),checkpoints.get(t.id).serial]),settings])
 if(last===key&&!pending)return
 runner??=scheduler(refresh)

 const pairs=observers.flatMap(a=>all.filter(t=>a!==t).map(t=>[a.id,t.id]))
 const trail=new Map(own.map(t=>[t.id,checkpoints.get(t.id).trail.slice(0,-1)]))
 const gate={policy:settings.policy,moving:new Set(all.filter(t=>checkpoints.get(t.id).moving).map(t=>t.id))}
 const ready=runner.request(map,clear,key,{bodies,own:own.map(t=>t.id),pairs,counts,trail,gate})
 if(!ready){
  // Retain the last painted observer set until the next accepted sample.
  // Never expose that sample to a fresh sight or cover request.
  pending=true
  if(last==null){
   states=new Map(map.rooms.filter(r=>!r.orphan).map(r=>[r.group,0]))
   detected=new Set(own.map(t=>t.id))
   v.exploration(map,states)
  }
  return
 }
 apply(key,bodies,ready)
 function apply(key,bodies,ready){
  for(const e of checkpoints.values())e.trail=[]
  pending=false;records=ready.records
  const store='rooms.'+scene.id
  const prior=saves.get(store)?.next??saves.get(store)?.current??game.user.getFlag(id,store)??{}
  const memory=(prior.generation??null)===generation&&(prior.epoch??null)===(settings.epoch??null)?structuredClone(prior):{}
  for(const [room,nonce] of Object.entries(settings.reset??{})){
   if(memory.reset?.[room]===nonce)continue
   memory.rooms=memory.rooms?.filter(r=>r!==room)
   for(const [token,list] of Object.entries(memory.tokens??{}))memory.tokens[token]=list.filter(r=>r!==room)
  }
  // Without a GM only this user's valid saved rooms can be lit.
  // Never inherit another user's knowledge or save absent-GM trails.
  const policy={...settings.policy}
  if(!online)for(const r of map.rooms)if(!memory.rooms?.includes(r.group)&&policy[r.group]!=='reveal')policy[r.group]='hide'
  // Transfer only the discoveries of this specific placed token.
  if(online)for(const t of own){
   const priorTokens=memory.tokens??={}
   const rooms=new Set(priorTokens[t.id])
   for(const group of ready.history.get(t.id)??[])if(settings.policy?.[group]!=='hide')rooms.add(group)
   for(const u of game.users){
    if(u.isGM||u.id===uid)continue
    const past=u.getFlag(id,store)
    if((past?.generation??null)!==generation||(past?.epoch??null)!==(rules[u.id]?.epoch??null))continue
    for(const room of past?.tokens?.[t.id]??[]){
     if((past.stamp?.[room]??0)>Math.max(settings.reset?.[room]??0,settings.epoch??0))rooms.add(room)
    }
   }
   priorTokens[t.id]=[...rooms]
  }
  const result=knowledge(map,own.map(t=>[t.id,bodies.get(t.id)]),clear,memory,policy,ready.discoveries)
  last=key;states=result.states
  if(!online){
   records=new Map(records)
   for(const key of records.keys()){
    const [from,to]=key.split(':').map(id=>bodies.get(id))
    if(!from||!to||!routeAllowed(map,[from,to]))records.delete(key)
   }
  }
  if(map.underground){
   if(online)records=new Map(records)
   for(const key of records.keys()){
    const target=bodies.get(key.split(':')[1])
    if(!target||!lit(map,target))records.delete(key)
   }
  }
  detected=new Set((own.length?all:[]).filter(t=>own.includes(t)||lit(map,bodies.get(t.id))&&observers.some(a=>cached(a,t)?.sees)).map(t=>t.id))
  for(const t of [...game.user.targets])if(!detected.has(t.id))t.setTarget(false,{releaseOthers:false})
  v.exploration(map,states)
  const stamp={...memory.stamp}
  for(const [room,state] of states)if(state===2&&(stamp[room]??0)<=Math.max(settings.epoch??0,settings.reset?.[room]??0))stamp[room]=Date.now()
  const next={...result.memory,stamp,generation,epoch:settings.epoch??null,reset:settings.reset??{}}
  if(online&&!asPlayer&&JSON.stringify(prior)!==JSON.stringify(next)){
   persist(game.user,store,next)
  }
  Hooks.callAll('kars3dExploration',{sceneId:scene.id,states:Object.fromEntries(states)})
 }
}
export async function controlRooms(map){
 if(!game.user.isGM)return
 const rooms=[...new Map(map.rooms?.filter(r=>!r.orphan).map(r=>[r.group,r.name||r.group])).entries()]
 if(!rooms.length)return ui.notifications.info('This scene has no published rooms.')
 const users=game.users.filter(u=>!u.isGM)
 const options=items=>items.map((label,i)=>new Option(label,String(i)).outerHTML).join('')
 const result=await foundry.applications.api.DialogV2.prompt({window:{title:'Room exploration'},content:
  '<label>Observer <select name="user"><option value="-1">All players</option>'+options(users.map(u=>u.name))+'</select></label>'+
  '<label>Volume <select name="room"><option value="-1">Whole map</option>'+options(rooms.map(r=>r[1]))+'</select></label>'+
  '<select name="mode"><option value="reveal">Reveal</option><option value="hide">Force shroud</option><option value="auto">Clear override</option><option value="reset">Reset exploration</option></select>',
  ok:{label:'Apply',callback:(e,b)=>Object.fromEntries(new FormData(b.form))},rejectClose:false})
 if(!result)return
 const changes={}
 for(const u of users.filter((u,i)=>result.user==='-1'||i===Number(result.user))){
  const prefix='flags.'+id+'.exploration.'+u.id+'.'
  if(result.mode==='reset'&&result.room==='-1')changes[prefix+'epoch']=Date.now()
  for(const [group] of rooms.filter((r,i)=>result.room==='-1'||i===Number(result.room))){
   changes[prefix+'policy.'+group]=result.mode
   if(result.mode==='reset')changes[prefix+'reset.'+group]=Date.now()
  }
 }
 if(Object.keys(changes).length)await canvas.scene.update(changes)
}
