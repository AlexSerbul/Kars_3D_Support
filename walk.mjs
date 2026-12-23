import * as T from './three.module.js'
import {geometry,actions,length,pointGap} from './navigation.mjs'
import {pathLength} from './spatial.mjs'
import {publish,id} from './scene.mjs'

export function walking({root,v,selected,allowed,body,basis,levelAt}){
 const marks=new T.Group()
 v.space.add(marks)
 const lineMat=new T.LineBasicMaterial({color:0x66f6e1,depthTest:false,transparent:true})
 const ringMat=new T.MeshBasicMaterial({color:0x66f6e1,depthTest:false,transparent:true})
 const ring=new T.RingGeometry(.69,.88,40).rotateX(-Math.PI/2)
 const pad=document.createElement('div')
 pad.className='kars-path'
 pad.hidden=true
 pad.innerHTML='<button data-mode="stride">Stride</button><button data-mode="step">Step</button><button data-mode="cancel" title="Clear route (Esc)">Cancel</button><output></output>'
 root.append(pad)
 const note=pad.querySelector('output')
 let map,geo,mode,actor,busy=false,legs=[],labels=[],frame,event
 const active=()=>busy||!!mode
 function clear(){
  for(const m of marks.children)if(m.geometry!==ring)m.geometry.dispose()
  marks.clear()
  for(const el of labels)el.remove()
  labels=[]
  v.invalidate()
 }
 function cancel(){
  mode=actor=event=null;legs=[]
  if(!busy)clear()
  note.textContent=''
  update()
 }
 function update(){
  const t=selected()
  if(actor&&actor!==t&&!busy){cancel();return}
  pad.hidden=!t?.isOwner||!t.actor.isOfType('character','npc')||!v.point(t.id)
  for(const b of pad.querySelectorAll('button')){
   b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
   b.disabled=busy||b.dataset.mode==='cancel'&&!mode||!!mode&&b.dataset.mode!==mode&&b.dataset.mode!=='cancel'&&!legs.length
  }
 }
 function choose(choice){
  if(busy)return
  if(choice==='cancel'){cancel();return}
  const t=selected()
  if(!t?.isOwner)return
  mode=choice;actor=t
  note.textContent='Left-click to move · Ctrl-click for waypoint · Right-click to undo'
  update()
 }
 pad.onclick=e=>{if(e.target.dataset.mode)choose(e.target.dataset.mode)}
 function marker(p,label,moving=false){
  const m=new T.Mesh(ring,ringMat)
  m.position.set(p.x,p.y+.1,-p.z);m.renderOrder=5;marks.add(m)
  const el=document.createElement('span')
  el.className='kars-stop';el.textContent=label
  if(moving)el.dataset.destination=actor.id
  el.point=p;labels.push(el);root.append(el)
 }
 function project(){
  for(const el of labels){
   const p=el.point,[x,y]=v.project(p.x,p.y,p.z)
   el.style.left=x+'px';el.style.top=y+'px'
  }
 }
 v.onOverlay(project)
 function preview(e,kind){
  const t=selected()
  if(!t?.isOwner||busy)return
  const unit=body(t)
  const from=legs.at(-1)?.path.at(-1)??unit
  const dest=v.walkPoint(e,0)
  const others=canvas.tokens.placeables.filter(o=>allowed(o)&&o!==t).map(body)
  const speed=t.actor.system.movement?.speeds?.land?.value??0
  const path=dest&&geo.plan(from,dest,unit.radius,unit.height,others)
  const leg={mode:kind,path}
  const plan=path&&actions([...legs,leg],speed)
  clear()
  if(!plan?.length){note.textContent='No valid '+kind+' route';return}
  let feet=0
  for(const move of plan){
   const geo=new T.BufferGeometry().setFromPoints(move.path.map(p=>new T.Vector3(p.x,p.y+.2,-p.z)))
   const line=new T.Line(geo,lineMat)
   line.renderOrder=4
   marks.add(line)
   feet+=pathLength(move.path)
   marker(move.path.at(-1),(move.mode==='step'?'Step':'Stride')+' ◆ '+feet.toFixed(1)+' ft')
  }
  for(const [i,l] of legs.entries())marker(l.path.at(-1),'Pin '+(i+1))
  note.textContent=feet.toFixed(1)+' ft · '+plan.length+' action'+(plan.length===1?'':'s')
  project()
  return {leg,plan,t}
 }
 function move(e){
  if(!mode||busy)return
  event=e
  if(!frame)frame=requestAnimationFrame(()=>{frame=null;if(mode&&event&&!busy)preview(event,mode)})
 }
 async function travel({plan,t}){
  if(game.paused&&!game.user.isGM)return ui.notifications.warn('Game paused')
  actor=t;busy=true;update()
  const transform=basis()
  const point=t.document.getCenterPoint({x:0,y:0,elevation:0,width:t.document.width,height:t.document.height,shape:t.document.shape})
  marker(plan.at(-1).path.at(-1),'Destination',true)
  try{
   for(const [i,action] of plan.entries()){
    if(!t.isOwner||!canvas.ready||canvas.scene!==t.document.parent||game.paused&&!game.user.isGM)break
    const path=action.path.slice(1).map(p=>{
     const q=transform.toBoard(p)
     return {x:Math.round(q.x-point.x),y:Math.round(q.y-point.y),elevation:p.y,level:levelAt(p.y),snapped:false,checkpoint:true}
    })
    note.textContent='Moving · '+(i+1)+' / '+plan.length
    project()
    if(!await t.document.move(path,{showRuler:false,autoRotate:false}))break
    if(length(body(t),action.path.at(-1))>.15)break
   }
  }catch(err){console.error('Kars route',err);ui.notifications.warn('Movement stopped. Check the native token position.')}
  finally{busy=false;cancel()}
 }
 async function door(d){
  if(!game.user.isGM)return ui.notifications.info('Ask the GM to operate this door.')
  const next=structuredClone(map),leaf=next.doors.find(x=>x.id===d.id)
  const tip=leaf.open?leaf.closed:leaf.swung
  for(const t of canvas.tokens.placeables.filter(allowed)){
   const p=body(t)
   if(p.y<leaf.hinge.y+leaf.height&&p.y+p.height>leaf.hinge.y&&pointGap(p,leaf.hinge,tip)<p.radius-.001)
    return ui.notifications.warn('Door blocked by a miniature')
  }
  leaf.open=!leaf.open
  try{await publish(canvas.scene,next,map.revision)}catch(e){ui.notifications.warn(e.message)}
 }
 function click(e,t){
  if(busy)return true
  if(mode&&e.button===2){
   if(legs.length){mode=legs.pop().mode;preview(e,mode);update()}else cancel()
   return true
  }
  if(!mode&&e.button===0&&!t){
   const d=v.pickDoor(e)
   if(d){door(d);return true}
  }
  const explore=!mode&&e.button===2&&!t&&!game.combat?.started&&selected()?.isOwner
  if(!explore&&!(mode&&e.button===0))return false
  const result=preview(e,mode??'stride')
  if(result){
   if(e.ctrlKey){legs.push(result.leg);update()}
   else travel(result)
  }
  return true
 }
 return {update,click,move,active,cancel,choose,load(data){cancel();map=data;geo=geometry(data)}}
}
