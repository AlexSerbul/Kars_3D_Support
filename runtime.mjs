import {rules,registerRules} from './rules.mjs'
import {leavesOnly} from './queries.mjs'
import {tools} from './tools.mjs'
import {nativeFog,movement,stats,cached,previewVision,vision,resetVision,detectedByUser,controlRooms} from './vision.mjs'
import {terrainHeight,cliff,slope} from './terrain.mjs'
import {roofClear} from './roofs.js'
import {opening} from './rails.js'
import {geometry} from './navigation.mjs'
import {roomAt,portalGraph,zonesAt,concealed as hiddenDoor} from './rooms.mjs'
let editing=false
import * as recipe from './scene.mjs'
import * as spatial from './spatial.mjs'
import {paint} from './ring.mjs'
import {melee,guides} from './melee.mjs'
import {templates} from './area.mjs'
let kit,area,map,loaded,walk,combatSpace,hints
function basis(){return recipe.coordinates(canvas.dimensions.sceneRect,canvas.grid,map.origin)}
function body(t){
 const width=t.document.width*canvas.grid.distance
 return {...basis().fromBoard(t.center.x,t.center.y,t.document.elevation),radius:width/2,height:Math.max(t.document.depth||0,t.document.width)*canvas.grid.distance}
}
const supported=()=>game.release?.generation===14
const sceneOK=()=>supported()&&canvas.ready&&canvas.scene.getFlag('kars-3d-support','scene')?.version===1&&canvas.grid.isGridless
let root,v,down,hover,queued=false,visible=false,loading,pinned,alt=false
const labels=new Map()
const allowed=t=>native(t)&&detectedByUser(t)
const native=t=>!!(t?.actor&&(game.user.isGM||t.isVisible&&!t.document.hidden)&&(t.isOwner||!rules?.unknown(t)))
const controlled=()=>canvas.tokens.controlled.filter(allowed)
const one=arr=>arr.length===1?arr[0]:null
const selected=()=>one(controlled())
const target=()=>one([...game.user.targets].filter(allowed))
function select(t){
 if(!allowed(t)||!t.isOwner)return
 t.control({releaseOthers:true})
 refresh()
}
function aim(t,add=false){
 if(!allowed(t)){
  if(!add)for(const old of [...game.user.targets])old.setTarget(false,{releaseOthers:false})
  return
 }
 const targets=game.user.targets
 t.setTarget(!targets.has(t)||(!add&&targets.size>1),{releaseOthers:!add})
 refresh()
}
function pick(e){return canvas.tokens.get(v.pick(e))}
function redraw(){
 for(const [id,el] of labels){
   const p=v.point(id)
   el.hidden=!p||area?.active&&!alt||!(alt||id===hover?.id||id===pinned)
   if(!el.hidden){
    const pawn=v.pawns.get(id),q=pawn.position
    const bottom=v.project(q.x,q.y,-q.z)
    const edge=v.project(q.x+v.miniDiameter(pawn.userData)/2,q.y,-q.z)
    const edgeZ=v.project(q.x,q.y,-q.z+v.miniDiameter(pawn.userData)/2)
    const radius=Math.hypot(edge[0]-bottom[0],edgeZ[0]-bottom[0])
    const r=Math.max(74,radius*1.55+16,Math.abs(bottom[1]-p[1])*.78+radius*.46+22)
    el.style.setProperty('--r',r+'px')
    el.style.left=p[0]+'px';el.style.top=(p[1]*.6+bottom[1]*.4)+'px'
    el.style.zIndex=id===hover?.id?3:id===pinned?2:1
   }
 }
}
function refresh(){if(editing)return
 if(!visible||!sceneOK()||queued)return
 queued=true
 requestAnimationFrame(()=>{queued=false;if(visible&&sceneOK())sync()})
}
const observations=new Map()
function recordFor(a,b){
 if(cached(a,b))return cached(a,b)
 const others=canvas.tokens.placeables.filter(t=>native(t)&&!t.document.hidden&&t!==a&&t!==b).map(body)
 const from=body(a),to=body(b)
 const key=JSON.stringify([a.id,b.id,from,to,others,map.revision])
 if(!observations.has(key)){
  if(observations.size>100)observations.clear()
  observations.set(key,spatial.observe(from,to,walk.geometry().clear.bundle(from,to),others))
 }
 return observations.get(key)
}
function perspective(a,b){
 if(!a||a===b||rules&&(!rules.creature(a)||!rules.creature(b)))return null
 const record=recordFor(a,b)
 const reverse=game.user.isGM||a.isOwner&&b.isOwner
 const state=rules?.state(b,record.sees)??(record.sees?'':'Unseen')
 const flank=rules?.flanking(a,b)
 const rulingCover=b.document.getFlag(recipe.id,'cover')?.[a.id]
 return {record,rulingCover,cover:rulingCover??record.cover,state,flank,reverse:reverse?recordFor(b,a).sees:null,ruling:b.document.getFlag(recipe.id,'flank')?.[a.id]}
}
let seenDoors=''
function hiddenOpenings(){
 if(game.user.isGM||!map.doors.some(d=>d.secret))return []
 const eyes=canvas.tokens.placeables.filter(t=>native(t)&&t.isOwner).map(body)
 return map.doors.filter(d=>hiddenDoor(map,d,eyes,game.user.id)).map(d=>d.opening)
}
function sync(){if(editing)return
 if(!game.user.isGM&&hiddenOpenings().join(',')!==seenDoors){loaded=canvas.scene.id+':visibility';start();return}
 vision({map,v,native,body,clear:walk.clear,refresh})
 area.prune()
 const a=selected(), b=target(),list=new Map()
 combatSpace.update(canvas.tokens.placeables)
 const sel=new Set(controlled().map(t=>t.id))
 for(const t of canvas.tokens.placeables.filter(allowed)){
  const id=t.id,team=t.document.disposition===CONST.TOKEN_DISPOSITIONS.FRIENDLY?0:t.document.disposition===CONST.TOKEN_DISPOSITIONS.HOSTILE?2:1
  const shape=body(t)
  list.set(id,{team,fade:!game.user.isGM&&!t.isOwner,ghost:t.document.hidden,rotation:t.document.rotation,model:t.document.getFlag(recipe.id,"miniature"),pose:rules?.condition(t,"prone")?"prone":t.inCombat?"combat":"idle",diameter:shape.radius*2,height:shape.height,point:shape})
  if(!labels.has(id)){
   const el=document.createElement('div')
   el.className='pawn-label';root.append(el);labels.set(id,el)
  }
  const el=labels.get(id),isTarget=game.user.targets.has(t)
  el.classList.toggle('selected',sel.has(id));el.classList.toggle('targeted',isTarget)
  if(id===pinned&&!t.isOwner)pinned=null
  el.classList.toggle('pinned',id===pinned)
  if(id===pinned||id===hover?.id||alt)paint(el,t,a,body,id===pinned,perspective(a,t))
  else if(el.childElementCount)el.replaceChildren()
 }
 for(const [id,el] of labels)if(!list.has(id)){el.remove();labels.delete(id)}
 v.sync(list,sel)
 for(const [id,pawn] of v.pawns){
  const targeted=game.user.targets.has(canvas.tokens.get(id)),ring=pawn.children[3]
  ring.visible=sel.has(id)
  v.outline(id,area.hits.has(id)?0xffffff:targeted?[0x34dff5,0xbb9bff,0xff604b][pawn.userData.team]:null)
  ring.material.color.set(0xffeeb0)
 }
 walk?.update()
 hints.update(a,hover,walk.active(),walk.geometry())
 v.observe(a?.id)
 v.turn(game.combat?.started?game.combat.combatant?.token?.id:null)
 v.teamBases(alt||!!game.combat?.started,hover?.id)
 redraw()
}
function linked(){
 return canvas.scene?.levels?.size>1&&!!map?.nativeLevels
}
function levelAt(y){
 if(!linked())return canvas.level.id
 return canvas.scene.levels.sorted.filter(l=>l.elevation.bottom<=y+.0005).at(-1)?.id??canvas.level.id
}
let switching=false
async function viewFloor(direction){
 if(switching||walk.active())return
 if(!linked()){
  if(direction)v.floor(direction>0)
  else v.toggleFloor()
  refresh();return
 }
 const levels=Array.from(canvas.scene.availableLevels)
 const i=levels.findLastIndex(l=>l.elevation.bottom<v.floorLimit())
 const next=levels[direction?i+direction:(i+1)%levels.length]
 if(!next)return
 if(next===canvas.level){v.floorAt(next.elevation.bottom);refresh();return}
 v.follow(null);switching=true
 try{
  const ids=controlled().map(t=>t.id)
  await canvas.scene.view({level:next.id,controlledTokens:ids,targetedTokens:[...game.user.targets].filter(allowed).map(t=>t.id)})
  // Foundry initially selects only tokens based on the viewed level.
  for(const id of ids){
   const t=canvas.tokens.get(id)
   if(allowed(t)&&t.isOwner&&!t.controlled)t.control({releaseOthers:false})
  }
  refresh()
 }finally{switching=false}
}
function focus(){
 const t=selected()??canvas.tokens.placeables.find(t=>allowed(t)&&t.isOwner)
 if(t){v.floorAt(t.document.elevation);v.follow(t.id)}
}
function openSheet(t){
 if(!allowed(t)||t.document.isSecret||!t.actor.testUserPermission(game.user,'LIMITED'))return
 const sheet=t.actor.sheet
 if(sheet?.rendered){sheet.maximize();sheet.bringToFront()}
 else sheet?.render(true,{token:t.document})
}
async function mount(){
 const css=document.createElement('link')
 css.rel='stylesheet'
 css.href=new URL('./table.css',import.meta.url).href
 document.head.append(css)
 const board=document.querySelector('canvas#board')
 if(!board)throw Error('Foundry board unavailable')
 root=document.createElement('div');root.id='kars3d'
 root.hidden=true
 root.style.zIndex=getComputedStyle(board).zIndex
 board.after(root)

 v=await import('./view.js')
 const playing=t=>allowed(t)&&!t.document.hidden
 hints=guides({v,body,allowed:playing})
 combatSpace=melee({body,allowed:playing,clear:(a,b)=>walk.clear(a,b)})
 walk=(await import('./walk.mjs')).walking({root,v,selected,allowed:playing,body,basis,levelAt,refresh})
 area=templates({root,v,body,allowed:playing,selected,walk,refresh})
 kit=tools({v,root,body,pick,basis,levelAt,getMap:()=>map,walk,area,allowed})
 for(const event of ['drop','pointermove','pointerdown','pointerup','dblclick']){
  root.addEventListener(event,e=>{
   if(!editing||e.button===1||e.buttons===4)return
   if(e.type==='pointermove'&&e.buttons===0||e.type!=='pointermove')Hooks.callAll('kars3dInput',e)
   e.stopPropagation()
  },true)
 }
 v.surface.addEventListener('dragover',e=>{if(visible)e.preventDefault()})
 v.surface.addEventListener('drop',async e=>{
  if(!visible||!sceneOK())return
  e.preventDefault()
  e.stopPropagation()
  const data=foundry.applications.ux.TextEditor.implementation.getDragEventData(e)
  if(data.type!=='Actor')return
  const dest=v.walkPoint(e,0)
  if(!dest)return ui.notifications.warn('Drop the actor on a floor, stair or the ground.')
  if(levelAt(dest.y)!==canvas.level.id)return ui.notifications.warn('View the destination floor with Up or Down before dropping.')
  Object.assign(data,basis().toBoard(dest))
  try{
   if(Hooks.call('dropCanvasData',canvas,data,e)===false)return
   // Delegate creation, ownership, compendium import, token dimensions,
   // synthetic actors, hidden state and centering to Foundry 14.
   await canvas.tokens._onDropActorData(e,data)
   refresh()
  }catch(err){console.error('Kars actor drop',err);ui.notifications.error('Foundry could not place the actor. Check permissions and the compendium entry.')}
 })
 v.onOverlay(redraw)
 v.surface.addEventListener('webglcontextlost',()=>{stop();ui.notifications.warn('3D unavailable. Switched to 2D.')})
 v.surface.addEventListener('pointerdown',e=>{down=e},true)
 v.surface.addEventListener('pointermove',e=>{if(!e.buttons){if(area.move(e))return;walk.move(e);const t=pick(e);if(hover!==t){hover=t;refresh()}v.highlight(t?.id);v.surface.style.cursor=t?'pointer':'grab'}})
 v.surface.addEventListener('pointerleave',()=>{hover=null;v.highlight(null);refresh()})
 v.surface.addEventListener('contextmenu',e=>e.preventDefault())
 v.surface.addEventListener('pointerup',e=>{
  if(!down||Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>5)return
  down=null
  const t=pick(e)
  if(pinned&&pinned!==t?.id){pinned=null;refresh()}
  if(area.click(e)||walk.click(e,t))return
  if(e.button===2&&allowed(t)&&t.isOwner)pinned=pinned===t.id?null:t.id
  else{
   pinned=null
   if(e.button===0){
    if(!allowed(t))canvas.tokens.releaseAll()
    else if(t.isOwner&&e.shiftKey)t.controlled?t.release():t.control({releaseOthers:false})
    else select(t)
   }
  }
  refresh()
 },true)
 v.surface.addEventListener('dblclick',e=>{if(e.button===0)openSheet(pick(e))})
 window.addEventListener('keydown',e=>{
   if(!visible||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return
   if(e.key==='Alt'){alt=true;refresh()}

 })
 const release=()=>{alt=false;refresh()}
 window.addEventListener('keyup',e=>{if(e.key==='Alt')release()})
 window.addEventListener('blur',release)
}
// Keep the PIXI ticker, transforms, hooks and native animations running.
// Skip rasterizing the covered stage only on boards without native vision.
let coveredStage
function restoreStage(){
 if(coveredStage&&!coveredStage.destroyed)coveredStage.renderable=true
 coveredStage=null
}
function coverStage(){
 const stage=canvas.stage
 if(coveredStage!==stage||canvas.scene.tokenVision||!game.settings.get(recipe.id,'skipBoard'))restoreStage()
 if(!coveredStage&&stage?.renderable&&!canvas.scene.tokenVision&&game.settings.get(recipe.id,'skipBoard')){
  coveredStage=stage
  stage.renderable=false
 }
}
async function start(){if(editing)return
 if(!sceneOK())return
 if(!game.settings.get(recipe.id,'enabled'))return
 try{
  await (loading??=mount())
  if(editing||!sceneOK())return
  const key=canvas.scene.id+':'+canvas.scene.getFlag(recipe.id,'scene').revision
  const wasLoaded=loaded?.split(":")[0]===canvas.scene.id
  if(key!==loaded){
     const prior=wasLoaded?map:null
     map=recipe.snapshot(canvas.scene);observations.clear()
    const concealed=hiddenOpenings()
    const dynamic=prior&&leavesOnly(prior,map)&&seenDoors===concealed.join(',')
    if(!dynamic)resetVision(!wasLoaded)
    seenDoors=concealed.join(',')
    const objects=concealed.length?map.objects.map(o=>o.openings?{...o,openings:o.openings.filter(op=>!concealed.includes(op.id))}:o):map.objects
    if(!dynamic)v.refreshDraft({...map,objects,native:true,storeys:linked()?canvas.scene.levels.sorted.slice(1).map(l=>l.elevation.bottom):null},loaded?.split(':')[0]===canvas.scene.id)
    v.doors(map.doors.filter(d=>!concealed.includes(d.opening)).map(d=>({...d,tip:d.open?d.swung:d.closed})))
    v.teamBases(true)
    hints.clear();walk.load(map,dynamic)
    loaded=key
    if(prior)for(const d of map.doors){
     const old=prior.doors.find(o=>o.id===d.id)
     if(old&&old.open!==d.open&&!concealed.includes(d.opening))signal('Door',{doorId:d.id,open:d.open})
    }
    Hooks.callAll('kars3dReady',{sceneId:canvas.scene.id,revision:map.revision})
  }
  if(linked())v.floorAt(canvas.level.elevation.bottom)
  visible=true;root.hidden=false;coverStage()
  
  sync()
  if(!wasLoaded){
    const own=canvas.tokens.placeables.find(t=>allowed(t)&&t.isOwner&&(!rules||rules.character(t)))
    if(own){if(!linked())v.floor(v.upstairs(own.document.elevation));v.center(own.id)}
  }
  v.invalidate()
 }catch(e){stop();console.error('KARS',e);ui.notifications.error('Kars 3D failed to load. Native board restored.')}
}
function stop(){restoreStage();if(editing)v?.roof(true,false);editing=false;if(root)delete root.dataset.editing;
 v?.releaseFlight();kit?.reset();walk?.dispose();resetVision();v?.exploration(null);area?.reset();hints?.clear();combatSpace?.update([]);v?.releaseCamera();v?.turn(null);observations.clear();visible=false;hover=pinned=null;alt=false;walk?.cancel()
 if(root)root.hidden=true
}
// The core setting redraws an already-ready canvas. Apply it during
// initialization only, when the next scene is known but not yet drawn.
// An explicitly stored value, even Foundry's own default, always wins.
Hooks.on('canvasInit',board=>{
 if(!supported()||board.ready||editing||!board.scene?.grid.isGridless||
    board.scene.getFlag(recipe.id,'scene')?.version!==1||!game.settings.get(recipe.id,'enabled'))return
 try{
  const settings=game.settings,option=settings.settings.get('core.maxFPS')
  if(option?.scope!=='client'||settings.storage.get('client')?.getItem(option.id)!==null)return
  settings.set('core','maxFPS',30).catch(err=>console.warn('Kars 3D could not set the initial frame cap',err))
 }catch(err){console.warn('Kars 3D could not read the native frame preference',err)}
})
Hooks.once('init',()=>{
 game.modules.get(recipe.id).api={version:1,registerRules}
 const id=recipe.id
 for(const [key,name,value,range] of [
  ['aa','3D antialiasing (reload)',true],['shadows','3D shadows',true],
  ['fogSoftness','3D fog softness (ft)',2.5,{min:0,max:5,step:.5}],
  ['resolution','3D resolution (%)',100,{min:40,max:100,step:5}],
  ['distance','3D draw distance (ft)',900,{min:160,max:1500,step:20}],
  ['fps','3D FPS cap',30,{min:15,max:60,step:5}]
 ])game.settings.register(id,key,{name,scope:'client',config:true,type:typeof value==='boolean'?Boolean:Number,default:value,...(range?{range}:{}),requiresReload:key==='aa',onChange:()=>key==='fogSoftness'?v?.updateFog():v?.quality()})
 game.settings.register(id,'adaptive',{name:'Adaptive 3D resolution',hint:'Limit the 3D buffer before applying 3D resolution (%). At 16:9 the limits are 1920 × 1080 at rest and about 1066 × 600 in motion. Turn off to use the selected percentage of the viewport at all times.',scope:'client',type:Boolean,default:true,config:true,onChange:()=>v?.quality()})
 game.settings.register(id,'coverage',{name:'Minimum 3D area coverage (%)',type:Number,default:25,range:{min:1,max:100,step:1},scope:'world',config:true})
 game.settings.register(id,'tolerance',{name:'3D melee tolerance (ft)',type:Number,default:.25,range:{min:0,max:2,step:.05},scope:'world',config:true,onChange:refresh})
 game.settings.register(id,'skipBoard',{name:'Skip covered 2D drawing in 3D',scope:'client',type:Boolean,default:true,config:true,onChange:()=>{if(visible&&!editing)coverStage()}})
 game.settings.register(id,'enabled',{name:'Use 3D on Kars scenes',scope:'client',type:Boolean,default:true,config:true,onChange:on=>on?start():stop()})
 game.keybindings.register(id,'cancel',{
  name:'Cancel active 3D interaction',editable:[{key:'Escape'}],
  precedence:CONST.KEYBINDING_PRECEDENCE.PRIORITY,
  onDown:()=>{
   if(visible&&kit?.active){kit.cancel();return true}
   if(!visible||!area.active&&!walk.active()&&!pinned)return false
   area.cancel();walk.cancel();pinned=null;refresh()
   return true
  }
 })
 game.keybindings.register(id,'target',{
  name:'Target miniature in 3D',editable:[{key:'KeyT'}],reservedModifiers:['Shift'],
  precedence:CONST.KEYBINDING_PRECEDENCE.PRIORITY,
  onDown:ctx=>{if(editing||!visible)return false;aim(hover,ctx.isShift);return true}
 })
 for(const key of ['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyF','KeyO']){
  game.keybindings.register(id,'camera'+key,{
   name:({KeyF:'Follow token',KeyO:'Tactical view',KeyQ:'Rotate left',KeyE:'Rotate right',KeyA:'Pan left',KeyW:'Pan forward',KeyS:'Pan backward',KeyD:'Pan right'})[key],
   editable:[{key}],precedence:CONST.KEYBINDING_PRECEDENCE.PRIORITY,
   onDown:()=>{if(!visible)return false;if(key==='KeyF')focus();else if(key==='KeyO')v.tactical();else v.key(key,true);return true},
   onUp:()=>{v?.key(key,false);return visible}
  })
 }
 const bind=(name,key,action)=>game.keybindings.register(id,key,{
  name,editable:[{key,modifiers:['Shift','Control']}],onDown:()=>{
   if(editing||!sceneOK()||(!visible&&key!=='Digit3'))return false
   action()
   return true
  }})
 bind('Switch between 3D and 2D','Digit3',()=>game.settings.set(id,'enabled',!game.settings.get(id,'enabled')))
 bind('Center on miniature','KeyF',focus)
 bind('Toggle upper floor','KeyU',()=>viewFloor(0))
 for(const [key,direction] of [['ArrowUp',1],['ArrowDown',-1]]){
  game.keybindings.register(id,key,{
   name:direction>0?'View floor above':'View floor below',
   editable:[{key}],precedence:CONST.KEYBINDING_PRECEDENCE.PRIORITY,
   onDown:ctx=>{
    if(editing||!visible&&!switching)return false
    if(!ctx.repeat&&visible)viewFloor(direction)
    return true
   },
   onUp:()=>visible||switching
  })
 }
 bind('Configure miniature','KeyM',async()=>{const {configure}=await import('./models.mjs');configure(selected())})
 bind('3D ruler','KeyD',()=>kit.toggle())
 bind('Preview selected token sight','KeyV',()=>{previewVision();refresh()})
 bind('Room exploration','KeyX',()=>controlRooms(map))
 bind('Export 3D performance report','KeyJ',()=>{
  const a=document.createElement('a')
  a.download='kars-performance.json'
  a.href=URL.createObjectURL(new Blob([JSON.stringify({...v.report(),queries:stats(),routes:walk?.routeStats()},null,2)],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 })
 bind('Retarget or remove committed areas','KeyZ',()=>area.manage())
 bind('Place 3D area','KeyA',()=>area.begin())
 bind('Toggle roof','KeyR',()=>v.toggleRoof())
 bind('Toggle adaptive 3D resolution','KeyB',()=>v.toggleScale())
})
Hooks.once('ready',()=>{if(!supported())return
 nativeFog()
 Object.assign(game.modules.get(recipe.id).api,{terrainHeight,cliff,slope,authoring,geometry,roomAt,portalGraph,zonesAt,performance:()=>({...v?.report(),queries:stats(),routes:walk?.routeStats()}),diagnostics:()=>v?.diagnostics(),version:1,validate:recipe.validate,snapshot:recipe.snapshot,publish:recipe.publish,coordinates:recipe.coordinates,registerAssets:recipe.registerAssets,resolveAsset:recipe.resolveAsset,slots:recipe.slots,example:recipe.landing,spatial,start,stop,refresh,point:id=>v?.point(id),frames:()=>v?.frames(),})
 Object.defineProperty(game.modules.get(recipe.id).api,'visible',{enumerable:true,get:()=>visible})
 if(sceneOK()&&!visible)start()
})
Hooks.on('canvasReady',()=>{
 if(walk?.transfer()&&canvas.scene!==walk.transfer())stop()
 if(game.ready&&sceneOK())start()
})
// In 14.371 ending the fade during CanvasAnimation.terminateAll() can
// enqueue a second scroll after that call has captured its work list.
// Finish just these native text animations before Pixi destroys the layer.
Hooks.on('canvasTearDown',board=>{
 restoreStage()
 if(supported()&&visible&&board?.interface){
  const api=foundry.canvas.animation.CanvasAnimation
  for(const name of Reflect.ownKeys(api.animations)){
   const a=api.getAnimation(name)
   if(a?.context!==board.interface||typeof name!=='symbol')continue
   const text=a.attributes.find(attr=>attr.attribute==='alpha'&&attr.to===0)?.parent
   if(!(text instanceof PIXI.Text)||text.parent?.parent!==board.interface||
      text.parent.zIndex!==CONFIG.Canvas.groups.interface.zIndexScrollingText)continue
   api.terminateAnimation(name)
  }
 }
 if(!walk?.transfer()||walk.transfer()!==board.scene)stop()
})
for(const name of ['refreshToken','createToken','deleteToken','updateToken','controlToken','targetToken','sightRefresh','updateActor','updateItem','createItem','deleteItem','updateCombat','createCombatant','deleteCombat','deleteCombatant'])Hooks.on(name,refresh)

Hooks.on('updateScene',(scene,changes)=>{
 if(visible&&!editing&&scene.id===canvas.scene?.id&&'tokenVision' in changes)coverStage()
 if(scene.id!==canvas.scene?.id||!changes.flags?.[recipe.id])return
 if('fogGeneration' in changes.flags[recipe.id])resetVision()
 if(!sceneOK()){stop()}
 else if(visible||!loaded)start()
})
const authoring={
 stairRim:opening,roofClear,
 async roofFaces(o){return (await import('./roofs.js')).describe(o)},
 async open(scene,data){
  if(!game.user.isGM||!canvas.ready||canvas.scene.id!==scene.id||!canvas.grid.isGridless)throw Error('View a gridless scene as GM first.')
  await (loading??=mount())
  if(canvas.scene.id!==scene.id)throw Error('Scene changed')
  const retain=visible&&loaded?.startsWith(scene.id+':')
  stop();editing=true;root.dataset.editing="1";loaded=null;visible=true;root.hidden=false
  v.sync(new Map(),new Set())
  authoring.preview(data,retain)
 },
 preview(data,retain=true){
  if(!editing)throw Error('No active Build session')
  const issues=recipe.validate(data)
  if(issues.length)throw Error(issues.join(', '))
  map=data
  v.refreshDraft({...map,native:true},retain)
  v.doors(map.doors.map(d=>({...d,tip:d.open?d.swung:d.closed})))
  v.invalidate()
 },
 level:(y,roof)=>{v.floor(v.upstairs(y));v.roof(roof,true)},
 focus:p=>v.focusAt(p),plane:(e,y)=>v.plane(e,y),pick:(e,options)=>v.walkPoint(e,0,options),
 project:p=>v.project(p.x,p.y,p.z),overlay:fn=>v.onOverlay(fn),
 close:async()=>{if(editing){const id=canvas.scene?.id;v.roof(true,false);stop();loaded=id+':draft';await start()}}
}

function signal(kind,details={}){
 if(visible&&!editing&&sceneOK())Hooks.callAll('kars3d'+kind,{sceneId:canvas.scene.id,...details})
}
Hooks.on('targetToken',(user,t,on)=>{if(allowed(t))signal('Target',{userId:user.id,tokenId:t.id,on})})
Hooks.on('moveToken',(doc,move)=>{
 if(!visible||editing||doc.parent!==canvas.scene)return
 if(walk?.transfer()===doc.parent&&move.passed?.waypoints?.length){
  const origin=doc.getCenterPoint({x:0,y:0,elevation:0,width:doc.width,height:doc.height,shape:doc.shape})
  const transform=basis()
  v.flySegment(doc.id,move.passed.waypoints.map(p=>transform.fromBoard(p.x+origin.x,p.y+origin.y,p.elevation)))
 }
 movement(doc,move,basis(),body,refresh)
})
Hooks.on('updateToken',(doc,changes)=>{
 if(canvas.scene!==doc.parent||!visible||editing||!allowed(doc.object))return
 if(['x','y','elevation','level'].some(k=>Object.hasOwn(changes,k)))signal('Move',{tokenId:doc.id,point:body(doc.object)})
})
for(const action of ['create','update','delete'])Hooks.on(action+'Combat',combat=>{
 if(combat.scene?.id===canvas.scene?.id)signal('Combat',{action,combatId:combat.id,round:combat.round,turn:combat.turn})
})
