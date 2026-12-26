import {areaTools} from './area-tools.mjs'
import {supportsArea,currentToken,needsHeight,placed,validArea} from './area-spec.mjs'
import {rules} from './rules.mjs'
import {clipArea} from './area-light.mjs'
import {emanation as sphere,linked,resolveArea} from './emanation.mjs'
import * as T from './three.module.js'
import {aiming} from './aim.mjs'
import {id} from './scene.mjs'
import {center,samples,placement,affected} from './spatial.mjs'

const vec=p=>new T.Vector3(p.x,p.y,-p.z)
export function templates({unrestricted,root,v,basis,play,body,allowed,targetable=allowed,selected,walk,refresh}){
 const pad=document.createElement('div')
 pad.className='kars-path area'
 pad.hidden=true
 pad.innerHTML='<select aria-label="Area shape"><option>burst</option><option>cone</option><option>line</option><option>emanation</option></select><input type="number" min="1" max="500" value="15" aria-label="Size in feet">ft <label><input type="checkbox">Include self</label><button>Cancel</button><output></output>'
 root.append(pad)
 const [kind,size,self,close,note]=pad.querySelectorAll('select,input,button,output')
 for(const k of ['cube','cylinder','ring','square'])kind.add(new Option(k,k))
 const field=(label,min)=>{
  const wrap=document.createElement('label'),el=document.createElement('input')
  wrap.append(label+' ',el,' ft');wrap.hidden=true
  el.type='number';el.min=min;el.max=500;el.step='any';el.setAttribute('aria-label',label+' in feet')
  pad.insertBefore(wrap,close)
  return el
 }
 const height=field('Height',.01),inner=field('Inner radius',0),width=field('Width',.01)
 const configure=()=>{
  height.parentElement.hidden=!needsHeight(kind.value)
  width.parentElement.hidden=kind.value!=='line'
  inner.parentElement.hidden=kind.value!=='ring'
  rangeBox.hidden=!placed(kind.value)
 }
 const linkBox=document.createElement('label')
 const link=document.createElement('input')
 link.type='checkbox';linkBox.append(link,'Link to token')
 linkBox.title='Follow this token and measure reach from its current space.'
 pad.insertBefore(linkBox,close)
 const limit=document.createElement('input')
 limit.type='number';limit.min='0';limit.placeholder='∞';limit.setAttribute('aria-label','Casting range in feet')
 const rangeBox=document.createElement('label')
 rangeBox.append('Range ',limit,' ft')
 pad.insertBefore(rangeBox,self.parentElement)
 const volume=new T.Group(),local=volume
 v.space.add(volume)
 let spec,validateSource,sourceScene
 let caster,message,range,lift=0,last,frame
 const hits=new Set()
 const activeSlot={value:-1}
 const guide=aiming(root,v,activeSlot)
 const fill=new T.MeshBasicMaterial({color:0x7ae4ff,transparent:true,opacity:.075,side:T.DoubleSide,depthWrite:false})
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
  for(const t of canvas.tokens.placeables){
   const areas=t.document.flags?.[id]?.areas
   if(!areas||!allowed(t))continue
   for(const [key,row] of Object.entries(areas)){
    const a=row?.area
    if(row?.scene!==canvas.scene.id||!validArea(a))continue
    rows.push({key,t,row,area:resolveArea(row,body(t))})
   }
  }
  return rows
 }
 async function choose(choice,action){
  const current=records().find(r=>r.key===choice?.key&&r.t.document===choice.t.document)
  if(!play()||!current||JSON.stringify(current.row)!==JSON.stringify(choice.row))return
  const {key,t,row,area}=current
  if(action==='Remove'){
   if(!t.isOwner||!t.document.canUserModify(game.user,'update'))return ui.notifications.warn('Only the owner or GM can remove an area.')
   await t.document.update({['flags.'+id+'.areas.'+key]:new foundry.data.operators.ForcedDeletion()})
  }else{
   for(const old of [...game.user.targets])old.setTarget(false,{releaseOthers:false})
   for(const token of canvas.tokens.placeables.filter(targetable)){
    if(token===t&&!row.self)continue
    if(v.pawns.get(token.id)?.visible&&affected(area,samples(body(token)),walk.clear,row.threshold))token.setTarget(true,{releaseOthers:false})
   }
  }
 }
 const manager=basis&&areaTools({unrestricted,root,v,basis,play,records,choose,groups:saved,cancel:()=>{walk.cancel();cancel()}})
 function prune(){
  if(caster&&!allowed(caster))cancel()
  manager?.changed()
  for(const tokenId of hits)if(!targetable(canvas.tokens.get(tokenId)))hits.delete(tokenId)
  const current=new Set()
  for(const {key,t,row,area} of records()){
   const handle=t.id+':'+key
   current.add(handle)
   const follow=linked(row)
   let group=saved.get(handle)
   if(group&&group.userData.signature===JSON.stringify(row))continue
   if(group)discard(handle)
   group=new T.Group()
   const mat=fill.clone(),wire=edge.clone()
   group.userData.committedArea=key
   group.userData.signature=JSON.stringify(row)
   group.userData.source=t.id
   if(follow)group.userData.reach=row.reach
   v.space.add(group);saved.set(handle,group)
   draw(follow?{...area,length:1}:area,true,group,mat,wire)
   mat.color.set(0xffffff);mat.opacity=.05;wire.color.set(0xffffff);wire.opacity=.4
  }
  for(const [key,group] of saved)if(!current.has(key)){
   const {source,committedArea}=group.userData
   if(v.inFlight(source)&&canvas.scene.tokens.get(source)?.getFlag(id,'areas')?.[committedArea])continue
   discard(key)
  }
  for(const [uid,obj] of remote)if(!allowed(obj.t)||!game.users.get(uid)?.active||canvas.tokens.get(obj.t.id)!==obj.t)remove(uid)
 }
 // Update just the transform after flight interpolation and before drawing.
 // No per-frame document writes or sphere rebuilds.
 v.beforeDraw(()=>{
  for(const group of saved.values()){
   const {source,reach}=group.userData
   if(!reach)continue
   const pawn=v.pawns.get(source)
   group.visible=!!pawn?.visible
   if(!group.visible)continue
   group.position.copy(pawn.position)
   group.position.y+=pawn.userData.height/2
   group.scale.setScalar(reach+pawn.userData.diameter/2)
  }
 })
 game.socket.on('userActivity',(uid,data)=>{
  if(!data||!(channel in data))return
  const sample=data[channel],user=game.users.get(uid)
  if(!sample||!user||user.isGM||root.hidden||root.dataset.editing||!canvas.ready||sample.scene!==canvas.scene.id)return remove(uid)
  const t=canvas.tokens.get(sample.token)
  if(!allowed(t)||!t.actor.testUserPermission(user,'OWNER'))return remove(uid)
  const {area,valid}=sample
  if(!validArea(area))return remove(uid)
  let item=remote.get(uid)
  if(item?.t!==t){
   remove(uid)
   const group=new T.Group()
   group.userData.sharedArea=t.id
   v.space.add(group)
   item={group,t,mat:fill.clone(),wire:edge.clone()}
   remote.set(uid,item)
  }
  clearTimeout(item.timer)
  item.timer=setTimeout(()=>remove(uid),15000)
  const key=JSON.stringify([area,valid])
  if(item.key===key)return
  if(item.key)v.motion(false)
  item.key=key
  draw(area,valid===true,item.group,item.mat,item.wire)
 })
 function reset(){
  manager?.reset()
  for(const key of saved.keys())discard(key)
  cancel()
  for(const uid of remote.keys())remove(uid)
 }
 function clear(keep=false){
  hits.clear();guide.clear();v.aimRoof(null)
  if(keep){volume.visible=false;v.invalidate();return}
  for(const part of volume.children)part.geometry.dispose()
  volume.clear();v.invalidate()
 }
 function cancel(){
  if(!caster)return
  publish(null);caster=message=last=spec=validateSource=sourceScene=null
  pad.hidden=true;clear();refresh()
 }
 function beginArea(t,input,validate){
  if(!supportsArea(input)||!currentToken(t,allowed,validate))return false
  const {kind,size,width,height,range,innerRadius}=input
  return begin(t,null,{kind,size,width,height,range,innerRadius},validate)
 }
 function begin(t=selected(),msg=null,request=null,validate=null){
  if(!allowed(t)||!t.isOwner)return ui.notifications.warn('Select a miniature you own.')
  manager?.close();walk.cancel();publish(null);clear()
  spec=request;validateSource=validate;sourceScene=canvas.scene
  caster=t;message=msg;lift=0;last=null
  const item=spec??(msg&&rules?.template(msg))
  kind.value=item?.kind??'burst'
  size.value=item?.size??15
  kind.disabled=size.disabled=!!(msg||spec)
  const feet=item?.range
  range=Number.isFinite(feet)?feet:Infinity
  limit.value=Number.isFinite(range)?range:''
  limit.disabled=!!(msg||spec)
  height.value=spec?.height??'';height.disabled=spec?.height!=null
  width.value=spec?.width??5;inner.value=spec?.innerRadius??0
  width.disabled=inner.disabled=!!spec
  configure()
  self.checked=placed(kind.value);kind.dataset.last=kind.value
  link.checked=false;linkBox.hidden=kind.value!=='emanation'
  pad.hidden=false
  note.textContent='Aim · Ctrl-wheel elevation · Click to commit · Esc cancels'
  return true
 }
 function draw(area,valid,volume=local,mat=fill,wire=edge){
  const slot=volume===local?activeSlot:volume.userData.field?.slot??{value:-1}
  volume.userData.field={slot,radius:area.length,width:area.width,height:area.height,inner:area.innerRadius,kind:area.kind,valid,priority:volume===local?2:volume.userData.sharedArea?1:0}
  clipArea(mat,slot);clipArea(wire,slot)
  const radius=area.length
  const direction=vec(area.aim).sub(vec(area.origin)).normalize()
  volume.position.copy(vec(area.origin))
  volume.quaternion.identity()
  if(['line','cone'].includes(area.kind)&&direction.lengthSq())volume.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction)
  mat.color.set(valid?0xffffff:0xff3131);wire.color.set(valid?0xffffff:0xff3333)
  volume.visible=true
  const shapeKey=[area.kind,radius,area.width,area.height,area.innerRadius].join(':')
  if(volume.children.length&&volume.userData.shapeKey===shapeKey){v.invalidate();return}
  volume.userData.shapeKey=shapeKey
  for(const part of volume.children)part.geometry.dispose()
  volume.clear()
  let geometry
  if(area.kind==='line')geometry=new T.CylinderGeometry((area.width??5)/2,(area.width??5)/2,radius,32).translate(0,radius/2,0)
  else if(area.kind==='cone'){
   const points=[new T.Vector2(0,0)]
   for(let i=12;i>=0;i--){
    const r=i*Math.PI/48
    points.push(new T.Vector2(radius*Math.sin(r),radius*Math.cos(r)))
   }
   geometry=new T.LatheGeometry(points,48)
  }else if(area.kind==='cube'||area.kind==='square'){
   const h=area.kind==='cube'?radius:area.height
   geometry=h?new T.BoxGeometry(radius,h,radius).translate(0,h/2,0):new T.PlaneGeometry(radius,radius).rotateX(-Math.PI/2)
  }else if(area.kind==='ring'||area.kind==='cylinder'){
   const path=new T.Shape()
   path.absarc(0,0,radius,0,2*Math.PI,false)
   if(area.innerRadius){const hole=new T.Path();hole.absarc(0,0,area.innerRadius,0,2*Math.PI,true);path.holes.push(hole)}
   geometry=(area.height?new T.ExtrudeGeometry(path,{depth:area.height,bevelEnabled:false,curveSegments:36}):new T.ShapeGeometry(path,36)).rotateX(-Math.PI/2)
  }else geometry=new T.SphereGeometry(radius,64,48)
  let outline
  if(['burst','emanation'].includes(area.kind)&&volume===local){
   volume.add(new T.Mesh(geometry,mat));v.invalidate();return
  }
  if(['burst','emanation'].includes(area.kind)){
   // SphereGeometry has no sharp edges for EdgesGeometry to extract.
   const arcs=[]
   for(let i=0;i<96;i++)for(const axis of [0,1,2])for(const j of [i,i+1]){
    const a=j*Math.PI/48,x=radius*Math.cos(a),z=radius*Math.sin(a)
    arcs.push(axis===0?new T.Vector3(x,0,z):axis===1?new T.Vector3(0,x,z):new T.Vector3(x,z,0))
   }
   outline=new T.BufferGeometry().setFromPoints(arcs)
  }else outline=new T.EdgesGeometry(geometry,9)
  volume.add(new T.Mesh(geometry,mat),new T.LineSegments(outline,wire))
  v.invalidate()
 }
 function preview(){
  clear(true)
  if(!caster||!last||!allowed(caster)||!caster.isOwner){publish(null);refresh();return}
  const source=body(caster),at=center(source)
  const ground=v.walkPoint(last,0)
  if(!ground&&kind.value!=='emanation'){publish(null);refresh();return}
  const aim=ground?{...ground,y:ground.y+lift+.04}:at
  const origin=placed(kind.value)?aim:at
  const length=size.valueAsNumber
  if(!(length>0&&length<=500)){publish(null);refresh();return}
  const area=kind.value==='emanation'?sphere(source,length):{kind:kind.value,origin,aim,length}
  if(area.kind==='line')area.width=width.valueAsNumber
  if(area.kind==='ring')area.innerRadius=inner.valueAsNumber
  if(needsHeight(area.kind)&&height.valueAsNumber>0&&height.valueAsNumber<=500)area.height=height.valueAsNumber
  const incomplete=needsHeight(area.kind)&&!area.height
  if(!validArea(incomplete?{...area,height:1}:area)){publish(null);note.textContent='Check area dimensions';refresh();return}
  const burst=placed(area.kind),emanation=area.kind==='emanation'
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
  if(!incomplete)for(const t of canvas.tokens.placeables){
   if(!targetable(t)||t===caster&&!self.checked||!v.pawns.get(t.id)?.visible)continue
   if(affected(area,samples(body(t)),walk.clear,threshold))hits.add(t.id)
  }
  if(!emanation)v.aimRoof(aim)
  publish(incomplete?null:{scene:canvas.scene.id,token:caster.id,area,valid:check.valid})
  draw(area,check.valid)
  guide.show({area,start:at,end,reason,measurement,caption:length+' ft '+area.kind})
  note.textContent=(reason?reason+' · Click to override · ':'')+hits.size+' affected · '+measurement+(emanation?' · Centered on caster':' · '+lift+' ft offset')
  note.style.color=check.valid?'white':'#ff9381'
  refresh()
  if(incomplete){note.textContent='Enter height in feet to place';return}
  const binding=emanation&&link.checked?{linked:true,reach:length}:{}
  return {area,check,threshold,...binding}
 }
 function move(e){
  if(!caster&&manager?.move(e))return true
  if(!caster)return false
  last=e
  v.motion()
  if(!frame)frame=requestAnimationFrame(()=>{frame=null;if(caster)preview()})
  return true
 }
 async function commit(e){
  if(e.button===2){cancel();return}
  if(e.button!==0)return
  if(canvas.scene!==sourceScene||!currentToken(caster,allowed,validateSource)){
   cancel();ui.notifications.warn('Area source is no longer available.');return
  }
  last=e
  const result=preview()
  if(!result)return
  const targets=[...hits]
  const record={...result,scene:canvas.scene.id,source:caster.id,targets,override:!result.check.valid}
  const source=caster.document,includeSelf=self.checked,msg=message
  const binding=linked(result)?{linked:true,reach:result.reach}:{}
  cancel()
  for(const old of [...game.user.targets])if(!targets.includes(old.id))old.setTarget(false,{releaseOthers:false})
  for(const tokenId of targets)canvas.tokens.get(tokenId)?.setTarget(true,{releaseOthers:false})
  try{
   await source.update({['flags.'+id+'.areas.'+foundry.utils.randomID()]:{scene:record.scene,area:record.area,threshold:result.threshold,self:includeSelf,...binding}})
  }catch{ui.notifications.warn('Area selected but could not be saved.')}
  if(msg){
   try{await msg.setFlag(id,'area',record)}
   catch(err){console.error(err);ui.notifications.warn('Targets selected. Could not attach the area to this Chat message.')}
  }
 }
 pad.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();e.target.blur();cancel()}}
 close.onclick=cancel
 pad.oninput=()=>{
  configure()
  if(kind.dataset.last!==kind.value){
   self.checked=placed(kind.value)
   kind.dataset.last=kind.value
  }
  linkBox.hidden=kind.value!=='emanation'
  if(!message&&!spec)range=limit.value===''?Infinity:Math.max(0,limit.valueAsNumber||0)
  if(last)preview()
 }
 pad.onchange=pad.oninput
 v.surface.addEventListener('wheel',e=>{
  if(!caster||!e.ctrlKey)return
  e.preventDefault();e.stopImmediatePropagation()
  lift-=Math.sign(e.deltaY);preview()
 },{passive:false,capture:true})
 document.addEventListener('click',e=>{
  if(!rules||root.hidden||!e.target.closest?.(rules.templateSelector))return
  const msg=game.messages.get(e.target.closest('[data-message-id]')?.dataset.messageId)
  const template=rules.template(msg)
  if(!template)return
  const t=msg.token?.object??selected()
  if(!t?.isOwner||t.actor?.id!==template.actorId||t.document.parent!==canvas.scene)return
  e.preventDefault();e.stopImmediatePropagation()
  begin(t,msg)
 },true)
 return {manage:()=>manager?.manage(),prune,reset,supportsArea,beginArea,begin,cancel(){manager?.close();cancel()},move,hits,get active(){return !!caster||!!manager?.active},click(e){if(!caster)return manager?.click(e)??false;commit(e);return true}}
}
