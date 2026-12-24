import {rules} from './rules.mjs'
import {settleLanding,matchesWaypoint} from './handoff.mjs'
import {stroke,strokeMaterial} from './stroke.mjs'
import {scheduler} from './queries.mjs'
import * as T from './three.module.js'
import {reserved,overlay,badge} from './ink.mjs'
import {contactPath,geometry,actions,advisory,length,pointGap} from './navigation.mjs'
import {reactions} from './reaction.mjs'
import {budget} from './ring.mjs'
import {pathLength} from './spatial.mjs'
import {concealed} from './rooms.mjs'
import {publish,id} from './scene.mjs'

export function walking({root,v,selected,allowed,body,basis,levelAt,refresh}){
 const ink=overlay(root,v)
 const leaders=ink.line('leader',false)
 const marks=new T.Group()
 v.space.add(marks)
 const lineMat=strokeMaterial()
 const ghost=new T.Mesh(new T.CylinderGeometry(.5,.5,1,32),new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.52,depthWrite:false}))
 ghost.visible=false;v.space.add(ghost)
 const invalid=new T.MeshBasicMaterial({color:0xff4444,transparent:true,depthWrite:false})
 const white=new T.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false})
 const footprint=new T.RingGeometry(.94,1,64).rotateX(-Math.PI/2)
 function destination(p,unit,valid){
  if(!p)return
  const m=new T.Mesh(footprint,valid?white:invalid)
  m.scale.setScalar(unit.radius);m.position.set(p.x,p.y+.12,-p.z)
  marks.add(m)
  ghost.visible=valid
  ghost.scale.set(unit.radius*1.2,unit.height,unit.radius*1.2)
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
 let map,geo,mode,actor,busy=false,legs=[],labels=[],frame,event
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
   if(!root.hidden&&mode&&!busy&&game.combat?.started&&allowed(t)&&t.isOwner&&t.document.parent===canvas.scene)share(t,plan)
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
  if(root.hidden||!game.combat?.started||!sample||sample.scene!==canvas.scene.id)return
  const user=game.users.get(userId),t=canvas.tokens.get(sample.token)
  if(!user||user.isGM||!allowed(t)||!t.actor.testUserPermission(user,'OWNER'))return
  const path=sample.path
  if(!Array.isArray(path)||path.length<2||path.length>256||path.some(p=>!Array.isArray(p)||p.length!==3||p.some(x=>!Number.isFinite(x)||Math.abs(x)>100000)))return
  const points=path.map(([x,y,z])=>new T.Vector3(x,y+.15,-z))
  const line=stroke(points,lineMat)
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
 let pendingDoor
 function cancel(){
  pendingDoor=null
  if(previousLimit!=null)v.setLimit(previousLimit)
  previousLimit=null
  share(null,null);altitude=mode=actor=event=null;legs=[]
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
  for(const [id,plan] of shared)if(!allowed(plan.t)||!game.combat?.started)forget(id)
  const t=selected()
  if(actor&&actor!==t&&!busy){cancel();return}
  pad.hidden=!game.combat?.started||!t?.isOwner||rules&&!rules.mobile(t)||!v.point(t.id)&&!mode
  if(t?.isOwner)recover(t)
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
  pendingDoor=null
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
 function preview(e,kind,hover=false){
  const t=selected()
  if(!t?.isOwner||busy)return
  if(!game.combat?.started&&mode){cancel();return}
  const unit=body(t)
  const from=legs.at(-1)?.path.at(-1)??unit
  let dest=kind==='fly'?v.plane(e,altitude??from.y):v.walkPoint(e,0)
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
   const transform=basis(),q=transform.toBoard(dest)
   const center=t.document.getCenterPoint({x:0,y:0,elevation:0,width:t.document.width,height:t.document.height,shape:t.document.shape})
   dest=transform.fromBoard(Math.round(q.x-center.x)+center.x,Math.round(q.y-center.y)+center.y,dest.y)
  }
  const others=canvas.tokens.placeables.filter(o=>allowed(o)&&o!==t).map(body)
  const speed=rules?.speed(t,'land')??0
  const route=[from,dest,unit.radius,unit.height,others,kind]
  const key=JSON.stringify(route)
  let path
  if(dest&&previewCache?.geo===geo&&previewCache.key===key)path=previewCache.path
  else if(dest&&hover){
   const reply=routes.request(map,geo.clear,key,{route})
   if(!reply)return
   path=reply.path
   previewCache={geo,key,path}
  }else if(dest)path=geo.plan(...route)
  const leg={mode:kind,path}
  // A blocker may have moved onto a pinned leg while the pointer was elsewhere.
  if(!hover&&legs.some(l=>contactPath({...l.path[0],radius:unit.radius,height:unit.height},l.path,others)!==l.path)){
   cancel();ui.notifications.warn('Route blocked. Choose new waypoints.');return
  }
  const routeLegs=[...legs,leg],flight=mode&&path?flySpeed(t):0
  const plan=path&&(mode?actions(routeLegs,speed,flight):[leg])
  clear()
  if(mode)destination(dest,unit,!!plan?.length)
  const height=kind==='fly'?' · ↑ '+altitude.toFixed(1)+' ft · Ctrl + wheel':''
  if(!plan?.length){share(null,null);note.textContent='No valid '+kind+' route'+height;return}
  const advice=mode&&advisory(t,routeLegs,speed,flight)
  let feet=0
  for(const move of plan){
   for(const group of reaction.events(t,move))marker(group.p,'!'+(group.reactors.length>1?' ×'+group.reactors.length:''))
   const line=stroke(move.path.map(p=>new T.Vector3(p.x,p.y+.2,-p.z)),lineMat)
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
  if(!mode||busy)return
  event=e
  if(!frame)frame=requestAnimationFrame(()=>{frame=null;if(mode&&event&&!busy)preview(event,mode,true)})
 }
 async function travel({plan,t}){
  if(game.paused&&!game.user.isGM)return ui.notifications.warn('Game paused')
  if(mode&&legs.length&&length(body(t),legs[0].path[0])>.08){cancel();return ui.notifications.warn('The miniature moved. Replan the route.')}
  const pending=t.document.getFlag(id,'interrupt')
  if(pending?.combat&&pending.combat===game.combat?.id&&pending.expires>Date.now()&&pending.reactors.some(r=>{
   const reactor=canvas.tokens.get(r)
   return reactor&&budget(reactor)?.reaction&&reactor.document.getFlag(id,'answer')!==pending.key
  }))return ui.notifications.warn('Resolve the pending reaction before moving.')
  share(null,null);actor=t;busy=true;update()
  const transform=basis(),initialGeometry=geo
  const point=t.document.getCenterPoint({x:0,y:0,elevation:0,width:t.document.width,height:t.document.height,shape:t.document.shape})
  ghost.visible=false
  for(const el of labels)if(el.classList.contains('pin')||el.classList.contains('action-stop'))el.remove()
  labels=labels.filter(el=>el.isConnected)
  marker(plan.at(-1).path.at(-1),'Destination',true)
  try{
   for(const [i,action] of plan.entries()){
    if(!t.isOwner||!canvas.ready||canvas.scene!==t.document.parent||game.paused&&!game.user.isGM)break
    const before=budget(t)
    const receipt=before&&{user:game.user.id,key:foundry.utils.randomID(),turn:before.turn}
    if(receipt){
     acknowledged.add(receipt.key)
     // A single native update charges this action and records its start.
     // No automatic continuation or repeat debit on load.
     await t.document.update({['flags.'+id+'.travel']:receipt,['flags.'+id+'.budget']:rules.changeBudget(before,-1,false)})
     if(t.document.getFlag(id,'travel')?.key!==receipt.key)break
    }
    const waypoints=points=>points.map(p=>{
     const q=transform.toBoard(p)
     return {x:Math.round(q.x-point.x),y:Math.round(q.y-point.y),elevation:p.y,level:levelAt(p.y),action:action.mode==='fly'?'fly':'walk',snapped:false,checkpoint:true,explicit:legs.some(l=>length(l.path.at(-1),p)<.001)}
    })
    note.textContent='Moving · '+(i+1)+' / '+plan.length
    project()
    async function advance(points){
     if(!points.length)return true
     if(receipt&&(t.document.getFlag(id,"travel")?.key!==receipt.key||budget(t)?.turn!==receipt.turn)||!game.socket.connected||geo!==initialGeometry||!t.isOwner||!canvas.ready||root.hidden||canvas.scene!==t.document.parent){
      ui.notifications.warn('Scene changed. Replan from the current position.')
      return false
     }
     const blockers=canvas.tokens.placeables.filter(o=>o!==t&&o.actor&&o.isVisible&&!o.document.hidden&&!allowed(o)).map(body)
     const safe=contactPath(body(t),points,blockers)
     const stopped=safe!==points
     if(stopped&&!safe.length){ui.notifications.info('Movement blocked at contact.');return false}
     const nativePath=waypoints(safe),doc=t.document
     const crosses=nativePath.some(p=>p.level!==doc._source.level)
     const origin=canvas.level.id,target=nativePath.at(-1)
     const bridge=crosses&&action.mode==='fly'
     if(crosses)transferring=doc.parent
     if(bridge)v.holdFlight(doc.id,()=>doc.parent?.tokens.get(doc.id)===doc&&doc.isOwner&&!doc.hidden&&game.socket.connected,canvas.grid.distance*1.5)
     if(!await doc.move(nativePath,{showRuler:false,autoRotate:false,animation:{movementSpeed:1.5}}))return false
     if(crosses){
      // The native move, the animation, and Foundry's auto-view change
      // have separate lifetimes. A destroyed sprite may still report the
      // previous waypoint. Only continue on the current, settled token.
      const scene=doc.parent
      const follows=origin!==target.level&&!game.user.isGM&&!scene.tokens.some(o=>
       o!==doc&&!o.hidden&&o.isOwner&&o._source.level===origin&&(!scene.tokenVision||o.sight.enabled))
      const result=await settleLanding(()=>{
       if(!game.socket.connected||root.hidden||geo!==initialGeometry||!doc.isOwner||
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
    for(const group of reaction.events(t,action,true)){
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
    if(receipt&&t.document.getFlag(id,"travel")?.key===receipt.key)await t.document.unsetFlag(id,"travel")
    for(const line of [...marks.children])if(line.userData.segment){line.removeFromParent();line.geometry.dispose();break}
    v.invalidate()
   }
  }catch(err){console.error('Kars route',err);ui.notifications.warn('Movement stopped. Check the native token position.')}
  finally{
   v.releaseFlight(t.id)
   transferring=null
   if(previousLimit!=null&&canvas.ready&&canvas.scene===t.document.parent){
    previousLimit=null
    v.floorAt(t.document.elevation)
   }
   busy=false;cancel()
  }
 }
 function adjacent(t,d){
  if(!t||t.document.hidden||!d)return false
  const p=body(t)
  return p.y<d.hinge.y+d.height&&p.y+p.height>d.hinge.y&&pointGap(p,d.hinge,d.closed)<=p.radius+5
 }
 Hooks.on('updateToken',(doc,changes,options,userId)=>{
  if(!changes.flags?.[id]?.doorRequest?.nonce)return
  const request=doc.getFlag(id,'doorRequest')
  if(!request||game.users.activeGM!==game.user||game.paused||root.hidden||canvas.scene!==doc.parent||request.revision!==map.revision)return
  const user=game.users.get(userId)
  const leaf=map.doors.find(d=>d.id===request.door)
  if(!leaf||root.dataset.editing||!user||!doc.object||concealed(map,leaf,[body(doc.object)],userId)||!doc.canUserModify(user,'update')||!doc.actor?.testUserPermission(user,'OWNER')||!adjacent(doc.object,leaf))return
  door(leaf)
 })
 // A request is valid only for this view, selection and door snapshot.
 // The provider receives no recipe, door identifier or privileged flags.
 function offerDoor(hit){
  pendingDoor=null
  const scene=canvas.scene,token=selected(),user=game.user,original=map
  const revision=map.revision,open=hit.open,key=hit.id
  const document=token?.document,actor=token?.actor
  const prior=JSON.stringify(map.doors.find(d=>d.id===key))
  function current(){
   if(active()||root.hidden||root.dataset.editing||!canvas.ready||canvas.scene!==scene||
      game.user!==user||game.paused||!game.socket.connected||map!==original||
      !game.users.activeGM||user.isGM&&game.users.activeGM!==user)return
   if(!token||!actor||selected()!==token||!token.controlled||!token.isOwner||!allowed(token)||
      !v.point(key)||!v.point(token.id)||canvas.tokens.get(token.id)!==token||token.document!==document||token.actor!==actor||
      document.parent!==scene||!document.canUserModify(user,'update')||!actor.testUserPermission(user,'OWNER'))return
   const live=scene.getFlag(id,'scene')
   if(live?.revision!==revision||map.revision!==revision)return
   const d=live.doors.find(x=>x.id===key)
   if(!d||d.open!==open||!adjacent(token,d)||concealed(live,d,[body(token)],user.id))return
   const local=map.doors.find(x=>x.id===key)
   if(local&&JSON.stringify(local)===prior&&JSON.stringify(d)===prior)return local
  }
  if(!current())return
  const ticket={}
  pendingDoor=ticket
  async function confirm(){
   if(pendingDoor!==ticket)return false
   pendingDoor=null
   const d=current()
   if(!d)return false
   try{return await door(d)===true}
   catch{ui.notifications.warn('Door request failed. Check the current scene.');return false}
  }
  try{
   if(rules.doorMenu(Object.freeze({open,token,confirm}))===true)return
  }catch{ui.notifications.warn('Door menu unavailable.')}
  if(pendingDoor===ticket)pendingDoor=null
 }
 async function door(d){
  if(!game.user.isGM){
   const t=selected()
   if(!game.users.activeGM||game.paused)return ui.notifications.info('A GM must be present and play unpaused.')
   if(!adjacent(t,d))return ui.notifications.info('Select an owned miniature near this doorway.')
   await t.document.setFlag(id,'doorRequest',{door:d.id,revision:map.revision,nonce:foundry.utils.randomID()})
   return true
  }
  const next=structuredClone(map),leaf=next.doors.find(x=>x.id===d.id)
  const tip=leaf.closed
  if(leaf.open)for(const t of canvas.tokens.placeables.filter(t=>t.actor)){
   const p=body(t)
   if(p.y<leaf.hinge.y+leaf.height&&p.y+p.height>leaf.hinge.y&&pointGap(p,leaf.hinge,tip)<p.radius-.001){
    ui.notifications.warn('Door blocked by a miniature');return false
   }
  }
  leaf.open=!leaf.open
  try{await publish(canvas.scene,next,map.revision);return true}catch(e){ui.notifications.warn(e.message);return false}
 }
 function click(e,t){
  if(busy)return e.button!==0||!t
  if(mode&&e.button===2){
   if(legs.length){mode=legs.pop().mode;altitude=mode==='fly'?(legs.at(-1)?.path.at(-1).y??body(actor).y):null;if(previousLimit!=null)v.floorAt(altitude??legs.at(-1)?.path.at(-1).y??body(actor).y);preview(e,mode);update()}else cancel()
   return true
  }
  if(!mode&&e.button===2&&!t&&typeof rules?.doorMenu==='function'){
   const hit=v.pickDoor(e)
   if(hit){offerDoor(hit);return true}
  }
  pendingDoor=null
  if(!mode&&e.button===0&&!t){
   const d=v.pickDoor(e)
   if(d){door(d);return true}
  }
  const explore=!mode&&e.button===2&&!t&&!game.combat?.started&&selected()?.isOwner
  if(!explore&&!(mode&&e.button===0))return false
  const result=preview(e,mode??'walk')
  if(result){
   if(mode&&e.ctrlKey){legs.push(result.leg);update()}
   else travel(result)
  }
  return true
 }
 return {transfer:()=>transferring,dispose:()=>{pendingDoor=null;routes.reset()},routeStats:()=>({...routes.stats}),geometry:()=>geo,clear:(a,b,sight)=>geo.clear(a,b,sight),update,click,move,active,cancel,choose,load(data,dynamic){for(const id of shared.keys())forget(id);cancel();map=data;if(dynamic&&geo){geo.doors(map.doors);geo={...geo}}else geo=geometry(data);routes.request(map,geo.clear,"warm",{bodies:new Map(),own:[],pairs:[]})}}
}
