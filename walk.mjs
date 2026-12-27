import {terrainHeight} from './terrain.mjs'
import {movementBody} from './scene.mjs'
import {isGhost} from './ghost.mjs'
import {activeEncounter} from './melee.mjs'
import {backing,sides,leavesFor} from './door-state.mjs'
import {known} from './shroud.mjs'
import {visionReady,exploredPair,lockedGroups,routeAllowed} from './vision.mjs'
import {rules} from './rules.mjs'
import {settleLanding,matchesWaypoint} from './handoff.mjs'
import {routeLine,routeMaterial} from './route-ink.mjs'
import {scheduler,leavesOnly} from './queries.mjs'
import * as T from './three.module.js'
import {reserved,overlay,badge} from './ink.mjs'
import {geometry,nearby,approachPoints,contactPath,actions,advisory,length,pointGap} from './navigation.mjs'
import {reactions} from './reaction.mjs'
import {budget} from './ring.mjs'
import {pathLength} from './spatial.mjs'
import {concealed} from './rooms.mjs'
import {snapshot,publish,id} from './scene.mjs'

// Prefer system alliances. A neutral disposition alone does not define a team.
export function alliedTravel(t,o){
 const a=t.actor?.alliance,b=o.actor?.alliance
 if(a&&b)return a===b
 const x=t.document.disposition,y=o.document.disposition
 return x===y&&(x===1||x===-1)||
  !!o.actor?.hasPlayerOwner&&!!t.actor?.hasPlayerOwner&&x!==-1&&y!==-1
}
export function freeStop(p,unit,others){
 return !others.some(o=>p.y<o.y+o.height-.0005&&p.y+unit.height>o.y+.0005&&
  Math.hypot(p.x-o.x,p.z-o.z)<unit.radius+o.radius-.0005)
}
export function mayRedirect(moving,selected){
 return !!moving&&moving===selected&&moving.controlled&&moving.isOwner
}
export function walking({root,v,doorPlay=()=>true,selected,allowed,body,basis,levelAt,refresh}){
 const ink=overlay(root,v)
 const leaders=ink.line('leader',false)
 const marks=new T.Group()
 v.space.add(marks)
 const footprintOf=t=>movementBody(body(t),t,game.system.id)
 function obstacles(t){
  return canvas.tokens.placeables.filter(o=>o!==t&&allowed(o)).map(o=>({
   ...footprintOf(o),passThrough:alliedTravel(t,o)
  }))
 }
 const lineMat=routeMaterial()
 const ghost=new T.Mesh(new T.CylinderGeometry(.5,.5,1,32),new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.52,depthWrite:false}))
 ghost.visible=false;v.space.add(ghost)
 const invalid=new T.MeshBasicMaterial({color:0xff4444,transparent:true,depthWrite:false})
 const white=new T.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false})
 const footprint=new T.RingGeometry(.94,1,64).rotateX(-Math.PI/2)
 function circle(p,unit){
  const m=new T.Mesh(footprint,white)
  m.scale.setScalar(unit.radius);m.position.set(p.x,p.y+.12,-p.z)
  m.userData.destination=true;marks.add(m);v.invalidate()
 }
 function destination(p,unit,valid){
  if(!p)return
  const m=new T.Mesh(footprint,valid?white:invalid)
  m.scale.setScalar(unit.radius);m.position.set(p.x,p.y+.12,-p.z)
  marks.add(m)
  ghost.visible=valid
  ghost.scale.set(unit.radius*2,unit.height,unit.radius*2)
  ghost.position.set(p.x,p.y+unit.height/2,-p.z)
 }
 const ringMat=new T.MeshBasicMaterial({color:0x66f6e1,depthWrite:false,transparent:true})
 const ring=new T.RingGeometry(.16,.23,40).rotateX(-Math.PI/2)
 const pad=document.createElement('div')
 pad.className='kars-path'
 pad.hidden=true
 const modes=rules?.modeLabels??{walk:'Walk',fly:'Fly'}
 pad.innerHTML='<strong></strong><button data-mode="cancel" title="Clear route (Esc)">Cancel</button><output></output>'
 for(const [kind,label] of Object.entries(modes)){
  const button=document.createElement('button')
  button.dataset.mode=kind;button.textContent=label
  if(kind==='fly')button.title='Ctrl + wheel adjusts altitude by 1 ft'
  pad.insertBefore(button,pad.querySelector('[data-mode="cancel"]'))
 }
 root.append(pad)
 const note=pad.querySelector('output')
 let transferring=null,altitude=null,previewCache,previousLimit
 const flySpeed=t=>rules?.speed(t,'fly')??0
 let map,geo,mode,encounter,actor,busy=false,legs=[],labels=[],frame,event
 const reaction=reactions({root,body,allowed,clear:(a,b)=>geo.clear(a,b)})
 const active=()=>busy||!!mode
 const shared=new Map()
 let announced=false,lastSent=0,sendTimer
 function share(t,plan){
  if(game.user.isGM)return
  clearTimeout(sendTimer)
  const remaining=100-performance.now()+lastSent
  if(plan&&remaining>0){sendTimer=setTimeout(()=>share(t,plan),remaining);return}
  if(!plan&&!announced)return
  const path=plan?.flatMap(action=>action.path.map(({x,y,z})=>[x,y,z])).slice(0,256)
  lastSent=performance.now();announced=!!path
  if(path)sendTimer=setTimeout(()=>{
   if(!root.hidden&&mode&&!busy&&activeEncounter()&&allowed(t)&&t.isOwner&&t.document.parent===canvas.scene)share(t,plan)
   else share(null,null)
  },6000)
  game.user.broadcastActivity({[id]:path?{scene:canvas.scene.id,token:t.id,path}:null},{volatile:!!path})
 }
 function forget(userId){
  const obj=shared.get(userId)
  if(!obj)return
  clearTimeout(obj.timer)
  obj.line.removeFromParent();obj.line.geometry.dispose()
  shared.delete(userId);v.invalidate()
 }
 game.socket.on('userActivity',(userId,data)=>{
  if(!data||!(id in data))return
  forget(userId)
  const sample=data[id]
  if(root.hidden||!activeEncounter()||!sample||sample.scene!==canvas.scene.id)return
  const user=game.users.get(userId),t=canvas.tokens.get(sample.token)
  if(!user||user.isGM||!allowed(t)||!t.actor.testUserPermission(user,'OWNER'))return
  const path=sample.path
  if(!Array.isArray(path)||path.length<2||path.length>256||path.some(p=>!Array.isArray(p)||p.length!==3||p.some(x=>!Number.isFinite(x)||Math.abs(x)>100000)))return
  const points=path.map(([x,y,z])=>new T.Vector3(x,y+.15,-z))
  const line=routeLine(v,points.filter((p,i)=>!i||!p.equals(points[i-1])),lineMat)
  line.userData.route=t.id
  v.space.add(line);v.invalidate()
  shared.set(userId,{line,t,timer:setTimeout(()=>forget(userId),15000)})
 })

 function clear(){
  for(const m of marks.children)if(m.geometry!==ring&&m.geometry!==footprint)m.geometry.dispose()
  marks.clear();ghost.visible=false
  for(const el of labels)el.remove()
  labels=[];leaders('')
  v.invalidate()
 }

 function cancel(keepDoor=false){
  if(journey){interrupt();return}
  if(keepDoor!==true)dismiss()
  if(previousLimit!=null)v.setLimit(previousLimit)
  previousLimit=null
  share(null,null);encounter=altitude=mode=actor=event=null;legs=[]
  if(!busy)clear()
  refresh()
  note.textContent=''
  update()
 }
 const acknowledged=new Set()
 function recover(t){
  const receipt=t.document.getFlag(id,'travel')
  if(!receipt||busy||receipt.user!==game.user.id||acknowledged.has(receipt.key)||receipt.turn!==budget(t)?.turn)return
  acknowledged.add(receipt.key)
  ui.notifications.warn('Interrupted move stopped at the last saved position. Its action was spent. Resolve pending reactions before planning a new action.')
 }
 function update(){
  reaction.sync()
  if(mode&&activeEncounter()!==encounter){
   if(busy)clear()
   cancel();return
  }
  for(const [key,{t,p}] of remoteStops)if(!remoteAllowed(t,p))removeRemote(key)
  if(journey&&activeEncounter()&&!journey.next)interrupt()
  for(const [id,plan] of shared)if(!allowed(plan.t)||!activeEncounter())forget(id)
  const t=selected()
  if(actor&&actor!==t&&!busy){cancel();return}
  pad.hidden=!activeEncounter()||!t?.isOwner||rules&&!rules.mobile(t)||!v.point(t.id)&&!mode
  if(t?.isOwner&&activeEncounter())recover(t)
  const budgetNow=t&&budget(t)
  if(rules&&!pad.hidden)pad.querySelector('strong').textContent=(mode==='fly'?flySpeed(t):rules?.speed(t,'land')??0)+' ft  '+(budgetNow?'◆'.repeat(budgetNow.actions)+'◇'.repeat(rules.maxActions-budgetNow.actions):'')
  for(const b of pad.querySelectorAll('button')){
   b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
   if(b.dataset.mode==='fly')b.hidden=!!rules&&!flySpeed(t)
   b.disabled=busy||b.dataset.mode==='cancel'&&!mode||!!mode&&b.dataset.mode!==mode&&b.dataset.mode!=='cancel'&&!legs.length
  }
 }
 function choose(choice){
  if(busy)return
  if(choice==='cancel'){cancel();return}
  const t=selected()
  if(!t?.isOwner)return
  if(choice==='fly'&&rules&&!flySpeed(t))return
  if(choice==='fly')previousLimit??=v.floorLimit()
  altitude=choice==='fly'?(legs.at(-1)?.path.at(-1).y??body(t).y):null
  if(altitude!=null)v.floorAt(altitude)
  dismiss()
  encounter=activeEncounter();if(!encounter)return
  mode=choice;actor=t;event=null;refresh()
  note.textContent=choice==='fly'?'Ctrl + wheel · 1 ft altitude · Ctrl-click to pin':'Left-click to move · Ctrl-click for waypoint · Right-click to undo'
  update()
 }
 pad.onclick=e=>{if(e.target.dataset.mode)choose(e.target.dataset.mode)}
 function marker(p,label,moving=false,previewOnly=false){
  const m=new T.Mesh(ring,ringMat)
  m.position.set(p.x,p.y+.1,-p.z);m.renderOrder=5;marks.add(m)
  const el=document.createElement('span')
  el.className='kars-stop';el.textContent=label
  if(moving)el.dataset.destination=actor.id
  if(previewOnly)el.classList.add('action-stop','advisory')
  else if(label.startsWith('!'))el.classList.add('warning')
  if(!previewOnly&&label.startsWith('Pin'))el.classList.add('pin')
  if(!previewOnly&&label.includes('◆')){
   el.classList.add('action-stop')
   const name=label.split('◆')[0].trim(),fly=name===modes.fly,step=name===modes.step
   const icon=document.createElement('i')
   icon.className='fa-solid '+(fly?'fa-feather-pointed':step?'fa-shoe-prints':'fa-person-walking')
   const cost=document.createElement('b');cost.textContent='◆'
   el.replaceChildren(icon,document.createTextNode(name),cost,document.createTextNode(label.split('◆')[1].trim()))
  }
  el.point=p;labels.push(el);root.append(el)
 }
 function project(){
  if(ticket)location()
  if(!labels.length)return
  const used=reserved(root,v)
  let links=''
  for(const el of labels){
   const p=el.point,[x,y]=v.project(p.x,p.y,p.z)
   links+=badge(el,x,y,used,el.classList.contains('pin')?-1:1)
  }
  leaders(links)
 }
 v.onOverlay(project)
 const routes=scheduler(()=>{
  if(mode&&event&&!busy&&!root.hidden)move(event)
 })
 function nativePoint(t,dest){
  const transform=basis(),q=transform.toBoard(dest)
  const center=t.document.getCenterPoint({x:0,y:0,elevation:0,width:t.document.width,height:t.document.height,shape:t.document.shape})
  return transform.fromBoard(Math.round(q.x-center.x)+center.x,Math.round(q.y-center.y)+center.y,dest.y)
 }
 function groundTarget(t,e){
  const dest=v.walkPoint(e,0,{radius:footprintOf(t).radius})
  // Ray hits are sub-pixel. Resolve the final native pixel before costing
  // the route so a stop on a grade starts the next move on the same mesh.
  if(dest&&map.terrain?.samples&&Math.abs(dest.y-(terrainHeight(map.terrain,dest)??Infinity))<.001){
   const p=nativePoint(t,dest)
   p.y=terrainHeight(map.terrain,p)
   if(p.y!=null&&known(p))return p
  }
  return dest
 }
 function preview(e,kind,hover=false){
  const t=selected()
  if(!t?.isOwner||busy)return
  if(mode&&activeEncounter()!==encounter){cancel();return}
  const unit=footprintOf(t)
  const from=legs.at(-1)?.path.at(-1)??unit
  let dest=kind==='fly'?v.plane(e,altitude??from.y):groundTarget(t,e)
  if(kind==='fly'&&dest){
   // Use the same pixel center as the committed native waypoint. A tiny
   // projection offset can otherwise charge another foot or turn a vertical
   // descent into a diagonal one.
   // Wheel events can truncate the pointer to whole CSS pixels. Stabilize
   // nearly integral foot offsets before checking the resulting geometry.
   for(const axis of ['x','z']){
    const delta=dest[axis]-from[axis]
    if(Math.abs(delta-Math.round(delta))<=.1)dest[axis]=from[axis]+Math.round(delta)
   }
   dest=nativePoint(t,dest)
  }
  const others=obstacles(t)
  const speed=rules?.speed(t,'land')??0
  const route=[from,dest,unit.radius,unit.height,others,kind,lockedGroups(map)]
  const key=JSON.stringify(route)
  let path
  if(dest&&previewCache?.geo===geo&&previewCache.key===key)path=previewCache.path
  else if(dest&&hover){
   const reply=routes.request(map,geo.clear,key,{route})
   if(!reply)return
   path=reply.path
   previewCache={geo,key,path}
  }else if(dest)path=geo.plan(...route)
  if(!mode&&dest&&!path)path=nearby(geo,unit,dest,others,lockedGroups(map),known,levelAt)
  const leg={mode:kind,path}
  // A blocker may have moved onto a pinned leg while the pointer was elsewhere.
  if(!hover&&legs.some(l=>contactPath({...l.path[0],radius:unit.radius,height:unit.height},l.path,others.filter(o=>!o.passThrough))!==l.path)){
   cancel();ui.notifications.warn('Route blocked. Choose new waypoints.');return
  }
  const routeLegs=[...legs,leg],flight=mode&&path?flySpeed(t):0
  let plan=path&&(mode?actions(routeLegs,speed,flight):[leg])
  if(plan?.some(action=>!freeStop(action.path.at(-1),unit,others)))plan=null
  clear()
  if(mode)destination(dest,unit,!!plan?.length)
  const height=kind==='fly'?' · ↑ '+altitude.toFixed(1)+' ft · Ctrl + wheel':''
  if(!plan?.length){if(!mode)ui.notifications.info('No reachable destination.');share(null,null);note.textContent='No valid '+kind+' route'+height;return}
  if(!mode)return {leg,plan,t}
  const advice=mode&&advisory(t,routeLegs,speed,flight)
  let feet=0
  const lines=plan.map(move=>move.path.map(p=>new T.Vector3(p.x,p.y+.2,-p.z)))
  for(const [index,move] of plan.entries()){
   for(const group of reaction.events(t,move))marker(group.p,'!'+(group.reactors.length>1?' ×'+group.reactors.length:''))
   const line=routeLine(v,lines[index],lineMat,lines[index-1]?.at(-2),lines[index+1]?.[1])
   line.userData.segment=true
   marks.add(line)
   feet+=pathLength(move.path)
   if(mode&&rules&&!advice)marker(move.path.at(-1),modes[move.mode]+' ◆  '+(move.cost??Math.ceil(feet))+' ft')
  }
  if(advice)for(const mark of advice)marker(mark.point,'Preview · '+mark.label+' '+mark.cost+' ft',false,true)
  for(const [i,l] of legs.entries())marker(l.path.at(-1),'Pin '+(i+1)+(l.mode==='fly'?' ↑ '+l.path.at(-1).y.toFixed(1)+' ft':''))
  note.textContent=!rules?feet.toFixed(1)+' ft'+height:feet.toFixed(1)+' ft · '+(mode?plan.reduce((s,p)=>s+p.cost,0)+' spent · ':'')+plan.length+' action'+(plan.length===1?'':'s')+height
  if(advice){
   const warning=advice.length>1?' · Beyond '+advice[0].label+' → '+advice[1].label:''
   note.textContent=feet.toFixed(1)+' ft · Preview only'+warning+' · Tracked route '+plan.length+' action'+(plan.length===1?'':'s')+height
  }
  project()
  if(mode)share(t,plan)
  return {leg,plan,t}
 }
 function wheel(e){
  if(root.hidden||!mode||busy||!e.ctrlKey)return
  e.preventDefault();e.stopImmediatePropagation()
  if(mode!=='fly')return
  altitude-=Math.sign(e.deltaY)
  v.floorAt(altitude)
  move(e)
 }
 // The canvas and its input handlers persist across native level changes.
 v.surface.addEventListener('wheel',wheel,{capture:true,passive:false})
 function move(e){
  hoverDoor(e)
  if(!mode||busy)return
  event=e
  if(!frame)frame=requestAnimationFrame(()=>{frame=null;if(mode&&event&&!busy)preview(event,mode,true)})
 }
 // A native move is saved before its animation completes. Serialize a
 // correction to the rendered pose before submitting a replacement route.
 // Only the latest validated intent survives the round-trip.
 let journey=null
 function runnable(job){
  const t=job.token
  return journey===job&&!root.hidden&&!root.dataset.editing&&canvas.ready&&
   canvas.scene===t.document.parent&&canvas.tokens.get(t.id)===t&&t.isOwner&&allowed(t)&&game.socket.connected
 }
 function drawStop(t,end){
  clear()
  if(end)circle(end,footprintOf(t))
 }
 function pathTo(t,end){
  const p=footprintOf(t),others=obstacles(t)
  const path=geo.plan(p,end,p.radius,p.height,others,'walk',lockedGroups(map))
  return path?.length>1?path:null
 }
 function redirect(job,end,required=false,arrive=null){
  if(!runnable(job))return false
  if(end&&!pathTo(job.token,end)){
   const t=job.token,other=obstacles(t)
   const fit=!required&&nearby(geo,footprintOf(t),end,other,lockedGroups(map),known,levelAt)
   if(fit)return redirect(job,fit.at(-1))
   if(!required){ui.notifications.info('No reachable destination.');return false}
   end=null
  }
  job.next={end,arrive}
  drawStop(job.token,end)
  if(!job.fixing)job.fixing=correct(job)
  return true
 }
 async function settleSight(job){
  if(game.users.activeGM||game.user.isGM)return
  // The final position can arrive one frame ahead of its visibility reply.
  // Keep the job redirectable until the current sample has been accepted.
  const start=performance.now(),next=job.next
  do{
   await new Promise(requestAnimationFrame)
  }while(!visionReady()&&runnable(job)&&job.next===next&&performance.now()-start<2500)
 }
 async function correct(job){
  try{
   if(job.saving)await job.saving
   if(!runnable(job))return
   const t=job.token,d=t.document,at=body(t)
   if(job.target&&!matchesWaypoint(d._source,job.target))return
   if(job.contested){
    t.stopAnimation({reset:false})
    await d.update(job.origin,{animate:false,karsRedirect:true})
    ui.notifications.info('Destination taken by another token.')
   }else if(t.movementAnimationPromise){
    const q=basis().toBoard(at)
    const center=d.getCenterPoint({x:0,y:0,elevation:0,width:d.width,height:d.height,shape:d.shape})
    const snap={x:Math.round(q.x-center.x),y:Math.round(q.y-center.y),elevation:at.y,level:levelAt(at.y,d)}
    t.stopAnimation({reset:false})
    await d.update(snap,{animate:false,karsRedirect:job.next?.end?'turn':true})
   }
   if(job.next?.arrive&&!job.next.end)await settleSight(job)
   if(!runnable(job)||activeEncounter()||!job.next||game.paused&&!game.user.isGM)return
   // Read the latest intent only after the animated stop is committed.
   // A ground redirect or Escape replaces the entire pending interaction.
   const {end,arrive}=job.next
   if(!end){
    if(!arrive)return
    journey=null;busy=false;cancel(true)
    return arrive()
   }
   const path=pathTo(t,end)
   if(!path){ui.notifications.info('No reachable destination.');return}
   journey=null
   const reached=await travel({plan:[{path,mode:'walk'}],t,approach:!!arrive})
   if(reached&&arrive)return arrive()
   return reached
  }catch(e){console.error('Kars redirect',e);ui.notifications.warn('Unable to redirect this movement.')}
  finally{
   if(journey===job){journey=null;busy=false;cancel()}
  }
 }
 function interrupt(){
  const job=journey
  if(!job)return
  if(!runnable(job)){journey=null;busy=false;clear();return}
  redirect(job,null,true)
 }
 Hooks.on('userConnected',()=>{
  routes.reset();previewCache=null
  const job=journey
  if(job&&!game.users.activeGM&&!game.user.isGM&&runnable(job)&&!routeAllowed(map,job.path))
   redirect(job,job.next?.end??job.path.at(-1),true)
 })
 const remoteStops=new Map()
 function removeRemote(key){
  const prior=remoteStops.get(key)
  if(prior){clearTimeout(prior.handoff);prior.mesh.removeFromParent();remoteStops.delete(key);v.invalidate()}
 }
 function remoteAllowed(t,p){
  return !root.hidden&&!root.dataset.editing&&!activeEncounter()&&t?.document?.parent===canvas.scene&&
   canvas.tokens.get(t.id)===t&&allowed(t)&&!!v.point(t.id)&&p.y<v.floorLimit()&&(game.user.isGM||known(p))
 }
 // Document positions are the accepted stops, even while meshes are in transit.
 // Check synchronously in native update order so only the later mover yields.
 function available(t,p){
  const others=canvas.tokens.placeables.filter(o=>o!==t&&allowed(o))
   .map(o=>movementBody(committed(o),o,game.system.id))
  return freeStop(p,footprintOf(t),others)
 }
 Hooks.on('updateToken',(doc,changes,options,userId)=>{
  if(options.karsTravel&&userId===game.user.id&&journey?.token.document===doc&&
    canvas.scene===doc.parent&&journey.target&&matchesWaypoint(doc._source,journey.target)&&
    !available(journey.token,committed(journey.token)))journey.contested=true
  if(!options.karsRedirect||userId===game.user.id||root.hidden||canvas.scene!==doc.parent||!allowed(doc.object))return
  const q=doc.getCenterPoint({x:doc._source.x,y:doc._source.y,elevation:doc._source.elevation,width:doc.width,height:doc.height,shape:doc.shape})
  v.redirectPose(doc.id,basis().fromBoard(q.x,q.y,doc._source.elevation))
  // Keep the previous authorized stop until the next native move
  // supplies its replacement. Never transmit a proposed destination.
  const prior=remoteStops.get(doc.id)
  if(prior&&options.karsRedirect==='turn'&&remoteAllowed(prior.t,prior.p)){
   clearTimeout(prior.handoff)
   prior.handoff=setTimeout(()=>{if(remoteStops.get(doc.id)===prior)removeRemote(doc.id)},500)
  }else removeRemote(doc.id)
 })
 Hooks.on('moveToken',(doc,move,operation,user)=>{
  // A corrective native position update also emits a moveToken hook.
  if(operation?.karsRedirect==='turn')return
  removeRemote(doc.id)
  if(!operation?.karsTravel||user?.isSelf||user===game.user.id||doc.parent!==canvas.scene)return
  const t=doc.object,end=move.passed?.waypoints?.at(-1)
  if(!t||!end||!allowed(t))return
  const center=doc.getCenterPoint({x:0,y:0,elevation:0,width:doc.width,height:doc.height,shape:doc.shape})
  const p=basis().fromBoard(end.x+center.x,end.y+center.y,end.elevation)
  if(!remoteAllowed(t,p))return
  const mesh=new T.Mesh(footprint,white)
  mesh.scale.setScalar(footprintOf(t).radius);mesh.position.set(p.x,p.y+.12,-p.z)
  mesh.userData.destination=true;v.space.add(mesh);v.invalidate()
  remoteStops.set(t.id,{t,p,mesh})
  queueMicrotask(()=>{
   const done=()=>{
    const current=remoteStops.get(t.id)
    if(current?.mesh===mesh&&!current.handoff)removeRemote(t.id)
   }
   Promise.resolve(t.movementAnimationPromise).then(done,done)
  })
 })
 async function travel({plan,t,approach=false}){
  if(game.paused&&!game.user.isGM)return ui.notifications.warn('Game paused')
  if(mode&&legs.length&&length(body(t),legs[0].path[0])>.08){cancel();return ui.notifications.warn('The miniature moved. Replan the route.')}
  const combat=activeEncounter()
  if(mode&&(!combat||combat!==encounter))return
  const pending=t.document.getFlag(id,'interrupt')
  if(pending?.combat&&pending.combat===combat?.id&&pending.expires>Date.now()&&pending.reactors.some(r=>{
   const reactor=canvas.tokens.get(r)
   return reactor&&budget(reactor)?.reaction&&reactor.document.getFlag(id,'answer')!==pending.key
  }))return ui.notifications.warn('Resolve the pending reaction before moving.')
  const startY=t.document.elevation
  const job=mode?null:journey={token:t,path:plan[0].path}
  share(null,null);actor=t;busy=true;update()
  const transform=basis(),initialGeometry=geo
  const pace=Math.min(100,Math.max(5,Math.round(game.settings.get(id,'movementSpeed')/5)*5))
  const point=t.document.getCenterPoint({x:0,y:0,elevation:0,width:t.document.width,height:t.document.height,shape:t.document.shape})
  ghost.visible=false
  for(const el of labels)if(el.classList.contains('pin')||el.classList.contains('action-stop'))el.remove()
  labels=labels.filter(el=>el.isConnected)
  if(mode)marker(plan.at(-1).path.at(-1),'Destination',true)
  else drawStop(t,plan.at(-1).path.at(-1))
  // Keep a completed receipt only until the next authorized action
  // replaces it. Never clear another user's or a subsequent move's key.
  let completed
  async function finishReceipt(){
   if(!completed)return
   const {doc,key}=completed
   completed=null
   if(doc.parent?.tokens.get(doc.id)===doc&&doc.isOwner&&doc.getFlag(id,'travel')?.key===key)
    await doc.unsetFlag(id,'travel')
  }
  try{
   for(const [i,action] of plan.entries()){
    if(activeEncounter()!==combat)break
    if(isGhost(t)||!t.isOwner||!canvas.ready||canvas.scene!==t.document.parent||game.paused&&!game.user.isGM||
       !game.socket.connected||geo!==initialGeometry||root.hidden||length(body(t),action.path[0])>.15)break
    if(!freeStop(action.path.at(-1),footprintOf(t),obstacles(t))){ui.notifications.info("Destination occupied.");break}
    const before=budget(t)
    const receipt=before&&{user:game.user.id,key:foundry.utils.randomID(),turn:before.turn}
    if(completed&&(completed.doc!==t.document||before?.turn!==completed.turn||t.document.getFlag(id,'travel')?.key!==completed.key))break
    const interrupts=reaction.events(t,action,true)
    const atomic=receipt&&action.mode==='stride'&&!interrupts.length&&action.path.length===2&&levelAt(action.path[1].y,t.document)===t.document._source.level
    if(receipt&&!atomic){
     acknowledged.add(receipt.key)
     // A single native update charges this action and records its start.
     // No automatic continuation or repeat debit on load.
     await t.document.update({['flags.'+id+'.travel']:receipt,['flags.'+id+'.budget']:rules.changeBudget(before,-1,false)})
     if(t.document.getFlag(id,'travel')?.key!==receipt.key)break
     completed=null
    }
    // All samples remain on the native path. In exploration, separate
    // server checkpoints at every tread would defer redirection until
    // the entire movement promise resolves. Retain encounter interrupts.
    const waypoints=points=>points.map(p=>{
     const q=transform.toBoard(p)
     return {x:Math.round(q.x-point.x),y:Math.round(q.y-point.y),elevation:p.y,level:levelAt(p.y,t.document),action:action.mode==='fly'?'fly':'walk',snapped:false,checkpoint:!job,explicit:legs.some(l=>length(l.path.at(-1),p)<.001)}
    })
    note.textContent='Moving · '+(i+1)+' / '+plan.length
    project()
    async function advance(points){
     if(isGhost(t)||activeEncounter()!==combat)return false
     if(!points.length)return true
     if(receipt&&(!atomic&&t.document.getFlag(id,"travel")?.key!==receipt.key||budget(t)?.turn!==receipt.turn)||!game.socket.connected||geo!==initialGeometry||!t.isOwner||!canvas.ready||root.hidden||canvas.scene!==t.document.parent){
      ui.notifications.warn('Scene changed. Replan from the current position.')
      return false
     }
     if(!routeAllowed(map,[body(t),...points]))return false
     const blockers=canvas.tokens.placeables.filter(o=>o!==t&&o.actor&&o.isVisible&&!o.document.hidden&&!allowed(o)).map(footprintOf)
     const safe=contactPath(footprintOf(t),points,blockers)
     if(safe.length&&!freeStop(safe.at(-1),footprintOf(t),obstacles(t)))return false
     const stopped=safe!==points
     if(stopped&&!safe.length){ui.notifications.info('Movement blocked at contact.');return false}
     const nativePath=waypoints(safe),doc=t.document
     const crosses=nativePath.some(p=>p.level!==doc._source.level)
     const origin=canvas.level.id,target=nativePath.at(-1)
     const bridge=crosses&&action.mode==='fly'
     if(crosses)transferring=doc.parent
     if(bridge)v.holdFlight(doc.id,()=>doc.parent?.tokens.get(doc.id)===doc&&doc.isOwner&&!doc.hidden&&game.socket.connected,pace)
     // Foundry v14 accepts additional document data on a single destination.
     // Start and debit this Stride together, never any later action.
     let destination=nativePath
     if(atomic){
      acknowledged.add(receipt.key)
      destination={...target,flags:{[id]:{travel:receipt,budget:rules.changeBudget(before,-1,false)}}}
     }
     if(job){
      if(!available(t,safe.at(-1))){ui.notifications.info('Destination occupied.');return false}
      const {x,y,elevation,level}=doc._source
      job.origin={x,y,elevation,level}
      job.target=target
     }
     const save=doc.move(destination,{showRuler:false,autoRotate:false,karsTravel:!!job,animation:{movementSpeed:pace/canvas.grid.distance}})
     if(job)job.saving=save
     let saved
     try{saved=await save}
     finally{
      if(atomic&&doc.getFlag(id,'travel')?.key===receipt.key)completed={doc,...receipt}
     }
     if(saved&&job?.contested&&journey===job&&!job.next){
      redirect(job,null,true)
      return false
     }
     if(!saved||job&&(journey!==job||job.next)||atomic&&completed?.key!==receipt.key)return false
     if(job)job.saving=null
     if(crosses){
      // The native move, the animation, and Foundry's auto-view change
      // have separate lifetimes. A destroyed sprite may still report the
      // previous waypoint. Only continue on the current, settled token.
      const scene=doc.parent
      const follows=origin!==target.level&&!game.user.isGM&&!scene.tokens.some(o=>
       o!==doc&&!o.hidden&&o.isOwner&&o._source.level===origin&&(!scene.tokenVision||o.sight.enabled))
      const result=await settleLanding(()=>{
       if(!game.socket.connected||root.hidden||geo!==initialGeometry||isGhost(doc)||!doc.isOwner||
        scene.tokens.get(doc.id)!==doc||game.paused&&!game.user.isGM)return {abort:'scene or ownership changed'}
       if(!matchesWaypoint(doc._source,target))return {abort:'native destination changed'}
       if(receipt&&doc.getFlag(id,'travel')?.key!==receipt.key)return {abort:'movement receipt changed'}
       if(canvas.loading||!canvas.ready)return {wait:'canvas not ready'}
       if(canvas.scene!==scene)return {abort:'scene changed'}
       if(follows&&canvas.level.id===origin)return {wait:'waiting for destination level'}
       if(bridge&&!v.landed(doc.id))return {wait:'finishing flight animation'}
       const token=canvas.tokens.get(doc.id)
       if(!token||token.destroyed||token.document!==doc)return {wait:'waiting for miniature'}
       if(!token.isOwner||receipt&&budget(token)?.turn!==receipt.turn)return {abort:'turn or ownership changed'}
       return {token,ready:length(body(token),safe.at(-1))<.15,wait:'miniature position still updating'}
      })
      transferring=null
      if(!result.token){
       ui.notifications.warn('Movement stopped at level change ('+result.reason+'). Check the miniature before continuing.')
       return false
      }
      if(bridge)v.releaseFlight(doc.id)
      t=actor=result.token
      if(!t.controlled)t.control({releaseOthers:true})
      refresh()
     }else await t.movementAnimationPromise
     if(stopped){
      if(receipt)await t.document.unsetFlag(id,"travel")
      ui.notifications.info('Movement stopped at contact.')
      return false
     }
     return length(body(t),points.at(-1))<.15
    }
    let cursor=0,feet=0
    for(const group of interrupts){
     const next=[]
     while(cursor+1<action.path.length){
      const distance=length(action.path[cursor],action.path[cursor+1])
      if(feet+distance>group.feet+.001)break
      feet+=distance;next.push(action.path[++cursor])
     }
     if(length(next.at(-1)??body(t),group.p)>.025)next.push(group.p)
     if(!await advance(next))return
     note.textContent='Waiting for reactions'
     if(!await reaction.wait(t,group))return
    }
    if(!await advance(action.path.slice(cursor+1)))break
    if(length(body(t),action.path.at(-1))>.15)break
    if(receipt)completed={doc:t.document,...receipt}
    for(const line of [...marks.children])if(line.userData.segment){line.removeFromParent();line.geometry.dispose();break}
    v.invalidate()
   }
   if(approach&&job&&!job.next&&journey===job)await settleSight(job)
   return !!job&&!job.next&&journey===job&&length(body(t),job.path.at(-1))<.15
  }catch(err){console.error('Kars route',err);ui.notifications.warn('Movement stopped. Check the native token position.')}
  finally{
   if(completed)await finishReceipt().catch(err=>console.warn('Kars movement receipt',err))
   if(job&&(job.next||journey!==job))return
   if(job)journey=null
   v.releaseFlight(t.id)
   transferring=null
   if((previousLimit!=null||map.undergroundFloors?.length&&startY!==t.document.elevation)&&canvas.ready&&canvas.scene===t.document.parent){
    previousLimit=null
    v.floorAt(t.document.elevation)
   }
   busy=false;cancel(!!ticket?.pending)
  }
 }
 // An animated placeable can lag behind on a background GM tab.
 // Door authority uses only the server-applied TokenDocument coordinates.
 // Animated sight and discovery continue to consume played positions.
 function committed(t){
  const doc=t.document,{x,y,elevation}=doc._source
  const center=doc.getCenterPoint({x,y,elevation,width:doc.width,height:doc.height,shape:doc.shape})
  return {...body(t),...basis().fromBoard(center.x,center.y,elevation)}
 }
 function adjacent(t,d,p){
  if(!t||t.document.hidden||!d)return false
  return reachableHandle(p??body(t),d)
 }
 function reachableHandle(p,d){return leavesFor(map,d).some(l=>reachableLeaf(p,l))}
 function reachableLeaf(p,d){
  const a=d.hinge
  if(p.y>=a.y+d.height||p.y+p.height<=a.y)return false
  // A swung leaf and the clear threshold are both usable, from either side.
  for(const b of d.open?[d.closed,d.swung]:[d.closed]){
   if(!b||pointGap(p,a,b)>p.radius+5)continue
   const dx=b.x-a.x,dz=b.z-a.z
   const k=Math.min(.9,Math.max(.1,((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1)))
   const x=a.x+dx*k,z=a.z+dz*k,dist=Math.hypot(p.x-x,p.z-z)
   const y=Math.min(a.y+d.height*.5,p.y+p.height*.5)
   const offset=d.open?0:Math.min(.75,dist)
   if(geo.clear({...p,y},{x:x+(p.x-x)*offset/(dist||1),y,z:z+(p.z-z)*offset/(dist||1)}))return true
  }
  return false
 }
 function blocksClose(p,d){
  return d.open&&p.y<d.hinge.y+d.height&&p.y+p.height>d.hinge.y&&pointGap(p,d.hinge,d.closed)<p.radius-.001
 }

 Hooks.on('updateToken',(doc,changes,options,userId)=>{
  if(!changes.flags?.[id]?.doorRequest?.nonce)return
  const request=doc.getFlag(id,'doorRequest')
  if(isGhost(doc)||!request||request.nonce!==changes.flags[id].doorRequest.nonce||!canvas.ready||game.users.activeGM!==game.user||game.paused||root.hidden||canvas.scene!==doc.parent||request.revision!==map.revision)return
  const user=game.users.get(userId)
  const leaf=map.doors.find(d=>d.id===request.door)
  if(!leaf||leaf.locked||request.open!==!leaf.open||root.dataset.editing||!user?.active||!doc.object||
    !doc.canUserModify(user,'update')||!doc.actor?.testUserPermission(user,'OWNER'))return
  const p=committed(doc.object)
  if(leavesFor(map,leaf).some(l=>l.locked||concealed(map,l,[p],userId))||!adjacent(doc.object,leaf,p))return
  door(leaf)
 })
 // Only Play owns these controls. Never forward a pointer through a disabled icon.
 const panel=document.createElement('div')
 panel.className='kars-door'
 panel.hidden=true
 panel.innerHTML='<button type="button" data-door="toggle"><img alt=""></button><button type="button" data-door="lock" aria-disabled="true"><img alt=""><i class="fa-solid fa-lock-open"></i></button><button type="button" data-door="pick" aria-label="Pick lock" aria-disabled="true"><i class="fa-solid fa-screwdriver-wrench"></i></button>'
 root.append(panel)
 const [toggle,lock,pickLock]=panel.children
 // The mounted view survives scene teardown. Dismiss its ticket while retaining the controls.
 const capture={capture:true}
 let ticket,leaveTimer,press
 function dismiss(){
  clearTimeout(leaveTimer)
  if(!ticket)return
  ticket=press=null
  panel.hidden=true
  v.highlightDoor?.(null)
 }
 function leave(){clearTimeout(leaveTimer);leaveTimer=setTimeout(dismiss,220)}
 function canApproach(t){
  return !!journey&&journey.token===t&&!transferring&&!mode&&!activeEncounter()&&runnable(journey)
 }
 function eligible(d,t){
  if(!d||mode||busy&&!canApproach(t)||!doorPlay()||root.hidden||root.dataset.editing||!canvas.ready||!game.socket.connected)return false
  const user=game.user
  if(user.isGM)return true
  const a=d.hinge,b=d.closed,w=Math.hypot(b.x-a.x,b.z-a.z)
  if(!w||![-.7,.7].some(r=>known({x:(a.x+b.x)/2+r*(b.z-a.z)/w,y:a.y+.1,z:(a.z+b.z)/2-r*(b.x-a.x)/w})))return false
  return t?.controlled&&t.isOwner&&allowed(t)&&!t.document.hidden&&t.document.parent===canvas.scene&&
   canvas.tokens.get(t.id)===t&&t.document.canUserModify(user,'update')&&t.actor?.testUserPermission(user,'OWNER')&&
   leavesFor(map,d).every(l=>!concealed(map,l,[body(t)],user.id))
 }
 function location(){
  if(!ticket)return
  const {d,scene,user,token,revision}=ticket
  if(scene!==canvas.scene||game.user!==user||revision!==map.revision||selected()!==token||!eligible(d,token))return dismiss()
  const point=v.doorAnchor(d,leavesFor(map,d))
  if(!point)return dismiss()
  panel.style.left=point[0]+'px';panel.style.top=point[1]+'px'
  return true
 }
 function hoverDoor(e){
  if(active()&&!canApproach(selected())||!doorPlay()||!map?.doors?.length)return dismiss()
  const hit=v.pickFrame?.(e)??v.pickDoor(e)
  if(!hit||v.pick?.(e)){if(ticket)leave();return}
  clearTimeout(leaveTimer)
  if(ticket&&leavesFor(map,ticket.d).some(l=>l.id===hit.id))return
  dismiss()
  const d=map.doors.find(x=>x.id===hit.id),token=selected(),user=game.user
  if(!eligible(d,token))return
  ticket={d,scene:canvas.scene,user,token,revision:map.revision}
  if(!location())return
  paintDoor(d,false)
 }
 function paintDoor(d,expanded){
  const user=game.user,icons=CONFIG.controlIcons,locked=user.isGM&&d.locked
  const path=d.open?icons.doorOpen:locked?icons.doorLocked:user.isGM&&d.secret?icons.doorSecret:icons.doorClosed
  toggle.querySelector('img').src=foundry.utils.getRoute(path)
  toggle.setAttribute('aria-label',d.open?'Close door':'Open door')
  lock.setAttribute('aria-label',locked?'Unlock door':'Lock door')
  lock.querySelector('img').src=foundry.utils.getRoute(icons.doorLocked)
  lock.querySelector('img').hidden=!!locked
  lock.querySelector('i').hidden=!locked
  lock.hidden=pickLock.hidden=!expanded
  panel.hidden=false
  v.highlightDoor?.(d.id,leavesFor(map,d))
 }
 panel.addEventListener('pointerover',()=>clearTimeout(leaveTimer))
 panel.addEventListener('pointerleave',leave)
 for(const name of ['pointerdown','pointerup','dblclick','contextmenu','click','auxclick']){
  panel.addEventListener(name,e=>{
   e.preventDefault();e.stopPropagation()
   if(!ticket||!toggle.contains(e.target)||!location())return
   if(name==='pointerdown')press=ticket
   if(name==='contextmenu'){lock.hidden=pickLock.hidden=!lock.hidden;return}
   if(name!=='click'||e.button!==0)return
   if(ticket.pending||busy&&!canApproach(ticket.token)||e.detail&&press!==ticket)return
   press=null
   const intent=ticket,{d,scene,revision}=intent
   const live=snapshot(scene)
   if(live?.revision!==revision||JSON.stringify(live.doors.find(x=>x.id===d.id))!==JSON.stringify(d))return dismiss()
   intent.pending=true
   interact(d).catch(()=>ui.notifications.warn('Door request failed. Check the current scene.'))
    .finally(()=>{intent.pending=false})
  })
 }
 window.addEventListener('keydown',e=>{
  if(ticket&&e.key==='Escape'){if(busy){dismiss();return}e.preventDefault();e.stopImmediatePropagation();dismiss()}
 },capture)
 window.addEventListener('pointerdown',e=>{
  if(!ticket||panel.contains(e.target))return
  if(!lock.hidden&&e.target===v.surface){e.stopImmediatePropagation();e.preventDefault()}
  dismiss()
 },capture)
 window.addEventListener('blur',dismiss,capture)

 function offlineWall(d){
  if(!game.user.hasPermission('WALL_DOORS')){
   ui.notifications.info('You do not have permission to operate doors.');return
  }
  if(!visionReady()){ui.notifications.info('Waiting for current room visibility.');return}
  if(!exploredPair(map,sides(map,d))){
   ui.notifications.info('Without a GM, both sides must already be explored.');return
  }
  const wall=backing(canvas.scene,d)
  if(!wall||wall.ds!==Number(d.open)){
   ui.notifications.info('This door needs a GM present.');return
  }
  return wall
 }
 async function interact(d){
  if(game.user.isGM&&!busy)return door(d)
  if(game.paused||!game.socket.connected){
   ui.notifications.info('Play must be connected and unpaused.');return false
  }
  const gm=game.users.activeGM?.id
  if(!gm&&!visionReady()){
   const hold=ticket,start=performance.now()
   do{
    await new Promise(requestAnimationFrame)
    if(ticket!==hold||!hold?.pending||!location()||game.users.activeGM)return false
   }while(!visionReady()&&performance.now()-start<2500)
  }
  if(!gm&&!offlineWall(d))return false
  const t=selected(),doc=t?.document,user=game.user,scene=canvas.scene,rev=map.revision
  function permitted(){
   return t&&t===selected()&&t.controlled&&allowed(t)&&!doc.hidden&&t.isOwner&&doc.parent===scene&&
    canvas.ready&&canvas.scene===scene&&canvas.tokens.get(t.id)===t&&map.revision===rev&&
    doc.canUserModify(user,'update')&&t.actor?.testUserPermission(user,'OWNER')&&
    gm===game.users.activeGM?.id&&!game.paused&&game.socket.connected&&!root.hidden&&!root.dataset.editing&&
    leavesFor(map,d).every(l=>!l.locked&&!concealed(map,l,[body(t)],user.id))
  }
  if(!permitted())return false
  const unit=body(t)
  if(leavesFor(map,d).some(l=>blocksClose(unit,l))){
   ui.notifications.info('Step clear of the doorway before closing it.');return false
  }
  async function arrive(){
   if(activeEncounter()||!permitted()||!adjacent(t,d)||!adjacent(t,d,committed(t)))return false
   const current=snapshot(scene)
   const live=current?.doors.find(x=>x.id===d.id)
   if(current?.revision!==rev||!live||live.open!==d.open||live.locked)return false
   return door(live)
  }
  const job=canApproach(t)?journey:null
  if(busy&&!job)return false
  if(adjacent(t,d)){
   if(!job)return door(d)
   return redirect(job,null,false,arrive)&&job.fixing
  }
  if(activeEncounter()||mode){
   ui.notifications.info('Move within reach of the door first.');return false
  }
  const base=footprintOf(t)
  const stops=leavesFor(map,d).flatMap(l=>[
   ...approachPoints(base,l),...l.open&&l.swung?approachPoints(base,{...l,closed:l.swung}):[]
  ]).sort((a,b)=>length(base,a)-length(base,b))
  for(const end of stops){
   if(leavesFor(map,d).some(l=>blocksClose({...unit,...end},l))||!known(end)||!geo.walk(end,end,base.radius,unit.height)||!reachableHandle({...unit,...end},d))continue
   const path=pathTo(t,end)
   if(!path)continue
   if(job)return redirect(job,end,false,arrive)&&job.fixing
   if(!await travel({plan:[{mode:'walk',path}],t,approach:true}))return false
   return arrive()
  }
  ui.notifications.info('No reachable approach to this door.')
  return false
 }
 async function door(d){
  if(!game.user.isGM){
   const t=selected()
   if(game.paused||!game.socket.connected)return false
   if(!adjacent(t,d))return ui.notifications.info('Select an owned miniature near this doorway.')
   if(!game.users.activeGM){
    const wall=offlineWall(d)
    if(!wall||!adjacent(t,d,committed(t)))return false
    if(d.open&&canvas.tokens.placeables.some(o=>o.actor&&!isGhost(o)&&leavesFor(map,d).some(l=>blocksClose(committed(o),l)))){
     ui.notifications.info('The doorway is obstructed.');return false
    }
    await wall.update({ds:d.open?0:1})
    return true
   }
   await t.document.setFlag(id,'doorRequest',{door:d.id,open:!d.open,revision:map.revision,nonce:foundry.utils.randomID()})
   return true
  }
  const next=structuredClone(map),leaf=next.doors.find(x=>x.id===d.id)
  if(leaf.open)for(const t of canvas.tokens.placeables.filter(t=>t.actor&&!isGhost(t))){
   if(leavesFor(next,leaf).some(l=>blocksClose(committed(t),l))){
    ui.notifications.warn('Door blocked by a miniature');return false
   }
  }
  const open=!leaf.open
  for(const l of leavesFor(next,leaf))l.open=open
  try{await publish(canvas.scene,next,map.revision);return true}catch(e){ui.notifications.warn(e.message);return false}
 }
 function click(e,t){
  if(busy){
   if(journey&&!t&&(e.button===0||e.button===2)&&(v.pickDoor(e)??v.pickFrame?.(e)))return true
   if(journey&&e.button===2&&!t&&!activeEncounter()&&!transferring){
    if(!mayRedirect(journey.token,selected())){ui.notifications.info("Wait for the moving miniature to finish.");return true}
    const end=groundTarget(journey.token,e)
    if(end)redirect(journey,end)
    else ui.notifications.info('No reachable destination.')
   }
   return e.button!==0||!t
  }
  if(mode&&e.button===2){
   if(legs.length){mode=legs.pop().mode;altitude=mode==='fly'?(legs.at(-1)?.path.at(-1).y??body(actor).y):null;if(previousLimit!=null)v.floorAt(altitude??legs.at(-1)?.path.at(-1).y??body(actor).y);preview(e,mode);update()}else cancel()
   return true
  }
  if(!mode&&!t&&(e.button===2||e.button===0)){
   const hit=v.pickDoor(e)??v.pickFrame?.(e)
   if(hit)return true
  }
  const explore=!mode&&e.button===2&&!t&&!activeEncounter()&&selected()?.isOwner
  if(!explore&&!(mode&&e.button===0))return false
  const result=preview(e,mode??'walk')
  if(result){
   if(mode&&e.ctrlKey){legs.push(result.leg);update()}
   else travel(result)
  }
  return true
 }
 function dropToken(tokenId){
  if(journey?.token.id===tokenId){journey=null;clear();dismiss()}
  if(actor?.id===tokenId){clear();cancel()}
 }
 return {dropToken,transfer:()=>transferring,dispose:(retain=false)=>{reaction.reset();for(const key of remoteStops.keys())removeRemote(key);if(journey){journey=null;busy=false;clear()}dismiss();previewCache=null;if(retain)routes.pause();else routes.reset()},routeStats:()=>({...routes.stats}),geometry:()=>geo,clear:(a,b,sight)=>geo.clear(a,b,sight),update,click,move,active,cancel,choose,load(data,dynamic){for(const id of shared.keys())forget(id);cancel(true);const reuse=dynamic||leavesOnly(map,data);map=data;if(reuse&&geo){geo.doors(map.doors);geo={...geo}}else geo=geometry(data)
   // Retain the presentation, never a press from a prior scene revision.
   if(ticket){
    const d=map.doors.find(x=>x.id===ticket.d.id)
    if(!d||ticket.scene!==canvas.scene||JSON.stringify([d.hinge,d.closed])!==JSON.stringify([ticket.d.hinge,ticket.d.closed]))dismiss()
    else{
     ticket={...ticket,d,revision:data.revision,pending:false}
     if(location())paintDoor(d,!lock.hidden)
    }
   }
   routes.request(map,geo.clear,"warm",{bodies:new Map(),own:[],pairs:[]})}}
}
