import * as T from './three.module.js'
import {id} from './scene.mjs'
import {known,shade,exploredVolume,fogIdentity} from './shroud.mjs'

export function boundary(kind,pts,basis){
 const coords=pts.map(p=>basis.toBoard(p))
 const [a,b]=coords
 if(!a||!b)return
 if(kind==='circle'){
  const radius=Math.hypot(a.x-b.x,a.y-b.y)
  if(radius>=1)return {type:kind,x:a.x,y:a.y,radius}
 }
 if(kind==='rectangle'){
  const width=Math.abs(a.x-b.x),height=Math.abs(a.y-b.y)
  if(width>=1&&height>=1)return {type:kind,x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width,height,anchorX:0,anchorY:0,rotation:0}
 }
 if(kind!=='polygon'||pts.length<3)return
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
 const next=i=>coords[(i+1)%coords.length]
 let area=0
 for(let [i,p] of coords.entries()){
  const q=next(i)
  if(Math.hypot(p.x-q.x,p.y-q.y)<1)return
  area+=p.x*q.y-p.y*q.x
  for(let j=i+2;j<coords.length;j++){
   if(next(j)===p)continue
   const r=coords[j],s=next(j)
   if(Math.max(p.x,q.x)<Math.min(r.x,s.x)||Math.max(r.x,s.x)<Math.min(p.x,q.x)||
      Math.max(p.y,q.y)<Math.min(r.y,s.y)||Math.max(r.y,s.y)<Math.min(p.y,q.y))continue
   if(cross(p,q,r)*cross(p,q,s)<=0&&cross(r,s,p)*cross(r,s,q)<=0)return
  }
 }
 if(Math.abs(area)>1)return {type:kind,points:coords.flatMap(p=>[p.x,p.y])}
}

const supported=['rectangle','circle','polygon']
const regionAllowed=r=>!!(r&&r.parent===canvas.scene&&canvas.scene.regions.get(r.id)===r&&r.object?.isVisible&&
 (game.user.isGM||(!r.hidden&&r.active!==false&&(r.visibility===CONST.REGION_VISIBILITY.ALWAYS||
  r.visibility!==CONST.REGION_VISIBILITY.GAMEMASTER&&r.testUserPermission(game.user,'OBSERVER')))))

const ownedShape=r=>r.getFlag(id,'customArea')===1&&r.shapes.length===1&&supported.includes(r.shapes[0].type)&&
 !r.attachment?.token&&!r.restriction?.enabled&&!r.behaviors.size&&!r.shapes[0].hole&&
 Number.isFinite(r.elevation.bottom)&&Number.isFinite(r.elevation.top)
const snap=r=>JSON.stringify(r.toObject())
const node=(type,txt,parent)=>{
 const el=document.createElement(type);if(txt!=null)el.textContent=txt
 parent?.append(el);return el
}
function button(parent,label,fn){
 const b=node('button',label,parent);b.type='button'
 b.onclick=async e=>{
  e.stopPropagation()
  if(b.disabled)return
  b.disabled=true
  try{await fn()}catch(err){console.warn('Kars area',err);ui.notifications.warn('Area unavailable or permission changed.')}
  finally{b.disabled=false}
 }
 return b
}

export function areaTools({unrestricted=()=>game.user.isGM,v,root,basis,records,choose,groups,cancel,play}){
 const panel=node('section',null,root)
 panel.className='kars-area-manager';panel.hidden=true
 panel.setAttribute('aria-label','Manage Areas')
 const display=new Map()
 let undo,tool,stamp,listing=false,busy=false,level,fog,overview,dirty=true
 const restore=()=>{if(undo){undo();undo=null;v.invalidate()}}
 function dispose(g){
  if(!g)return
  g.removeFromParent()
  g.traverse(m=>{m.geometry?.dispose();m.material?.dispose()})
  v.invalidate()
 }
 function hover(g){
  restore()
  if(!g)return
  const back=[]
  g.traverse(m=>{if(m.material?.color){const mat=m.material,prior=mat.color.clone(),opacity=mat.opacity
   back.push(()=>{mat.color.copy(prior);mat.opacity=opacity})
   mat.color.setHex(0x43fff2);mat.opacity=Math.max(mat.opacity,m.isMesh?.26:1)
  }})
  v.invalidate();undo=()=>back.forEach(f=>f())
 }
 function close(){
  restore();panel.replaceChildren();panel.hidden=true
  dispose(tool?.preview);tool=null;listing=false;stamp=null
 }
 function reset(){close();for(const state of display.values())dispose(state.group);display.clear()}

 const cache=new WeakMap()
 function loopsOf(r){
  const polygons=r.polygons,prior=cache.get(r)
  if(prior?.polygons===polygons)return prior.loops
  const grid=basis()
  const loops=polygons.map(poly=>{
   const pts=[]
   for(let i=0;i<poly.points.length;i+=2)pts.push(grid.fromBoard(poly.points[i],poly.points[i+1],r.elevation.bottom))
   return pts
  })
  cache.set(r,{polygons,loops})
  return loops
 }
 function eligible(r){
  if(!regionAllowed(r))return false
  if(unrestricted())return true
  if(r.hidden||r.visibility===CONST.REGION_VISIBILITY.GAMEMASTER||!r.active||game.user.isGM&&r.visibility!==CONST.REGION_VISIBILITY.ALWAYS)return false
  return exploredVolume(loopsOf(r),r.elevation.bottom,r.elevation.top)
 }
 const writable=()=>game.socket.connected&&(game.user.isGM||!game.paused)
 const canCreate=()=>writable()&&game.user.hasPermission('REGION_CREATE')
 const can=(r,op)=>writable()&&eligible(r)&&!r.locked&&r.canUserModify(game.user,op)
 function regionList(){return [...canvas.scene.regions].filter(eligible)}
 function attach(group,points,low,high,color,fill=true){
  if(points.length<2)return
  const vertices=[]
  const pt=(p,y)=>new T.Vector3(p.x,y,-p.z)
  for(const [i,a] of points.entries()){
   const b=points[(i+1)%points.length]
   vertices.push(pt(a,low),pt(b,low))
   if(high>low)vertices.push(pt(a,high),pt(b,high),pt(a,low),pt(a,high))
  }
  const line=new T.LineSegments(new T.BufferGeometry().setFromPoints(vertices),new T.LineBasicMaterial({color,transparent:true,opacity:.84,depthWrite:false}))
  group.add(line)
  if(!fill||points.length<3)return
  const shape=new T.Shape(points.map(p=>new T.Vector2(p.x,p.z)))
  const geo=high>low?new T.ExtrudeGeometry(shape,{depth:high-low,bevelEnabled:false}):new T.ShapeGeometry(shape)
  geo.rotateX(-Math.PI/2);geo.translate(0,low,0)
  const mat=new T.MeshStandardMaterial({color,transparent:true,opacity:.18,side:T.DoubleSide,depthWrite:false})
  mat.onBeforeCompile=shader=>shade(shader,false)
  group.add(new T.Mesh(geo,mat))
 }
 function sync(){
  if(!play())return
  level=v.floorLimit();fog=fogIdentity();overview=unrestricted();dirty=false
  const regions=regionList(),keep=new Set()
  for(const r of regions){
   // Native-only or unbounded regions remain under core control.
   if(r.getFlag(id,'customArea')!==1)continue
   const {bottom,top}=r.elevation
   if(!Number.isFinite(bottom)||!Number.isFinite(top)||bottom>=v.floorLimit())continue
   const loops=loopsOf(r)
   keep.add(r.id)
   const key=JSON.stringify([r.color,loops,bottom,top,v.floorLimit()])
   const prev=display.get(r.id)
   if(prev?.key===key)continue
   restore();dispose(prev?.group)
   const group=new T.Group()
   group.userData.customRegion=r.id
   for(const pts of loops)attach(group,pts,bottom+.04,Math.min(v.floorLimit(),top),Number(r.color),loops.length===1)
   display.set(r.id,{key,group});v.space.add(group);v.invalidate()
  }
  for(const [id,prev] of display)if(!keep.has(id)){restore();dispose(prev.group);display.delete(id)}
  if(tool&&(tool.scene!==canvas.scene||tool.r&&(!can(tool.r,'update')||snap(tool.r)!==tool.original)||!tool.r&&!canCreate()))close()
  else if(tool)preview()
  if(listing&&stamp!==signature(regions))manage()
 }
 function signature(regions){
  return JSON.stringify([records().map(({t,key,row})=>[key,t.id,t.name,t.isOwner,row]),regions.map(r=>[r.id,r.name,r.locked,r.elevation.bottom,r.elevation.top,can(r,'update'),can(r,'delete')]),canCreate()])
 }
 function title(text){
  panel.hidden=false
  const bar=node('header',null,panel)
  node('strong',text,bar);button(bar,'Close',close)
 }
 function entry(text,group){
  const row=node('div',null,panel)
  row.className='area-entry';node('span',text,row)
  row.onmouseenter=()=>hover(group())
  row.onmouseleave=restore
  row.onfocusin=row.onmouseenter;row.onfocusout=restore
  return row
 }
 function manage(){
  if(!play())return
  cancel();close();listing=true;title('Manage Areas')
  const regions=regionList();stamp=signature(regions)
  node('h4','Placed areas',panel)
  const items=records()
  if(!items.length)node('p','No visible areas',panel)
  for(const [i,choice] of items.entries()){
   const {key,t,row,area}=choice
   const name=t.name+' · '+area.kind+' '+area.length+' ft'+(area.height?' × '+area.height+' ft':'')+' · '+(i+1)
   const line=entry(name,()=>groups.get(t.id+':'+key))
   button(line,'Target',async()=>{await choose(choice,'target');close()})
   if(t.isOwner&&t.document.canUserModify(game.user,'update'))button(line,'Remove',async()=>{await choose(choice,'Remove');if(listing)manage()}).dataset.areaRemove=key
  }
  node('h4','Native Regions',panel)
  if(canCreate()){
   const row=node('div',null,panel)
   for(const kind of supported)button(row,'+ '+kind,()=>start(kind))
  }
  if(!regions.length)node('p','No visible Regions',panel)
  for(const r of regions){
   const {bottom,top}=r.elevation
   const row=entry(r.name+' · '+r.shapes.map(s=>s.type).join(', ')+' · '+(Number.isFinite(bottom)?bottom:'−∞')+' to '+(Number.isFinite(top)?top:'∞')+' ft',()=>display.get(r.id)?.group)
   if(r.testUserPermission(game.user,'OBSERVER'))button(row,'Sheet',()=>{if(eligible(r)&&r.testUserPermission(game.user,'OBSERVER'))r.sheet.render({force:true})})
   if(can(r,'update')&&ownedShape(r))button(row,'Edit',()=>start(r.shapes[0].type,r))
   if(can(r,'delete'))button(row,'Remove',async()=>{
    if(!can(r,'delete'))return
    const prior=snap(r)
    if(!await foundry.applications.api.DialogV2.confirm({window:{title:'Remove Region?'},content:'<p>Delete this native Region and its behaviors?</p>',rejectClose:false}))return
    if(play()&&can(r,'delete')&&snap(r)===prior)await r.delete()
    if(listing)manage()
   }).dataset.regionRemove=r.id
  }
 }
 function start(kind,r=null){
  if(!play()||busy||!supported.includes(kind)||(r?!can(r,'update')||!ownedShape(r):!canCreate()))return
  close();cancel()
  title((r?'Edit ':'New ')+kind)
  function field(label,value,type='number'){
   const row=node('label',label,panel),input=node('input',null,row)
   input.type=type;input.value=value;input.setAttribute('aria-label',label)
   if(type==='number')input.step='any'
   return input
  }
  const name=field('Name',r?.name??'Custom area','text')
  const low=field('Bottom (ft)',r?.elevation.bottom??''),high=field('Top (ft)',r?.elevation.top??'')
  let audience
  if(!r){
   audience=node('select',null,node('label','Visibility',panel))
   audience.setAttribute('aria-label','Visibility')
   if(game.user.isGM)node('option','GM only',audience).value=CONST.REGION_VISIBILITY.GAMEMASTER
   node('option','All players',audience).value=CONST.REGION_VISIBILITY.ALWAYS
  }else node('p','Visibility follows the native Region sheet.',panel)
  const original=r&&snap(r)
  const draft=tool={scene:canvas.scene,r,original,kind,name,low,high,points:[],cursor:null}
  const note=node('p',r?'Keep current footprint or click to redraw.':'Click the floor to start. Set the top elevation before saving.',panel)
  draft.note=note
  for(const el of [low,high])el.oninput=preview
  const bar=node('div',null,panel)
  button(bar,'Undo point',()=>{draft.points.pop();draft.cursor=null;preview()})
  button(bar,'Save',async()=>{
   if(tool!==draft||busy||!play()||canvas.scene!==draft.scene)return
   const a=low.valueAsNumber,b=high.valueAsNumber
   if(!name.value.trim()||!(a<b))return note.textContent='Name and elevations required. Top must be above bottom.'
   const shape=boundary(kind,draft.points,basis())
   if(!shape&&(!r||draft.points.length))return note.textContent='Finish a non-crossing footprint first.'
   const data={name:name.value.trim(),elevation:{bottom:a,top:b}}
   if(shape)data.shapes=[r?{...r.toObject().shapes[0],...shape}:shape]
   if(!unrestricted()&&!exploredVolume(shape?[footprint(kind,draft.points)]:loopsOf(r),a,b))return note.textContent='Area unavailable here.'
   busy=true
   try{
    if(r){
     if(!can(r,'update')||snap(r)!==original||!ownedShape(r))return close()
     await r.update(data)
    }else{
     if(!canCreate())return close()
     await draft.scene.createEmbeddedDocuments('Region',[{...data,color:'#7eddd5',visibility:game.user.isGM?Number(audience.value):CONST.REGION_VISIBILITY.ALWAYS,
       ownership:{[game.user.id]:CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER},flags:{[id]:{customArea:1}}}])
    }
    if(tool===draft)close()
    if(play()&&canvas.scene===draft.scene)sync()
   }finally{busy=false}
  }).dataset.regionSave=''
  button(bar,'Cancel',close)
  preview()
 }
 function footprint(kind,pts){
  const [p,q]=pts
  if(kind==='rectangle')return [p,{x:p.x,z:q.z},q,{x:q.x,z:p.z}]
  if(kind!=='circle')return pts
  const radius=Math.hypot(p.x-q.x,p.z-q.z)
  return Array.from({length:96},(_,i)=>({x:p.x+radius*Math.cos(i*Math.PI/48),z:p.z+radius*Math.sin(i*Math.PI/48)}))
 }
 function preview(){
  if(!tool)return
  const {points,cursor,kind,r,low,high}=tool
  const pending=cursor&&(kind==='polygon'||points.length<2)?points.concat(cursor):points
  const a=Number.isFinite(low.valueAsNumber)?low.valueAsNumber:pending[0]?.y??0,b=high.valueAsNumber
  dispose(tool.preview)
  const g=tool.preview=new T.Group();v.space.add(g)
  const shape=boundary(kind,pending,basis())
  const pts=shape?footprint(kind,pending):!pending.length&&r?loopsOf(r)[0]??[]:pending
  if(!unrestricted()&&pts.length>=3&&!exploredVolume([pts],a,b>a?b:a))return
  attach(g,pts,a+.045,b>a?b:a+.045,0x67ffe7,!!shape||!pending.length)
  v.invalidate()
 }
 function move(e){
  if(!tool)return false
  if(tool.points.length&&(tool.kind==='polygon'||tool.points.length<2)){tool.cursor=v.walkPoint(e,0);preview()}
  return true
 }
 function click(e){
  if(!tool){
   if(!play()||ui.controls?.control?.name!=='regions')return false
   const name=ui.controls.tool?.name
   if(supported.includes(name)&&e.button===0)start(name)
   else{
    if(e.button===0&&name==='select')manage()
    else if(e.button===0)ui.notifications.info('Use Manage Areas for 3D drawing or switch to 2D for other Region tools.')
    return true
   }
  }
  if(!tool)return true
  if(e.button===2){close();return true}
  if(e.button!==0||busy)return true
  const p=v.walkPoint(e,0)
  if(!p||!known(p))return true
  if(tool.kind!=='polygon'&&tool.points.length>=2)tool.points=[]
  if(!tool.points.length&&tool.low.value==='')tool.low.value=String(p.y)
  const last=tool.points.at(-1)
  if(!last||Math.hypot(last.x-p.x,last.z-p.z)>.01)tool.points.push(p)
  tool.cursor=null
  tool.note.textContent=tool.points.length+' points · '+(tool.kind==='polygon'?'Save closes the polygon.':'Click two points to define the area.')
  preview()
  return true
 }
 for(const ev of ['createRegion','updateRegion','deleteRegion','updateUser','updateScene','activateCanvasLayer','pauseGame']){
  Hooks.on(ev,r=>{if(ev.endsWith('Region'))cache.delete(r);dirty=true;if(!play())return;restore();sync();v.invalidate()})
 }
 Hooks.on('kars3dPlay',playing=>{dirty=true;if(playing)sync();else reset()})
 v.beforeDraw(()=>{if(play()&&(dirty||level!==v.floorLimit()||fog!==fogIdentity()||overview!==unrestricted()))sync()})
 const changed=()=>{if(listing&&play()&&stamp!==signature(regionList()))manage()}
 panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close()}}
 return {changed,get active(){return !panel.hidden},get drawing(){return !!tool},click,move,close,manage,sync,reset}
}
