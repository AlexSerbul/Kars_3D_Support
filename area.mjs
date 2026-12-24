import * as T from './three.module.js'
import {aiming} from './aim.mjs'
import {id} from './scene.mjs'
import {center,samples,placement,affected} from './spatial.mjs'

const vec=p=>new T.Vector3(p.x,p.y,-p.z)
export function templates({root,v,body,allowed,selected,walk,refresh}){
 const pad=document.createElement('div')
 pad.className='kars-path area'
 pad.hidden=true
 pad.innerHTML='<select aria-label="Area shape"><option>burst</option><option>cone</option><option>line</option><option>emanation</option></select><input type="number" min="1" max="500" value="15" aria-label="Size in feet">ft <label><input type="checkbox">Include self</label><button>Cancel</button><output></output>'
 root.append(pad)
 const [kind,size,self,close,note]=pad.querySelectorAll('select,input,button,output')
 const limit=document.createElement('input')
 limit.type='number';limit.min='0';limit.placeholder='∞';limit.setAttribute('aria-label','Casting range in feet')
 const rangeBox=document.createElement('label')
 rangeBox.append('Range ',limit,' ft')
 pad.insertBefore(rangeBox,self.parentElement)
 const volume=new T.Group(),local=volume
 v.space.add(volume)
 let caster,message,range,lift=0,last,frame
 const hits=new Set()
 const guide=aiming(root,v,hits,allowed)
 const fill=new T.MeshBasicMaterial({color:0x7ae4ff,transparent:true,opacity:.16,side:T.DoubleSide,depthWrite:false})
 const edge=new T.LineBasicMaterial({color:0xa5e6ff,transparent:true,opacity:.47,depthWrite:false})

 // Only publish geometry. No target list, spell, range or actor details.
 const remote=new Map(),channel=id+'-area'
 let sent=false,timer=null,packet,renew
 function emit(){
  clearTimeout(timer);timer=null
  game.user.broadcastActivity({[channel]:packet},{volatile:!!packet})
  sent=!!packet
  clearTimeout(renew)
  if(sent)renew=setTimeout(()=>{
   if(!caster?.isOwner||!allowed(caster)||root.hidden||caster.document.parent!==canvas.scene)publish(null)
   else emit()
  },6000)
 }
 function publish(sample){
  if(game.user.isGM)return
  packet=sample
  if(!sample){clearTimeout(timer);timer=null;if(sent)emit()}
  else timer??=setTimeout(emit,85)
 }
 function remove(uid){
  const obj=remote.get(uid)
  if(!obj)return
  clearTimeout(obj.timer)
  obj.group.removeFromParent()
  for(const c of obj.group.children){c.geometry.dispose();c.material.dispose()}
  remote.delete(uid);v.invalidate()
 }
 const saved=new Map()
 function discard(key){
  const obj=saved.get(key)
  if(!obj)return
  obj.removeFromParent()
  for(const c of obj.children){c.geometry.dispose();c.material.dispose()}
  saved.delete(key);v.invalidate()
 }
 function records(){
  const rows=[]
  for(const t of canvas.tokens.placeables.filter(allowed)){
   for(const [key,row] of Object.entries(t.document.getFlag(id,'areas')??{})){
    const a=row?.area
    if(row?.scene!==canvas.scene.id||!['burst','cone','line','emanation'].includes(a?.kind)||!Number.isFinite(a.length)||a.length<=0||a.length>600||
     [a.origin,a.aim].some(p=>['x','y','z'].some(k=>!Number.isFinite(p?.[k])||Math.abs(p[k])>100000)))continue
    rows.push({key,t,row})
   }
  }
  return rows
 }
 async function manage(){
  const rows=records()
  if(!rows.length)return ui.notifications.info('No visible committed areas in this scene.')
  const options=rows.map(({row,t},i)=>new Option(t.name+' · '+row.area.kind+' '+row.area.length+' ft · '+(i+1),String(i)).outerHTML).join('')
  const result=await foundry.applications.api.DialogV2.prompt({window:{title:'Committed areas'},content:'<select name="index">'+options+'</select><select name="action"><option>Target current occupants</option><option>Remove</option></select>',
   ok:{label:'Apply',callback:(e,b)=>Object.fromEntries(new FormData(b.form))},rejectClose:false})
  if(!result)return
  const {key,t,row}=rows[result.index]
  if(!allowed(t)||t.document.parent!==canvas.scene||!t.document.getFlag(id,'areas')?.[key])return
  if(result.action==='Remove'){
   if(!t.isOwner)return ui.notifications.warn('Only the owner or GM can remove an area.')
   await t.document.update({['flags.'+id+'.areas.-='+key]:null})
  }else{
   for(const old of [...game.user.targets])old.setTarget(false,{releaseOthers:false})
   for(const token of canvas.tokens.placeables.filter(allowed)){
    if(token===t&&!row.self)continue
    if(affected(row.area,samples(body(token)),walk.clear,row.threshold))token.setTarget(true,{releaseOthers:false})
   }
  }
 }
 function prune(){
  const current=new Set()
  for(const {key,row} of records()){
   current.add(key)
   if(saved.has(key))continue
   const group=new T.Group(),mat=fill.clone(),wire=edge.clone()
   group.userData.committedArea=key
   v.space.add(group);saved.set(key,group)
   draw(row.area,true,group,mat,wire)
   mat.color.set(0x76dcef);mat.opacity=.07;wire.color.set(0x76dcef);wire.opacity=.32
  }
  for(const key of saved.keys())if(!current.has(key))discard(key)
  for(const [uid,obj] of remote)if(!allowed(obj.t)||!game.users.get(uid)?.active||canvas.tokens.get(obj.t.id)!==obj.t)remove(uid)
 }
 game.socket.on('userActivity',(uid,data)=>{
  if(!data||!(channel in data))return
  remove(uid)
  const sample=data[channel],user=game.users.get(uid)
  if(!sample||!user||user.isGM||root.hidden||root.dataset.editing||!canvas.ready||sample.scene!==canvas.scene.id)return
  const t=canvas.tokens.get(sample.token)
  if(!allowed(t)||!t.actor.testUserPermission(user,'OWNER'))return
  const {area,valid}=sample
  if(!['burst','cone','line','emanation'].includes(area?.kind)||!Number.isFinite(area.length)||area.length<=0||area.length>600)return
  if([area.origin,area.aim].some(p=>['x','y','z'].some(k=>!Number.isFinite(p?.[k])||Math.abs(p[k])>100000)))return
  const group=new T.Group()
  group.userData.sharedArea=t.id
  v.space.add(group)
  draw(area,valid===true,group,fill.clone(),edge.clone())
  remote.set(uid,{group,t,timer:setTimeout(()=>remove(uid),15000)})
 })
 function reset(){
  for(const key of saved.keys())discard(key)
  cancel()
  for(const uid of remote.keys())remove(uid)
 }
 function clear(){
  hits.clear();guide.clear();v.aimRoof(null)
  for(const part of volume.children)part.geometry.dispose()
  volume.clear();v.invalidate()
 }
 function cancel(){
  if(!caster)return
  publish(null);caster=message=last=null
  pad.hidden=true;clear();refresh()
 }
 function begin(t=selected(),msg=null){
  if(!allowed(t)||!t.isOwner)return ui.notifications.warn('Select a miniature you own.')
  walk.cancel();publish(null);clear()
  caster=t;message=msg;lift=0;last=null
  const item=msg?.item
  kind.value=item?.system.area?.type??'burst'
  size.value=item?.system.area?.value??15
  kind.disabled=size.disabled=!!msg
  const feet=parseFloat(item?.system.range?.value)
  range=Number.isFinite(feet)?feet:Infinity
  limit.value=Number.isFinite(range)?range:''
  limit.disabled=!!msg
  rangeBox.hidden=kind.value!=='burst'
  self.checked=kind.value==='burst'
  pad.hidden=false
  note.textContent='Aim · Ctrl-wheel elevation · Click to commit · Esc cancels'
 }
 function draw(area,valid,volume=local,mat=fill,wire=edge){
  const radius=area.length
  const direction=vec(area.aim).sub(vec(area.origin)).normalize()
  let geometry
  if(area.kind==='line')geometry=new T.CylinderGeometry(2.5,2.5,radius,32).translate(0,radius/2,0)
  else if(area.kind==='cone'){
   const points=[new T.Vector2(0,0)]
   for(let i=12;i>=0;i--){
    const r=i*Math.PI/48
    points.push(new T.Vector2(radius*Math.sin(r),radius*Math.cos(r)))
   }
   geometry=new T.LatheGeometry(points,48)
  }else geometry=new T.SphereGeometry(radius,64,48)
  volume.position.copy(vec(area.origin))
  volume.quaternion.identity()
  if(['line','cone'].includes(area.kind)&&direction.lengthSq())volume.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction)
  mat.color.set(valid?0xffffff:0xff3131);wire.color.set(valid?0xffffff:0xff3333)
  volume.add(new T.Mesh(geometry,mat),new T.LineSegments(new T.EdgesGeometry(geometry,9),wire))
  v.invalidate()
 }
 function preview(){
  clear()
  if(!caster||!last||!allowed(caster)||!caster.isOwner){publish(null);refresh();return}
  const source=body(caster),at=center(source)
  const ground=v.walkPoint(last,0)
  if(!ground&&kind.value!=='emanation'){publish(null);refresh();return}
  const aim=ground?{...ground,y:ground.y+lift+.04}:at
  const origin=kind.value==='burst'?aim:at
  const length=size.valueAsNumber
  if(!(length>0&&length<=500)){publish(null);refresh();return}
  const area={kind:kind.value,origin,aim,length}
  if(area.kind==='emanation')area.length+=source.radius
  const burst=area.kind==='burst',emanation=area.kind==='emanation'
  const max=burst?range:area.length
  const check=placement(source,origin,max,walk.clear)
  const end=emanation?{...at,x:at.x+area.length}:aim
  const measured=burst?check.distance:vec(end).distanceTo(vec(at))
  if(!burst&&!emanation){
   check.blocked=!walk.clear(at,end)
   check.valid=!check.blocked&&measured<=max
  }
  const reason=[check.blocked?'Blocked':'',measured>max+1e-6?'Out of range':''].filter(Boolean).join(' · ')
  check.valid=!reason
  const measurement=(Math.round(measured*10)/10)+' / '+(Number.isFinite(max)?max:'∞')+' ft'
  const threshold=game.settings.get(id,'coverage')/100
  for(const t of canvas.tokens.placeables){
   if(!allowed(t)||t===caster&&!self.checked||!v.pawns.get(t.id)?.visible)continue
   if(affected(area,samples(body(t)),walk.clear,threshold))hits.add(t.id)
  }
  if(!emanation)v.aimRoof(aim)
  publish({scene:canvas.scene.id,token:caster.id,area,valid:check.valid})
  draw(area,check.valid)
  guide.show({area,start:at,end,reason,measurement,caption:length+' ft '+area.kind})
  note.textContent=(reason?reason+' · Click to override · ':'')+hits.size+' affected · '+measurement+(emanation?' · Centered on caster':' · '+lift+' ft offset')
  note.style.color=check.valid?'white':'#ff9381'
  refresh()
  return {area,check,threshold}
 }
 function move(e){
  if(!caster)return false
  last=e
  if(!frame)frame=requestAnimationFrame(()=>{frame=null;if(caster)preview()})
  return true
 }
 async function commit(e){
  if(e.button===2){cancel();return}
  if(e.button!==0)return
  last=e
  const result=preview()
  if(!result)return
  const targets=[...hits]
  const record={...result,scene:canvas.scene.id,source:caster.id,targets,override:!result.check.valid}
  const source=caster.document,includeSelf=self.checked,msg=message
  cancel()
  for(const old of [...game.user.targets])if(!targets.includes(old.id))old.setTarget(false,{releaseOthers:false})
  for(const tokenId of targets)canvas.tokens.get(tokenId)?.setTarget(true,{releaseOthers:false})
  try{
   await source.update({['flags.'+id+'.areas.'+foundry.utils.randomID()]:{scene:record.scene,area:record.area,threshold:result.threshold,self:includeSelf}})
  }catch{ui.notifications.warn('Area selected but could not be saved.')}
  if(msg){
   try{await msg.setFlag(id,'area',record)}
   catch(err){console.error(err);ui.notifications.warn('Targets selected. Could not attach the area to this Chat message.')}
  }
 }
 pad.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();e.target.blur();cancel()}}
 close.onclick=cancel
 pad.oninput=()=>{
  rangeBox.hidden=kind.value!=='burst'
  if(!message)range=limit.value===''?Infinity:Math.max(0,limit.valueAsNumber||0)
  if(last)preview()
 }
 pad.onchange=pad.oninput
 v.surface.addEventListener('wheel',e=>{
  if(!caster||!e.ctrlKey)return
  e.preventDefault();e.stopImmediatePropagation()
  lift-=Math.sign(e.deltaY);preview()
 },{passive:false,capture:true})
 document.addEventListener('click',e=>{
  if(root.hidden||!e.target.closest?.('[data-action="spell-template"]'))return
  const msg=game.messages.get(e.target.closest('[data-message-id]')?.dataset.messageId)
  if(!['burst','line','cone','emanation'].includes(msg?.item?.system.area?.type))return
  const t=msg.token?.object??selected()
  if(!t?.isOwner||t.actor?.id!==msg.item.actor?.id||t.document.parent!==canvas.scene)return
  e.preventDefault();e.stopImmediatePropagation()
  begin(t,msg)
 },true)
 return {manage,prune,reset,begin,cancel,move,hits,get active(){return !!caster},click(e){if(!caster)return false;commit(e);return true}}
}
