import {modelFor} from './forms.mjs'
import {manualTurn} from './facing.mjs'
import {miniaturePreview} from './preview.mjs'
import {rules} from './rules.mjs'
import {id,smallFigure,movementBody} from './scene.mjs'
import {lit} from './vision.mjs'
import {pathLength,distance,pointDistance,wholeFeet} from './spatial.mjs'
const fmt=n=>Number(n.toFixed(1))+' ft'
export function measure(a,b){
 const horizontal=Math.hypot(a.x-b.x,a.z-b.z),vertical=Math.abs(a.y-b.y)
 const direct=Math.hypot(horizontal,vertical)
 const range=a.radius&&b.radius?distance(a,b):a.radius?pointDistance(a,b):b.radius?pointDistance(b,a):direct
 if(a.radius&&b.radius)return {horizontal:wholeFeet(horizontal),vertical:wholeFeet(vertical),direct:wholeFeet(direct),range}
 return {horizontal,vertical,direct,range}
}
export function tools({v,root,body,pick,basis,levelAt,getMap,walk,area,allowed,canDrag}){
 const label=document.createElement('div'),line=document.createElement('div')
 label.className='kars-measure';line.className='kars-cord'
 root.append(label,line)
 const pings=new Map(),ghost=miniaturePreview(v)
 let placement
 const valid=t=>usable()&&game.user.isGM&&t?.document.parent===canvas.scene&&canvas.tokens.get(t.id)===t&&
  !canvas.regions?._placementContext&&!canvas.tokens?._placementContext&&canDrag(t)&&v.point(t.id)&&t.document.canUserModify(game.user,'update')
 function position(t,p){
  const doc=t.document,b=basis(),q=b.toBoard(p)
  const c=doc.getCenterPoint({x:0,y:0,elevation:0,width:doc.width,height:doc.height,shape:doc.shape})
  const x=Math.round(q.x-c.x),y=Math.round(q.y-c.y)
  const dest=b.fromBoard(x+c.x,y+c.y,p.y),origin=body(t)
  const dx=dest.x-origin.x,dz=origin.z-dest.z
  const yaw=Math.abs(dx)+Math.abs(dz)>1e-6?Math.atan2(dx,dz):v.pawns.get(t.id)?.userData.facingYaw??-doc.rotation*Math.PI/180
  ghost.show({id:t.id,height:origin.height,diameter:2*origin.radius,small:smallFigure(t,game.system.id),
   model:modelFor(doc),rotation:doc.rotation,pose:rules?.condition(t,'prone')?'prone':'idle'},dest,yaw)
  placement={x,y,elevation:p.y,level:levelAt(p.y,doc),yaw}
  return dest
 }
 let mode=false,from,to,drag,last,lift=0,timer,start,held=false
 const channel=id+'-ping'
 const usable=()=>!root.hidden&&!root.dataset.editing&&canvas.ready
 function cancel(){
  ghost.clear();placement=null
  clearTimeout(timer);mode=held=false;from=to=start=drag=null;lift=0
  label.hidden=line.hidden=true
 }
 cancel()
 function point(e){
  const t=pick(e)
  const p=t&&allowed(t)?body(t):v.walkPoint(e,0)
  return p&&{...p,y:p.y+lift,subject:t?.id}
 }
 function show(){
  if(from?.subject&&!allowed(canvas.tokens.get(from.subject))||to?.subject&&!allowed(canvas.tokens.get(to.subject)))return cancel()
  if(!to)return
  const [x,y]=v.project(to.x,to.y,to.z)
  label.style.left=Math.max(12,Math.min(x+15,innerWidth-label.offsetWidth-12))+'px'
  label.style.top=Math.max(12,Math.min(y+20,innerHeight-label.offsetHeight-12))+'px'
  if(!from)return
  const [u,w]=v.project(from.x,from.y,from.z)
  Object.assign(line.style,{left:u+'px',top:w+'px',width:Math.hypot(x-u,y-w)+'px',transform:'rotate('+Math.atan2(y-w,x-u)+'rad)'})
 }
 function preview(e,finish=false){
  last=e
  if(!mode&&!drag)return
  if(drag&&!valid(drag))return cancel()
  to=drag?v.walkPoint(e,0)??v.plane(e,body(drag).y):point(e)
  if(!to){placement=null;ghost.clear();label.hidden=line.hidden=true;return}
  if(drag)to=position(drag,{...to,y:to.y+lift})
  label.hidden=false
  if(drag||!from)label.textContent=(drag?'GM placement':'Choose start')+' · elevation '+fmt(to.y)+' · Ctrl-wheel'
  else{
   line.hidden=false
   const m=measure(from,to)
   label.textContent='Planar '+fmt(m.horizontal)+' · Vertical '+fmt(m.vertical)+' · 3D '+fmt(m.direct)+'\nRange '+fmt(m.range)
   if(finish){
    const token=from.subject&&canvas.tokens.get(from.subject)
    const radius=token?movementBody(from,token,game.system.id).radius:from.radius
    const route=walk.geometry().plan(from,to,radius,from.height)
    label.textContent+=' · Walk '+(route?fmt(pathLength(route)):'unreachable')
   }else label.textContent+=' · Click for walk cost'
  }
  show()
 }
 function drawPing(obj){
  const {el,p}=obj
  if(!usable()||!lit(getMap(),p)||p.token&&!allowed(canvas.tokens.get(p.token))){el.hidden=true;return}
  const [x,y]=v.project(p.x,p.y,p.z),w=innerWidth/2,h=innerHeight/2
  const c=v.camera,d=c.getWorldDirection(c.position.clone())
  const behind=d.x*(p.x-c.position.x)+d.y*(p.y-c.position.y)+d.z*(-p.z-c.position.z)<0
  const dx=(x-w)*(behind?-1:1),dy=(y-h)*(behind?-1:1)
  const mul=Math.min((w-48)/(Math.abs(dx)||.01),(h-48)/(Math.abs(dy)||.01))
  const upper=v.upstairs(p.y)&&!v.diagnostics().upperVisible
  const edge=behind||mul<1
  el.hidden=false;el.textContent=edge?'➤':upper?'⇧':'◎'
  Object.assign(el.style,{left:(edge?w+dx*mul:x)+'px',top:(edge?h+dy*mul:y)+'px',transform:'translate(-50%,-50%) rotate('+(edge?Math.atan2(dy,dx):0)+'rad)'})
 }
 function receive(uid,p){
  const user=game.users.get(uid)
  if(!user||!usable()||p?.scene!==canvas.scene.id||!['x','y','z'].every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<100000)||!lit(getMap(),p)||p.token&&!allowed(canvas.tokens.get(p.token)))return
  if(user.isGM&&p.camera&&[p.camera.position,p.camera.focus].every(a=>Array.isArray(a)&&a.length===3&&a.every(n=>Number.isFinite(n)&&Math.abs(n)<100000))){
   v.follow(null);v.camera.position.fromArray(p.camera.position);v.orbit.target.fromArray(p.camera.focus);v.orbit.update();v.invalidate()
  }
  pings.get(uid)?.el.remove()
  const el=document.createElement('div')
  el.className='kars-ping';el.style.color=user.color.css??String(user.color);root.append(el)
  const obj={el,p}
  pings.set(uid,obj);drawPing(obj)
  setTimeout(()=>{el.remove();if(pings.get(uid)===obj)pings.delete(uid)},3000)
 }
 function ping(e){
  const p=point(e)
  if(!p||!lit(getMap(),p))return
  const data={x:p.x,y:p.y,z:p.z,token:pick(e)?.id,scene:canvas.scene.id}
  if(game.user.isGM&&e.shiftKey)data.camera={position:v.camera.position.toArray(),focus:v.orbit.target.toArray()}
  game.user.broadcastActivity({[channel]:data});receive(game.user.id,data)
 }
 game.socket.on('userActivity',(uid,data)=>{if(data?.[channel])receive(uid,data[channel])})
 v.onOverlay(()=>{if(drag&&!valid(drag))cancel();show();for(const obj of pings.values())drawPing(obj)})
 v.surface.addEventListener('pointerdown',e=>{
  if(!mode&&from)cancel()
  if(!usable()||mode||area.active||walk.active()||e.button!==0)return
  start=e;held=false
  timer=setTimeout(()=>{if(start&&usable()){held=true;ping(e)}},580)
 },true)
 v.surface.addEventListener('pointermove',e=>{
  if(start&&Math.hypot(start.clientX-e.clientX,start.clientY-e.clientY)>5){
   clearTimeout(timer)
   if(game.user.isGM&&!held&&e.buttons===1){
    const t=pick(start)
    if(t&&valid(t))drag=t
   }
   start=null
  }
  if(drag&&!(e.buttons&1))return cancel()
  if(mode||drag){preview(e);e.stopImmediatePropagation()}
 },true)
 v.surface.addEventListener('pointerup',async e=>{
  clearTimeout(timer);start=null
  if(!held&&!drag&&!mode)return
  e.stopImmediatePropagation()
  if(held||e.button===2){cancel();return}
  if(drag){
   const t=drag
   preview(e)
   const target=placement
   cancel()
   if(!target||e.button!==0||!valid(t))return
   const {yaw,...change}=target
   await t.document.update(change,{animate:false,karsPlacementYaw:yaw})
  }else if(e.button===0){
   preview(e,true)
   if(!to)return
   if(!from){from=to;lift=0}
   else mode=false
  }
 },true)
 v.surface.addEventListener('wheel',e=>{
  if(!usable()||!e.ctrlKey||area.active||walk.active())return
  if(mode||drag){lift-=Math.sign(e.deltaY);preview(last??e)}
  else{
   const t=pick(e)
   if(!t||!game.user.isGM)return
   void manualTurn(t.document,v.pawns.get(t.id)?.userData.facingYaw,Math.sign(e.deltaY)).catch(e=>console.warn('Could not rotate miniature',e))
  }
  e.preventDefault();e.stopImmediatePropagation()
 },{capture:true,passive:false})
 v.surface.addEventListener('pointercancel',cancel)
 v.surface.addEventListener('pointerleave',()=>{if(drag||start)cancel()})
 window.addEventListener('blur',cancel)
 return {toggle(){const on=!mode;cancel();if(on){area.cancel();walk.cancel();mode=true;label.hidden=false;label.textContent='Click start and end · Ctrl-wheel elevation · Esc to clear'}},
 cancel,reset(){cancel();for(const obj of pings.values())obj.el.remove();pings.clear()},get active(){return mode||!!from||!!drag}}
}
