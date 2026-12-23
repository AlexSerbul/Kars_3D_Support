import * as T from './three.module.js'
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
 const volume=new T.Group()
 v.space.add(volume)
 let caster,message,range,lift=0,last,frame
 const hits=new Set()
 const mat=new T.MeshBasicMaterial({color:0x7ae4ff,transparent:true,opacity:.13,side:T.DoubleSide,depthWrite:false})
 const wire=new T.LineBasicMaterial({color:0xa5e6ff,transparent:true,opacity:.47,depthWrite:false})
 function clear(){
  hits.clear()
  for(const part of volume.children)part.geometry.dispose()
  volume.clear();v.invalidate()
 }
 function cancel(){
  if(!caster)return
  caster=message=last=null
  pad.hidden=true;clear();refresh()
 }
 function begin(t=selected(),msg=null){
  if(!allowed(t)||!t.isOwner)return ui.notifications.warn('Select a miniature you own.')
  walk.cancel();clear()
  caster=t;message=msg;lift=0;last=null
  const item=msg?.item
  kind.value=item?.system.area?.type??'burst'
  size.value=item?.system.area?.value??15
  kind.disabled=size.disabled=!!msg
  range=parseFloat(item?.system.range?.value)||Infinity
  self.checked=kind.value==='burst'
  pad.hidden=false
  note.textContent='Aim · Ctrl-wheel elevation · Click to commit · Esc cancels'
 }
 function draw(area,valid){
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
  }else geometry=new T.SphereGeometry(radius,32,24)
  volume.position.copy(vec(area.origin))
  volume.quaternion.identity()
  if(['line','cone'].includes(area.kind)&&direction.lengthSq())volume.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction)
  mat.color.set(valid?0xffffff:0xff3131);wire.color.set(valid?0xffffff:0xff3333)
  volume.add(new T.Mesh(geometry,mat),new T.LineSegments(new T.EdgesGeometry(geometry,12),wire))
  v.invalidate()
 }
 function preview(){
  clear()
  if(!caster||!last||!allowed(caster)||!caster.isOwner){refresh();return}
  const source=body(caster),at=center(source)
  const ground=v.walkPoint(last,0)
  if(!ground&&kind.value!=='emanation'){refresh();return}
  const aim=ground?{...ground,y:ground.y+lift+.04}:at
  const origin=kind.value==='burst'?aim:at
  const length=size.valueAsNumber
  if(!(length>0&&length<=500)){refresh();return}
  const area={kind:kind.value,origin,aim,length}
  if(area.kind==='emanation')area.length+=source.radius
  const check=placement(source,origin,range,walk.clear)
  const threshold=game.settings.get(id,'coverage')/100
  for(const t of canvas.tokens.placeables){
   if(!allowed(t)||t===caster&&!self.checked||!v.pawns.get(t.id)?.visible)continue
   if(affected(area,samples(body(t)),walk.clear,threshold))hits.add(t.id)
  }
  draw(area,check.valid)
  note.textContent=(check.valid?'':check.blocked?'Blocked · Shift-click to override · ':'Out of range · Shift-click to override · ')+hits.size+' affected · '+check.distance.toFixed(1)+' ft range · '+lift+' ft offset'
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
  if(!result||!result.check.valid&&!e.shiftKey)return
  const targets=[...hits]
  const record={...result,scene:canvas.scene.id,source:caster.id,targets,override:!result.check.valid}
  const msg=message
  cancel()
  for(const old of [...game.user.targets])if(!targets.includes(old.id))old.setTarget(false,{releaseOthers:false})
  for(const tokenId of targets)canvas.tokens.get(tokenId)?.setTarget(true,{releaseOthers:false})
  if(msg){
   try{await msg.setFlag(id,'area',record)}
   catch(err){console.error(err);ui.notifications.warn('Targets selected. Could not attach the area to this Chat message.')}
  }
 }
 pad.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();e.target.blur();cancel()}}
 close.onclick=cancel
 pad.onchange=preview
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
 return {begin,cancel,move,hits,get active(){return !!caster},click(e){if(!caster)return false;commit(e);return true}}
}
