import {installDeparture} from './departure.mjs'
import {installPreload} from './preload.mjs'
import {environmentProps,prepareProps} from './environment.mjs'
import {modelFor} from './forms.mjs'
import {installModelActions} from './forms-ui.mjs'
import {fogCurtain,preloadFog} from './fog-curtain.mjs'
import {sceneProgress} from './loading.mjs'
import {installBaseShape} from './base-choice.mjs'
import {installGhost,isGhost,setGhost,toggleButton} from './ghost.mjs'
import {sources as fixtureLights,lightControls,syncLights,documents as propLights,linked as linkedLight} from './prop-light.mjs'
import {installFacing,savedHeading,saveAttack} from './facing.mjs'
let lightButtons
import {placeFolder,modelFolder} from './wildcard.mjs'
import {installAppearance} from './appearance.mjs'
import {supportsArea} from './area-spec.mjs'
import {prepare,tagged} from './door-state.mjs'
import {eligibility,activeObservers,readSight} from './eligibility.mjs'
import {coverCache,sameRecipe} from './cover.mjs'
import {rules,registerRules} from './rules.mjs'
import {leavesOnly} from './queries.mjs'
import {tools} from './tools.mjs'
import {visionReady,nativeFog,movement,stats,sightContext,acceptedBy,previewing,previewVision,vision,resetVision,detectedByUser,controlRooms} from './vision.mjs'
import {terrainHeight,cliff,slope} from './terrain.mjs'
import {roofClear} from './roofs.js'
import {opening,railRuns} from './rails.js'
import {geometry,blocksMovement} from './navigation.mjs'
import {draftBands,playElevations,undergroundAt,roomAt,portalGraph,zonesAt,concealed as hiddenDoor} from './rooms.mjs'
let editing=false
import * as recipe from './scene.mjs'
import * as spatial from './spatial.mjs'
import {paint,placeRing} from './ring.mjs'
import {activeEncounter,melee,guides} from './melee.mjs'
import {templates} from './area.mjs'
let kit,area,map,loaded,walk,combatSpace,hints
function basis(){return recipe.coordinates(canvas.dimensions.sceneRect,canvas.grid,map.origin)}
import {playedCenter} from './tracking.mjs'
// One synchronous pass only. Never retain permissions or positions between
// paints, across native hook callbacks, or after an observer change.
let frame
function body(t){
 if(!frame)return readBody(t)
 if(!frame.bodies.has(t))frame.bodies.set(t,readBody(t))
 return frame.bodies.get(t)
}
function readBody(t){
 const center=playedCenter(t)
 const width=t.document.width*canvas.grid.distance
 return {...(frame?.basis??basis()).fromBoard(center.x,center.y,center.elevation),radius:width/2,height:Math.max(t.document.depth||0,t.document.width)*canvas.grid.distance}
}
const supported=()=>game.release?.generation===14
const sceneOK=()=>supported()&&canvas.ready&&canvas.scene.getFlag('kars-3d-support','scene')?.version===1&&canvas.grid.isGridless
let placementGhost
let root,v,down,hover,queued=false,visible=false,loading,pinned,alt=false
const labels=new Map()
const restrictedView=()=>!!rules?.identifiable&&(!game.user.isGM||previewing())
let frameObservers
const observers=()=>frameObservers??activeObservers(canvas.tokens.placeables.filter(t=>native(t)&&!t.document.hidden),previewing())
function access(t){
 if(!frame?.access)return readAccess(t)
 if(!frame.access.has(t))frame.access.set(t,readAccess(t))
 return frame.access.get(t)
}
function readAccess(t){
 if(!native(t)||!detectedByUser(t))return 'none'
 if(!restrictedView())return 'identified'
 if(t.document.hidden)return 'none'
 if(previewing()?t.controlled:t.isOwner)return 'identified'
 return eligibility(t,observers(),acceptedBy,rules)
}
const allowed=t=>access(t)!=='none'
const identified=t=>access(t)==='identified'
function directed(a,b){
 if(!restrictedView()||a===b)return true
 return observers().includes(a)&&acceptedBy(a,b)&&rules.identifiable(a,b)===true
}
const native=t=>!!(t?.actor&&!isGhost(t)&&(game.user.isGM||t.isVisible&&!t.document.hidden)&&(t.isOwner||!rules?.unknown(t)))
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
function pick(e){
 const t=canvas.tokens.get(v.pick(e))
 return !isGhost(t)&&(!restrictedView()||allowed(t))?t:null
}
function hudPoint(id){
 const p=v.point(id)
 return p&&p[0]>=0&&p[0]<=innerWidth&&p[1]>=0&&p[1]<=innerHeight?p:null
}
const restores=new Map()
const gmView=()=>inPlay()&&game.user.isGM&&!previewing()
function restoreMarkers(){
 for(const [t,button] of restores)if(!game.user.isGM||previewing()||!isGhost(t)||canvas.tokens.get(t.id)!==t){
  button.remove();restores.delete(t)
 }
 if(!game.user.isGM||previewing())return
 for(const t of canvas.tokens.placeables)if(isGhost(t)&&!restores.has(t)){
  const btn=document.createElement('button')
  btn.className='kars-restore-token'
  toggleButton(btn,t,false,gmView)
  btn.setAttribute('aria-label','Restore token · '+t.name)
  root.append(btn);restores.set(t,btn)
 }
}
let hoverPointer,hoverView
function clearHover(){
 hover=null;hoverPointer=hoverView=null
 v.highlight(null);v.surface.style.cursor='grab';refresh()
}
function redraw(){
 // Floor changes and camera motion can cover a stationary pointer.
 // Recheck just the hovered miniature when its projection changes.
 if(hover&&hoverPointer){
  const p=v.pawns.get(hover.id)
  const view=p&&[v.floorLimit(),innerWidth,innerHeight,...v.camera.matrixWorld.elements,...p.position.toArray()].join('/')
  if(!p||view!==hoverView&&v.pick(hoverPointer,false,hover.id)!==hover.id)clearHover()
  else hoverView=view
 }
 for(const [t,btn] of restores){
  const p=body(t),[x,y]=v.project(p.x,p.y+p.height*.55,p.z)
  btn.hidden=!game.user.isGM||previewing()||!isGhost(t)||x<0||x>innerWidth||y<0||y>innerHeight
  btn.style.left=x+'px';btn.style.top=y+'px'
 }
 for(const [id,el] of labels){
   const p=(alt||!area?.active&&(id===hover?.id||id===pinned))&&hudPoint(id)
   if(el.hidden===!!p)el.hidden=!p
   if(!el.hidden){
    if(!el.signature)refresh()
    const pawn=v.pawns.get(id),q=pawn.position
    const bottom=v.project(q.x,q.y,-q.z)
    const edge=v.project(q.x+v.miniDiameter(pawn.userData)/2,q.y,-q.z)
    const edgeZ=v.project(q.x,q.y,-q.z+v.miniDiameter(pawn.userData)/2)
    const radius=Math.hypot(edge[0]-bottom[0],edgeZ[0]-bottom[0])
    placeRing(el,p,bottom,radius,id===pinned?v.baseBottom(pawn,bottom[1]):null)
    el.style.zIndex=id===hover?.id?3:id===pinned?2:1
   }
 }
}
// Take native animation samples immediately before the next 3D frame.
// An independent animation-frame callback can run after the camera draw.
function refresh(){
 if(editing||!visible||!sceneOK()||queued)return
 const flush=queued=()=>{
  if(queued!==flush)return
  queued=false
  if(visible&&!editing&&sceneOK())sync()
 }
 if(inPlay()&&!document.hidden)v.syncNextDraw(flush)
 else requestAnimationFrame(flush)
}
const observations=coverCache()
let viewer
function participant(t){
 return !!(t&&canvas.tokens.get(t.id)===t&&t.document.parent===canvas.scene&&!t.document.hidden&&identified(t)&&(!rules||rules.creature(t)))
}
function collect(){
 if(viewer!==game.user){observations.clear();viewer=game.user}
 const bodies=new Map()
 for(const t of canvas.tokens.placeables)if(participant(t))bodies.set(t.id,body(t))
 observations.sync(bodies)
 return bodies
}
function sight(a,b){
 if(!game.user?.isGM||previewing()||!visible||editing||!sceneOK()||viewer!==game.user||
    !a||!b||a===b||!participant(a)||!participant(b)||
    loaded!==canvas.scene.id+':'+canvas.scene.getFlag(recipe.id,'scene').revision)return null
 return readSight(observations,a.id,b.id,body(a),body(b),5)
}
function cover(a,b){return requestCover(a,b,collect)}
function requestCover(a,b,snapshot){
 if(!visible||editing||!sceneOK()||!a||!b||a===b||!participant(a)||!participant(b))return null
 if(!directed(a,b))return null
 if(!game.user.isGM&&(!a.isOwner||!a.actor.isOwner))return null
 if(loaded!==canvas.scene.id+':'+canvas.scene.getFlag(recipe.id,'scene').revision)return null
 const bodies=snapshot(),from=bodies.get(a.id),to=bodies.get(b.id)
 if(!from||!to)return null
 const {record,count,restricted}=sightContext(a,b,from,to)
 if((restricted||!game.user.isGM&&map.rooms?.some(r=>!r.orphan))&&!record?.sees)return null
 return observations.get(a.id,b.id,walk.geometry().clear,record,count,id=>{
  const other=canvas.tokens.get(id)
  if(!directed(a,other))return false
  if(!restricted)return true
  return sightContext(a,other,from,bodies.get(id)).record?.sees
 })
}
function reverseSight(a,b){
 const from=body(a),to=body(b)
 const {record,count}=sightContext(a,b,from,to)
 return observations.view(a.id,b.id,walk.geometry().clear,record,count).sees
}
function perspective(a,b,snapshot){
 const record=requestCover(a,b,snapshot)
 if(!record)return null
 const advice=rules?.coverAdvice?.(a,b,record)
 const reverse=(!restrictedView()||!previewing())&&(game.user.isGM||a.isOwner&&b.isOwner)
 const state=rules?.state(b,record.sees,a)??(record.sees?'':'Unseen')
 const flank=rules?.flanking(a,b)
 const rulingCover=b.document.getFlag(recipe.id,'cover')?.[a.id]
 return {record,advice,rulingCover,cover:advice?.grade??rulingCover??record.cover,state,flank,reverse:reverse?reverseSight(b,a):null,ruling:b.document.getFlag(recipe.id,'flank')?.[a.id]}
}
let seenDoors=''
function hiddenOpenings(){
 if(game.user.isGM||!map.doors.some(d=>d.secret))return []
 const eyes=canvas.tokens.placeables.filter(t=>native(t)&&t.isOwner).map(body)
 return map.doors.filter(d=>hiddenDoor(map,d,eyes,game.user.id)).map(d=>d.opening)
}
function sync(){
 if(editing)return
 const previous=frame,priorObservers=frameObservers
 frame={basis:basis(),bodies:new Map()}
 frameObservers=null
 try{
  if(restrictedView())frameObservers=observers()
  paintScene()
 }finally{frame=previous;frameObservers=priorObservers}
}
function paintScene(){
 if(!game.user.isGM&&hiddenOpenings().join(',')!==seenDoors){loaded=canvas.scene.id+':visibility';start();return}
 vision({map,v,native,body,clear:walk.clear,refresh,changed:()=>observations.clear()})
 frame.access=new Map()
 if(restrictedView()){
  for(const t of [...game.user.targets])if(!allowed(t))t.setTarget(false,{releaseOthers:false})
  if(hover&&!allowed(hover)){hover=null;v.highlight(null);v.surface.style.cursor='grab'}
 }
 let frameBodies
 const snapshot=()=>frameBodies??=collect()
 if(observations.stats().entries)snapshot()
 area.prune()
 const a=selected(), b=target(),list=new Map()
 restoreMarkers()
 combatSpace.update(canvas.tokens.placeables.filter(t=>!isGhost(t)))
 const sel=new Set(controlled().map(t=>t.id))
 for(const t of canvas.tokens.placeables.filter(allowed)){
  const id=t.id,team=t.document.disposition===CONST.TOKEN_DISPOSITIONS.FRIENDLY?0:t.document.disposition===CONST.TOKEN_DISPOSITIONS.HOSTILE?2:1
  const shape=body(t)
  if(!identified(t)){
   list.set(id,{team:3,ghost:true,diameter:3,height:1,point:shape})
   labels.get(id)?.remove();labels.delete(id)
   continue
  }
  const model=modelFor(t.document)
  const heading=savedHeading(t.document)
  let reached=false
  if(heading&&!heading.attack){
   const center=t.document.getCenterPoint(t.document._source)
   const end=(frame?.basis??basis()).fromBoard(center.x,center.y,shape.y)
   reached=Math.abs(end.x-shape.x)+Math.abs(end.z-shape.z)<.001
  }
  list.set(id,{team,small:recipe.smallFigure(t,game.system.id),fade:!game.user.isGM&&!t.isOwner,ghost:t.document.hidden,rotation:t.document.rotation,heading,reached,model,pose:rules?.condition(t,"prone")?"prone":t.inCombat?"combat":"idle",diameter:shape.radius*2,height:shape.height,point:shape})
  if(!labels.has(id)){
   const el=document.createElement('div')
   el.className='pawn-label';root.append(el);labels.set(id,el)
  }
  const el=labels.get(id),isTarget=game.user.targets.has(t)
  if(id===pinned&&!t.isOwner)pinned=null
  const bits=Number(sel.has(id))+2*Number(isTarget)+4*Number(id===pinned)
  if(el.karsFlags!==bits){
   el.classList.toggle('selected',sel.has(id));el.classList.toggle('targeted',isTarget)
   el.classList.toggle('pinned',id===pinned);el.karsFlags=bits
  }
  if((id===pinned||id===hover?.id||alt)&&(!area?.active||alt)&&hudPoint(id))paint(el,t,a,body,id===pinned,perspective(a,t,snapshot),game.user.isGM&&!previewing()?gmView:null)
  else if(el.signature){el.replaceChildren();el.signature=null}
 }
 for(const [id,el] of labels)if(!list.has(id)){el.remove();labels.delete(id)}
 v.sync(list,sel)
 for(const [id,pawn] of v.pawns){
  const targeted=game.user.targets.has(canvas.tokens.get(id)),ring=pawn.children[3]
  ring.visible=sel.has(id)
  v.outline(id,v.outlineColor(list.get(id)?.team,targeted,area.hits.has(id)))
 }
 walk?.update()
 hints.update(a,hover,walk.active(),walk.geometry())
 v.observe(a?.id)
 const turn=activeEncounter()?.combatant?.token?.id
 v.turn(turn&&restrictedView()&&!identified(canvas.tokens.get(turn))?null:turn)
 v.teamBases(alt||!!activeEncounter(),hover?.id)
 redraw()
 releaseAfterPaint()
}
// A 3D floor is a local cutaway. Native token membership is independent.
function levelAt(y,doc){
 return doc?._source?.level??canvas.level.id
}
function viewFloor(direction){
 if(walk.active())return
 const ys=playElevations(map)
 const i=ys.findLastIndex(y=>y<v.floorLimit())
 const y=ys[direction?i+direction:(i+1)%ys.length]
 if(y==null)return
 if(hover)clearHover()
 v.follow(null);v.floorAt(y);refresh()
}
function focus(){
 const t=selected()??canvas.tokens.placeables.find(t=>allowed(t)&&t.isOwner)
 if(t){v.floorAt(t.document.elevation);v.follow(t.id)}
}
function openSheet(t){
 if(!identified(t)||t.document.isSecret||!t.actor.testUserPermission(game.user,'LIMITED'))return
 const sheet=t.actor.sheet
 if(sheet?.rendered){
  // Linked tokens can share an already-open native actor sheet. An explicit
  // double-click must update that sheet's token context before area placement.
  // ApplicationV1 recursively merges render options. Replace its public
  // token reference directly so it never merges two live TokenDocuments.
  if(sheet.token!==t.document&&sheet.options&&Object.hasOwn(sheet.options,'token')&&
     sheet.options.token===sheet.token&&!Object.isFrozen(sheet.options)){
   sheet.options.token=t.document
   sheet.render(true)
  }
  sheet.maximize();sheet.bringToFront()
 }
 else sheet?.render(true,{token:t.document})
}
async function mount(){
 const css=document.createElement('link')
 css.rel='stylesheet'
 css.href=new URL('./table.css',import.meta.url).href
 const styled=new Promise((resolve,reject)=>{
  css.onload=resolve
  css.onerror=()=>reject(Error('3D styles unavailable'))
 })
 document.head.append(css)
 const board=document.querySelector('canvas#board')
 if(!board)throw Error('Foundry board unavailable')
 root=document.createElement('div');root.id='kars3d'
 root.hidden=true
 // The native token HUD is above the board. Keep it behind the opaque 3D root.
 root.style.zIndex='calc(var(--z-index-canvas, 0) + 1)'
 root.inert=!!curtain
 board.after(root)

 const version=encodeURIComponent(game.modules.get(recipe.id).version)
 ;[v]=await Promise.all([import('./view.js?v='+version),styled])
 const playing=t=>identified(t)&&!t.document.hidden
 hints=guides({v,body,allowed:playing})
 combatSpace=melee({body,allowed:playing,clear:(a,b)=>walk.clear(a,b)})
 walk=(await import('./walk.mjs')).walking({root,v,doorPlay:()=>visible&&!editing&&!area?.active&&!previewing(),selected,allowed:playing,body,basis,levelAt,refresh})
 area=templates({unrestricted:()=>game.user.isGM&&!previewing(),root,v,basis,play:inPlay,body,allowed:playing,targetable:t=>allowed(t)&&!t.document.hidden,selected,walk,refresh})
 kit=tools({v,root,body,pick,basis,levelAt,getMap:()=>map,walk,area,allowed,canDrag:t=>inPlay()&&!previewing()&&identified(t)})
 for(const event of ['drop','pointermove','pointerdown','pointerup','dblclick']){
  root.addEventListener(event,e=>{
   if(!editing||e.button===1||e.buttons===4)return
   if(e.type==='pointermove'&&e.buttons===0||e.type!=='pointermove')Hooks.callAll('kars3dInput',e)
   e.stopPropagation()
  },true)
 }
 if(game.user.isGM){
  const {placement}=await import('./placement.mjs')
  placementGhost=placement(v,()=>inPlay()&&!previewing(),basis,levelAt)
 }
 v.surface.addEventListener('dragover',e=>{if(visible)e.preventDefault()})
 v.surface.addEventListener('drop',async e=>{
  if(!visible||!sceneOK())return
  e.preventDefault()
  e.stopPropagation()
  const data=foundry.applications.ux.TextEditor.implementation.getDragEventData(e)
  const choice=placementGhost?.take(data)
  if(data.type==='Item'&&rules?.dropItem){
   // Use only the pawn under this drop. A native canvas drop would
   // re-pick from a different projection and can target another actor.
   const t=canvas.tokens.get(v.pick(e,true)),actor=t?.actor,scene=canvas.scene,serial=epoch,provider=rules
   const valid=()=>!!(actor&&serial===epoch&&provider===rules&&inPlay()&&!previewing()&&
    canvas.scene===scene&&canvas.tokens.get(t.id)===t&&t.document.parent===scene&&
    t.actor===actor&&actor.isOwner&&t.isOwner&&playing(t)&&v.point(t.id))
   if(!valid())return
   try{
    if(await provider.dropItem(t,data,{altKey:e.altKey,shiftKey:e.shiftKey},valid)===true&&valid())refresh()
   }catch(err){console.error('Kars item drop',err);ui.notifications.error('Foundry could not apply the item.')}
   return
  }
  if(data.type!=='Actor')return
  const dest=v.walkPoint(e,0)
  if(!dest)return ui.notifications.warn('Drop the actor on a floor, stair or the ground.')
  if(levelAt(dest.y)!==canvas.level.id)return ui.notifications.warn('View the destination floor with Up or Down before dropping.')
  Object.assign(data,basis().toBoard(dest))
  try{
   if(Hooks.call('dropCanvasData',canvas,data,e)===false)return
   const scene=canvas.scene,serial=epoch
   if(await placeFolder(e,data,()=>epoch===serial&&inPlay()&&canvas.scene===scene,choice))return
   if(epoch!==serial||canvas.scene!==scene)return
   // Delegate creation, ownership, compendium import, token dimensions,
   // synthetic actors, hidden state and centering to Foundry 14.
   await canvas.tokens._onDropActorData(e,data)
   refresh()
  }catch(err){console.error('Kars actor drop',err);ui.notifications.error('Foundry could not place the actor. Check permissions and the compendium entry.')}
 })
 lightButtons=lightControls({root,v,play:()=>inPlay()&&!previewing(),scene:()=>canvas.scene,points:v.lightPoints,project:v.projectLight})
 v.onOverlay(()=>{if(!editing&&visible)redraw();lightButtons.draw()})
 v.surface.addEventListener('webglcontextlost',()=>{if(visible){protect(canvas.scene);stop(true);recovery()}})
 // Native placement owns the entire gesture even when core confirms it
 // on pointerdown and clears its context before pointerup.
 const placing=()=>!!(canvas.regions?._placementContext||canvas.tokens?._placementContext)
 let placementPress=false
 v.surface.addEventListener('pointerdown',e=>{
  placementPress=placing()
  down=placementPress?null:e
 },true)
 v.surface.addEventListener('pointermove',e=>{if(!e.buttons){if(area.move(e))return;walk.move(e);const t=pick(e);hoverPointer=t?{clientX:e.clientX,clientY:e.clientY}:null;if(hover!==t){hoverView=null;hover=t;refresh()}v.highlight(t?.id);v.surface.style.cursor=t?'pointer':'grab'}})
 v.surface.addEventListener('pointerleave',clearHover)
 v.surface.addEventListener('contextmenu',e=>e.preventDefault())
 v.surface.addEventListener('pointerup',e=>{
  if(placing()||!down||Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>5)return
  down=null
  const t=pick(e)
  if(pinned&&pinned!==t?.id){pinned=null;refresh()}
  // Regions Select remains available on empty ground. Clicking an owned
  // miniature explicitly returns to Tokens, without interrupting drawing.
  const resumeTokens=e.button===0&&inPlay()&&!area.active&&!walk.active()&&
   canvas.regions?.active&&ui.controls.tool?.name==='select'&&playing(t)&&t.isOwner
  if(resumeTokens)canvas.tokens.activate({tool:'select'})
  if((!resumeTokens&&area.click(e))||walk.click(e,t))return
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
 v.surface.addEventListener('dblclick',e=>{if(e.button===0&&!placementPress&&!placing()&&!area.active)openSheet(pick(e))})
 window.addEventListener('keydown',e=>{
   if(curtain||!visible||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return
   if(e.key==='Alt'){alt=true;refresh()}

 })
 const release=()=>{alt=false;refresh()}
 window.addEventListener('keyup',e=>{if(e.key==='Alt')release()})
 window.addEventListener('blur',release)
}
// Keep the PIXI ticker, transforms, hooks and native animations running.
// Native sight needs the stage in Play. Local GM editing uses the draft
// alone. Restore the stage before leaving Build or changing scenes.
let coveredStage
function restoreStage(){
 if(coveredStage&&!coveredStage.destroyed)coveredStage.renderable=true
 coveredStage=null
}
function coverStage(){
 const stage=canvas.stage
 // Only extend Play to individual exploration. Shared or unknown modes keep native drawing.
 const individual=canvas.scene.fog?.mode===CONST.FOG_EXPLORATION_MODES.INDIVIDUAL
 const visionSkip=!editing&&individual&&game.settings.get(recipe.id,'skipVisionBoard')
 const skip=game.settings.get(recipe.id,'skipBoard')&&(!canvas.scene.tokenVision||editing&&game.user.isGM||visionSkip)
 if(coveredStage!==stage||!skip)restoreStage()
 if(!coveredStage&&stage?.renderable&&skip){
  coveredStage=stage
  stage.renderable=false
 }
}

// Gate the compositor, not just the PIXI stage. canvasInit precedes the
// first native draw. A callback from the actual masked render releases it.
let takeDeparture,curtain,epoch=0
let wasPlaying=false
const inPlay=()=>!!(visible&&!editing&&!curtain&&!root?.hidden&&sceneOK())
function announcePlay(){
 const now=inPlay()
 if(wasPlaying!==now){wasPlaying=now;Hooks.callAll('kars3dPlay',now);ui.controls?.render({reset:true})}
}
function uncover(completed=false){
 if(!curtain)return
 v?.cancelPaint()
 if(completed)curtain.progress?.finish();else curtain.progress?.cancel()
 curtain.resolve?.(completed)
 curtain.fade?.cancel()
 curtain.fog?.dispose()
 if(root)root.inert=false
 curtain.element.remove()
 curtain=null
 queueMicrotask(announcePlay)
}
function recovery(){
 if(!curtain)return
 curtain.interrupted=true
 curtain.progress?.cancel()
 curtain.fog?.dispose();curtain.fog=null
 curtain.element.style.background='black'
 if(curtain.element.childElementCount)return
 const note=document.createElement('span')
 note.textContent='3D scene loading was interrupted.'
 curtain.element.append(note)
 for(const [title,url] of [['Reload',location.href],['Return to join',foundry.utils.getRoute('join')]]){
  const a=document.createElement('a');a.textContent=title;a.href=url
  a.style.cssText='color:white;text-decoration:underline;padding:1rem'
  curtain.element.append(a)
 }
}
function protect(scene,quick=false,incoming){
 // Keep the existing board visible only across the same GM's local mode swap.
 quick=!!(quick&&game.user.isGM&&!previewing()&&scene===canvas.scene&&!curtain&&loaded?.startsWith(scene.id+':'))
 uncover()
 const element=incoming?.element??document.createElement('div')
 element.id='kars-loading'
 element.style.cssText='position:fixed;inset:0;z-index:calc(var(--z-index-canvas, 0) + 2);background:black;color:white;display:flex;align-items:center;justify-content:center'
 if(quick)element.style.background='transparent'
 element.setAttribute('aria-label','Loading protected 3D scene')
 // Absorb board gestures throughout the fade. Native UI lives above this layer.
 if(root)root.inert=true
 for(const type of ['pointerdown','pointerup','click','dblclick','wheel','contextmenu','dragover','drop']){
  element.addEventListener(type,e=>{
   e.stopPropagation()
   if(e.target===element||type==='drop'||type==='dragover')e.preventDefault()
  },{passive:false})
 }
 document.body.append(element)
 curtain={scene,element,quick,progress:quick?null:sceneProgress()}
 if(incoming)curtain.fog=incoming.fog
 else styleCurtain(game.settings.get(recipe.id,'shaderStyle'))
}
function styleCurtain(style){
 // Keep the protection ticket and its paint/vision gates intact. Never
 // re-cover a reveal in flight or replace the interruption controls.
 if(!curtain||curtain.quick||curtain.fade||curtain.interrupted)return
 if(style==='grim'){
  if(curtain.fog)return
  try{curtain.fog=fogCurtain(curtain.element)}catch{curtain.element.replaceChildren()}
 }else if(curtain.fog){
  curtain.fog.dispose();curtain.fog=null
 }
}
function releaseAfterPaint(){
 if(!curtain||curtain.scene!==canvas.scene)return
 if(curtain.fade){
  if(editing||v.populated())return
  protect(canvas.scene)
 }
 if(!editing&&!visionReady())return
 const ticket=curtain,serial=epoch
 ticket.progress?.watch(v.populationProgress)
 v.afterPaint(()=>{
  if(curtain!==ticket||ticket.fade||epoch!==serial||canvas.scene!==ticket.scene||
     !canvas.ready||!visible||root.hidden||!editing&&!visionReady()||v.surface.getContext('webgl2').isContextLost())return
  if(!editing&&queued)return // queued sync will re-arm on current permissions
  if(!editing&&!ticket.quick)v.releasePrograms()
  if(!ticket.fog)ticket.element.replaceChildren()
  ticket.progress?.finish()
  if(ticket.quick||matchMedia('(prefers-reduced-motion: reduce)').matches)return uncover(true)
  // No pixels are exposed until the current vision and render ticket passes.
  const fade=ticket.fade=ticket.fog?.disperse()??ticket.element.animate([{opacity:1},{opacity:0}],{duration:1000,easing:'ease-in-out',fill:'forwards'})
  fade.onfinish=()=>{
   if(curtain!==ticket||ticket.fade!==fade)return
   if(epoch===serial&&canvas.scene===ticket.scene&&canvas.ready&&visible&&!root.hidden)uncover(true)
   else{protect(canvas.scene);recovery()}
  }
 },ticket.quick)
}
// Foundry has chosen the joining scene, but its native board and token
// visibility may not exist yet. Prepare only published static geometry.
// The normal start path still owns tokens, doors, sight and presentation.
let primed
async function primeJoin(scene,serial){
 try{
  await Promise.all([loading??=mount(),prepareProps(scene.getFlag(recipe.id,'scene'))])
  if(serial!==epoch||visible||editing||canvas.ready||canvas.scene!==scene||!root.hidden||
     !game.settings.get(recipe.id,'enabled')||v.surface.getContext('webgl2').isContextLost())return
  const data=recipe.snapshot(scene)
  if(!data||!game.user.isGM&&data.doors.some(d=>d.secret))return
  const key=JSON.stringify(data)
  v.refreshDraft({...data,native:true,storeys:playElevations(data).slice(1)},false)
  v.primeScene()
  primed={scene,serial,key}
 }catch(error){console.warn('KARS | Scene warm-up skipped',error)}
}
function finishPrime(){
 const prior=primed
 primed=null
 v?.endPrime()
 return prior
}
async function start(fromBuilder=false){if(editing)return
 if(!sceneOK())return
 if(!game.settings.get(recipe.id,'enabled'))return
 const serial=epoch
 if(!visible&&!curtain)protect(canvas.scene,fromBuilder===true)
 try{
  await Promise.all([loading??=mount(),prepareProps(canvas.scene.getFlag(recipe.id,'scene'))])
  if(serial!==epoch||editing||!sceneOK()||!game.settings.get(recipe.id,'enabled'))return
  const warm=finishPrime()
  const key=canvas.scene.id+':'+canvas.scene.getFlag(recipe.id,'scene').revision
  const wasLoaded=loaded?.split(":")[0]===canvas.scene.id
  if(key!==loaded){
     const prior=wasLoaded?map:null
     map=recipe.snapshot(canvas.scene)
     if(loaded===canvas.scene.id+':visibility'||!sameRecipe(prior,map))observations.clear()
    const concealed=hiddenOpenings()
    // A matching recipe can still be a Build preview. Those edit meshes
    // deliberately have no Play blocker groups, even after publishing.
    const dynamic=loaded!==canvas.scene.id+':draft'&&prior&&leavesOnly(prior,map)&&seenDoors===concealed.join(',')
    if(!dynamic||loaded===canvas.scene.id+':edited')resetVision(!wasLoaded)
    seenDoors=concealed.join(',')
    const objects=concealed.length?map.objects.map(o=>o.openings?{...o,openings:o.openings.filter(op=>!concealed.includes(op.id))}:o):map.objects
    const reuse=warm?.scene===canvas.scene&&warm.serial===epoch&&!concealed.length&&
      !v.surface.getContext('webgl2').isContextLost()&&warm.key===JSON.stringify(map)
    if(!dynamic&&!reuse)v.refreshDraft({...map,objects,native:true,storeys:playElevations(map).slice(1)},loaded?.split(':')[0]===canvas.scene.id)
    v.doors(map.doors.filter(d=>!concealed.includes(d.opening)).map(d=>({...d,tip:d.open?d.swung:d.closed})))
    v.teamBases(true)
    hints.clear();walk.load(map,dynamic)
    loaded=key
    const signalled=new Set()
    if(prior)for(const d of map.doors){
     const old=prior.doors.find(o=>o.id===d.id)
     const key=d.double&&d.opening||d.id
     if(old&&old.open!==d.open&&!concealed.includes(d.opening)&&!signalled.has(key)){signalled.add(key);signal('Door',{doorId:d.id,open:d.open})}
    }
    Hooks.callAll('kars3dReady',{sceneId:canvas.scene.id,revision:map.revision})
  }
  v.prepareWeather(map)
   if(!wasLoaded)v.floorAt(0)
  visible=true;root.hidden=false;coverStage();queueMicrotask(announcePlay)
  refreshLights()
  prepareDoors()
  // The completed scene draw compiles the final materials. An independent
  // compileAsync poll can outlive the scene and access disposed programs.
  sync()
  if(!wasLoaded){
    const own=canvas.tokens.placeables.find(t=>allowed(t)&&t.isOwner&&(!rules||rules.character(t)))
    if(own){v.floorAt(own.document.elevation);v.center(own.id)}
  }
  v.invalidate()
 }catch(e){if(serial!==epoch)return;protect(canvas.scene);stop(true);recovery();console.error('KARS',e)}
}
function stop(keepShield=false,returning=false){
 queued=false
 finishPrime()
 if(!returning)v?.dropParked()
 if(!returning){v?.releasePrograms();v?.releaseWeather()}
 placementGhost?.clear()
 lightButtons?.clear()
 for(const btn of restores.values())btn.remove()
 restores.clear()
 if(!returning&&v&&(editing||v.diagnostics().propLighting.props)){
  v.releaseProps()
  if(loaded)loaded=loaded.split(':')[0]+':draft'
 }
 if(!keepShield){++epoch;uncover()}
 restoreStage();if(editing){v?.ghost(null);v?.roof(true,false)};editing=false;if(root)delete root.dataset.editing;
 v?.releaseFlight();kit?.reset();walk?.dispose(returning);resetVision();v?.exploration(null);area?.reset();hints?.clear();combatSpace?.update([]);v?.releaseCamera();v?.turn(null);observations.clear();visible=false;hover=pinned=null;alt=false;walk?.cancel()
 if(root)root.hidden=true
 announcePlay()
}
// The core setting redraws an already-ready canvas. Apply it during
// initialization only, when the next scene is known but not yet drawn.
// An explicitly stored value, even Foundry's own default, always wins.
Hooks.on('canvasInit',board=>{
 ++epoch
 if(supported()&&board.scene?.grid.isGridless&&board.scene.getFlag(recipe.id,'scene')?.version===1&&game.settings.get(recipe.id,'enabled')){
  const incoming=game.settings.get(recipe.id,'shaderStyle')==='grim'?takeDeparture?.():null
  if(incoming||walk?.transfer()!==board.scene||curtain)protect(board.scene,false,incoming)
  if(!loading&&!visible&&!editing&&!board.ready)primeJoin(board.scene,epoch)
 }else uncover()
 if(!supported()||board.ready||editing||!board.scene?.grid.isGridless||
    board.scene.getFlag(recipe.id,'scene')?.version!==1||!game.settings.get(recipe.id,'enabled'))return
 try{
  const settings=game.settings,option=settings.settings.get('core.maxFPS')
  if(option?.scope!=='client'||settings.storage.get('client')?.getItem(option.id)!==null)return
  settings.set('core','maxFPS',30).catch(err=>console.warn('Kars 3D could not set the initial frame cap',err))
 }catch(err){console.warn('Kars 3D could not read the native frame preference',err)}
})
Hooks.on('getSceneControlButtons',controls=>{
 if(!inPlay())return
 for(const key of ['tokens','regions']){
  const tools=controls[key]?.tools
  if(tools)tools.karsAreas={name:'karsAreas',title:'Manage Areas',button:true,order:99,
    icon:'fa-solid fa-layer-group kars-manage-areas',onChange:()=>{if(inPlay())area.manage()}}
 }
})
Hooks.once('init',()=>{
 game.modules.get(recipe.id).api={version:1,registerRules,environmentProps}
 const id=recipe.id
 installBaseShape(id,refresh)
 for(const [key,name,value,range] of [
  ['aa','3D antialiasing (reload)',true],['shadows','3D shadows',true],
  ['fogSoftness','3D fog softness (ft)',2.5,{min:0,max:5,step:.5}],
  ['resolution','3D resolution (%)',100,{min:40,max:100,step:5}],
  ['distance','3D draw distance (ft)',900,{min:160,max:1500,step:20}],
  ['fps','3D FPS cap',30,{min:15,max:60,step:5}]
 ])game.settings.register(id,key,{name,scope:'client',config:true,type:typeof value==='boolean'?Boolean:Number,default:value,...(range?{range}:{}),requiresReload:key==='aa',onChange:()=>key==='fogSoftness'?v?.updateFog():v?.quality()})
 game.settings.register(id,'tokenShadows',{name:'3D token shadows',hint:'Simple adds a soft shadow beneath each token. Dynamic casts shadows from the miniature. Both require 3D shadows.',scope:'client',config:true,type:String,choices:{simple:'Simple',dynamic:'Dynamic'},default:'simple',onChange:()=>v?.quality()})
 game.settings.register(id,'shaderStyle',{name:'3D shader style',hint:'Choose the lighting and materials for all 3D scenes in this world. Core preserves the original look. Grim adds cooler shadows, warm firelight and atmospheric depth.',scope:'world',config:true,restricted:true,type:String,choices:{core:'Core',grim:'Grim'},default:'core',onChange:style=>{if(style==='grim'&&game.settings.get(id,'enabled'))preloadFog();styleCurtain(style);v?.invalidate()}})
 game.settings.register(id,'vignette',{name:'3D camera vignette (%)',hint:'Darken the corners of the 3D scene on this client. Set to 0 to turn it off. The center and interface stay unchanged.',scope:'client',config:true,type:Number,default:8,range:{min:0,max:20,step:1},onChange:value=>v?.vignette(value)})
 game.settings.register(id,'adaptive',{name:'Adaptive 3D resolution',hint:'Limit the 3D buffer before applying 3D resolution (%). At 16:9 the limits are 1920 × 1080 at rest and about 1066 × 600 in motion. Turn off to use the selected percentage of the viewport at all times.',scope:'client',type:Boolean,default:true,config:true,onChange:()=>v?.quality()})
 game.settings.register(id,'movementSpeed',{name:'Token Movement Animation Speed',hint:'Feet per second for new 3D movement. Does not change rules or action costs.',scope:'world',config:true,type:new foundry.data.fields.NumberField({nullable:false,min:5,max:100,step:5}),default:20})
 game.settings.register(id,'coverage',{name:'Minimum 3D area coverage (%)',type:Number,default:25,range:{min:1,max:100,step:1},scope:'world',config:true})
 game.settings.register(id,'tolerance',{name:'3D melee tolerance (ft)',type:Number,default:.25,range:{min:0,max:2,step:.05},scope:'world',config:true,onChange:refresh})
 game.settings.register(id,'skipBoard',{name:'Skip covered 2D drawing in 3D',scope:'client',type:Boolean,default:true,config:true,onChange:()=>{if(visible)coverStage()}})
 game.settings.register(id,'skipVisionBoard',{
  name:'Also skip 2D drawing with token vision',scope:'client',type:Boolean,default:false,config:true,
  hint:'Requires “Skip covered 2D drawing in 3D”. Applies to individual fog in 3D Play. Leave off if another module needs the live 2D image.',
  onChange:()=>{if(visible)coverStage()}
 })
 game.settings.register(id,'enabled',{name:'Use 3D on Kars scenes',scope:'client',type:Boolean,default:true,config:true,onChange:on=>{if(on){if(game.settings.get(id,'shaderStyle')==='grim')preloadFog();start()}else stop()}})
 if(supported()&&game.settings.get(id,'enabled')&&game.settings.get(id,'shaderStyle')==='grim')preloadFog()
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
  onDown:ctx=>{if(curtain||editing||!visible)return false;aim(hover,ctx.isShift);return true}
 })
 for(const key of ['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyF','KeyO']){
  game.keybindings.register(id,'camera'+key,{
   name:({KeyF:'Follow token',KeyO:'Tactical view',KeyQ:'Rotate left',KeyE:'Rotate right',KeyA:'Pan left',KeyW:'Pan forward',KeyS:'Pan backward',KeyD:'Pan right'})[key],
   editable:[{key}],precedence:CONST.KEYBINDING_PRECEDENCE.PRIORITY,
   // Match core movement on held keys and Shift, including while the scene loads.
   ...(['KeyW','KeyA','KeyS','KeyD'].includes(key)?{repeat:true,reservedModifiers:['Shift']}:{}),
   onDown:()=>{if(curtain)return true;if(!visible)return false;if(key==='KeyF')focus();else if(key==='KeyO')v.tactical();else v.key(key,true);return true},
   onUp:()=>{v?.key(key,false);return visible||!!curtain}
  })
 }
 const bind=(name,key,action)=>game.keybindings.register(id,key,{
  name,editable:[{key,modifiers:['Shift','Control']}],onDown:()=>{
   if(editing||!sceneOK()||((curtain||!visible)&&key!=='Digit3'))return false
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
    if(curtain||editing||!visible)return false
    if(!ctx.repeat&&visible)viewFloor(direction)
    return true
   },
   onUp:()=>visible
  })
 }
 bind('Configure miniature','KeyM',async()=>{const {configure}=await import('./models.mjs');configure(selected())})
 bind('3D ruler','KeyD',()=>kit.toggle())
 bind('Preview selected token sight','KeyV',()=>{observations.clear();previewVision();Hooks.callAll('kars3dVisionMode');refresh()})
 bind('Room exploration','KeyX',()=>controlRooms(map))
 bind('Export 3D performance report','KeyJ',()=>{
  const a=document.createElement('a')
  a.download='kars-performance.json'
  a.href=URL.createObjectURL(new Blob([JSON.stringify({...v.report(),queries:stats(),cover:observations.stats(),routes:walk?.routeStats()},null,2)],{type:'application/json'}))
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 })
 bind('Retarget or remove committed areas','KeyZ',()=>area.manage())
 bind('Place 3D area','KeyA',()=>area.begin())
 bind('Toggle roof','KeyR',()=>v.toggleRoof())
 bind('Toggle adaptive 3D resolution','KeyB',()=>v.toggleScale())
})
Hooks.once('ready',()=>{if(!supported())return
 nativeFog()
 installPreload(game.scenes)
 takeDeparture=installDeparture(globalThis.canvas,()=>inPlay()&&game.settings.get(recipe.id,'shaderStyle')==='grim',board=>{
  if(!curtain||board.ready)return
  // Foundry 14 hides the board and skips canvasInit for a blank draw.
  // If a scene remains assigned, keep it covered until a successful retry.
  if(!board.scene)stop()
  else recovery()
 })
 Object.assign(game.modules.get(recipe.id).api,{terrainHeight,cliff,slope,authoring,geometry,undergroundAt,roomAt,portalGraph,zonesAt,cover,sight,performance:()=>({...v?.report(),queries:stats(),cover:observations.stats(),routes:walk?.routeStats()}),diagnostics:()=>v?.diagnostics(),version:1,validate:recipe.validate,snapshot:recipe.snapshot,propLights:1,publish:recipe.publish,coordinates:recipe.coordinates,registerAssets:recipe.registerAssets,resolveAsset:recipe.resolveAsset,slots:recipe.slots,example:recipe.landing,spatial,start,stop,refresh,point:id=>v?.point(id),frames:()=>v?.frames(),})
 const api=game.modules.get(recipe.id).api
 Object.defineProperty(api,'playing',{enumerable:true,get:inPlay})
 api.isGhost=isGhost
 api.setGhost=(t,on)=>gmView()?setGhost(t,on):false
 api.supportsArea=supportsArea
 api.faceTarget=(a,b)=>{
  const accepted=!!(inPlay()&&!previewing()&&a!==b&&
  loaded===canvas.scene.id+':'+canvas.scene.getFlag(recipe.id,'scene').revision&&
  participant(a)&&participant(b)&&!a.animationContexts?.has(a.movementAnimationName)&&v.landed(a.id)&&v.faceTarget(a.id,b.id))
  if(accepted){
   const p=v.pawns.get(a.id).position,q=v.pawns.get(b.id).position
   saveAttack(a.document,Math.atan2(q.x-p.x,q.z-p.z))
  }
  return accepted
 }
 api.beginArea=(t,spec,validate)=>inPlay()&&area?.beginArea(t,spec,validate)===true
 Object.defineProperty(game.modules.get(recipe.id).api,'visible',{enumerable:true,get:()=>visible})
 if(sceneOK()&&!visible)start()
})
Hooks.on('canvasReady',()=>{
 if(walk?.transfer()&&canvas.scene!==walk.transfer())stop(true)
 if(game.ready&&sceneOK())start()
})
// In 14.371 ending the fade during CanvasAnimation.terminateAll() can
// enqueue a second scroll after that call has captured its work list.
// Finish just these native text animations before Pixi destroys the layer.
Hooks.on('canvasTearDown',board=>{
 ++epoch
 if((visible||curtain)&&(!walk?.transfer()||curtain))protect(board.scene)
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
 if(!walk?.transfer()||walk.transfer()!==board.scene)stop(true)
})
for(const name of ['refreshToken','createToken','deleteToken','updateToken','controlToken','targetToken','sightRefresh','createActiveEffect','updateActiveEffect','deleteActiveEffect','updateWorldTime','updateActor','updateItem','createItem','deleteItem','createCombat','updateCombat','renderCombatTracker','updateCombatant','createCombatant','deleteCombat','deleteCombatant'])Hooks.on(name,refresh)

function prepareDoors(){
 const scene=canvas.scene
 if(map?.linkedLights===true&&visible&&!editing&&sceneOK()&&game.user.isGM){
  syncLights(scene,map,basis().toBoard)?.catch(e=>console.error('Light sync',e))
 }
 prepare(scene,()=>visible&&!editing&&sceneOK()&&canvas.scene===scene&&game.user.isGM&&
  game.users.activeGM===game.user&&game.socket.connected,recipe.publish)
}
Hooks.on('userConnected',()=>{
 refresh()
 if(visible&&!editing)prepareDoors()
})
for(const name of ['createWall','updateWall','deleteWall'])Hooks.on(name,wall=>{
 if(!visible||editing||wall.parent!==canvas.scene||!tagged(wall)||!sceneOK())return
 const current=map.doors.find(d=>d.id===tagged(wall).leaf)
 if(!current||name!=='deleteWall'&&Number(current.open)===wall.ds)return
 const next=recipe.snapshot(canvas.scene)
 if(next.revision!==map.revision||next.doors.every((d,i)=>map.doors[i]?.open===d.open))return
 // A native door changes geometry without a Scene revision. Invalidate
 // accepted vision, in-flight work and routes before another query.
 loaded=canvas.scene.id+':native-door'
 observations.clear();resetVision()
 start()
})
Hooks.on('updateScene',(scene,changes)=>{
 if(visible&&!editing&&scene.id===canvas.scene?.id&&('tokenVision' in changes||'fog' in changes||'fog.mode' in changes))coverStage()
 if(scene.id!==canvas.scene?.id)return
 if(visible&&!editing&&('grid' in changes||'levels' in changes||'walls' in changes))observations.clear()
 if(!changes.flags?.[recipe.id])return
 if('scene' in changes.flags[recipe.id]&&loaded===scene.id+':'+scene.getFlag(recipe.id,'scene')?.revision&&!sameRecipe(map,scene.getFlag(recipe.id,'scene')))loaded=scene.id+':edited'
 if('fogGeneration' in changes.flags[recipe.id])resetVision()
 if(!sceneOK()){stop()}
 else if(visible||!loaded)start()
})
// Compare Build geometry independently of draft history. A wall-only edit
// keeps every untouched edge, prop, floor, light and roof in place.
let priorDraft
function draftKey({buildHierarchy,objects,rooms,terrain,underground,undergroundFloors,origin}){
 return JSON.stringify([buildHierarchy?.floors?.map(f=>[f.id,f.y]),objects.map(o=>o.kind==='Wall'?[o.id,o.points,o.closed,o.y,o.rise]:o),rooms,terrain,underground,undergroundFloors,origin])
}
const authoring={
 blocksMovement,
 weather:3,previewWeather(weather){if(!editing)return false;v.previewWeather(weather);return true},
 cellar:1,bars:1,breach:1,terrainBiome:1,terrainPaint:1,terrainHit:e=>editing?v.terrainHit(e):null,
 meadow:1,meadowDensity:1,surfaceMaterials:1,materialColors:1,get roofSurfaces(){return globalThis.game?.modules?.has("kars-strahd-environments")?6:5},chimney:1,
 wallFace:e=>editing?v.wallFace(e):null,
 highlightFace:hit=>{if(editing)v.highlightFace(hit)},
 stairRim:opening,railRuns,roofClear,
 async roofFaces(o){return (await import('./roofs.js')).describe(o)},
 async open(scene,data){
  if(!game.user.isGM||!canvas.ready||canvas.scene.id!==scene.id||!canvas.grid.isGridless)throw Error('View a gridless scene as GM first.')
  const serial=epoch
  await Promise.all([loading??=mount(),environmentProps()])
  if(canvas.scene!==scene||epoch!==serial||!canvas.ready)return false
  const retain=visible&&loaded?.startsWith(scene.id+':')
  if(retain)v.holdPrograms()
  protect(canvas.scene,retain)
  const ready=new Promise(resolve=>{curtain.resolve=resolve})
  stop(true,retain);editing=true;root.dataset.editing="1";loaded=null;visible=true;root.hidden=false
  for(const el of labels.values())el.hidden=true
  coverStage()
  if(retain)v.parkPawns()
  else v.sync(new Map(),new Set())
  priorDraft=null
  try{
   authoring.preview(data,retain)
   releaseAfterPaint()
  }catch(error){stop(true);recovery();throw error}
  if(!await ready||!editing||canvas.scene!==scene)return false
 },
 preview(data,retain=true){
  if(!editing)throw Error('No active Build session')
  const issues=recipe.validate(data)
  if(issues.length)throw Error(issues.join(', '))
  v.resetDraftProps()
  const terrain=data.terrain,layers=terrain?.layers
  const paint=Array.isArray(layers)?JSON.stringify(layers.filter(l=>l?.tool==='Paint')):''
  const key=draftKey(paint?{...data,terrain:{...terrain,layers:layers.filter(l=>l?.tool!=='Paint')}}:data)
  const walls=data.objects.filter(o=>o.kind==='Wall')
  const signatures=walls.map(o=>JSON.stringify(o))
  const fixtures=new Map(data.fixtures.map(f=>[f.id,JSON.stringify(f)]))
  const pins=data.buildHierarchy?.pins??[],doors=JSON.stringify(data.doors)
  const pinKey=JSON.stringify(pins)
  let fast=false,lightsChanged=false
  if(retain&&key===priorDraft?.key&&priorDraft.unique&&fixtures.size===data.fixtures.length){
   const changed=walls.filter((o,i)=>signatures[i]!==priorDraft.signatures[i])
   const added=data.fixtures.filter(f=>priorDraft.fixtures.get(f.id)!==fixtures.get(f.id))
   const removed=[]
   for(const [id,record] of priorDraft.fixtures)if(fixtures.get(id)!==record)removed.push(JSON.parse(record))
   if(paint!==priorDraft.paint){
    if(!changed.length&&!added.length&&!removed.length&&pinKey===priorDraft.pinKey&&doors===priorDraft.doors)
     fast=v.patchPaint(data)
   }else if(!added.length&&!removed.length&&pinKey===priorDraft.pinKey)fast=v.patchWalls(data,changed)
   else if(!changed.length&&doors===priorDraft.doors){
    const touched=[...removed,...added],ids=new Set(touched.map(f=>f.id))
    const unchanged=key=>JSON.stringify(JSON.parse(key).filter(([id])=>!ids.has(id)))
    if(touched.length&&touched.every(f=>f.id&&(f.mount||f.rail))&&
       (pinKey===priorDraft.pinKey||unchanged(pinKey)===unchanged(priorDraft.pinKey))){
     lightsChanged=touched.some(f=>fixtureLights(f).length)
     fast=v.patchProps(data,removed,added,lightsChanged)
    }
   }
  }
  priorDraft={key,paint,signatures,fixtures,unique:fixtures.size===data.fixtures.length,pinKey,doors}
  map=data
  if(fast)v.previewWeather(data.weather)
  if(fast&&!lightsChanged)return
  if(!fast)v.refreshDraft({...map,native:true,storeys:draftBands(map)},retain,true)
  if(map.linkedLights===true){
   const docs=propLights(canvas.scene)
   for(const source of v.lightPoints())if(!docs.has(source.key))docs.set(source.key,{config:{dim:source.range,bright:source.bright}})
   v.nativeLights(docs)
  }
  if(fast)return
  v.doors(map.doors.map(d=>({...d,tip:d.open?d.swung:d.closed})))
  v.invalidate()
 },
 level:(y,roof,options)=>{
  if(!editing)return
  if(options&&Object.hasOwn(options,'next'))v.setLimit(options.next??Infinity)
  else v.floorAt(y)
  v.roof(roof,true)
 },
 ghost:data=>{if(editing)v.ghost(data,map)},
 warmRails:()=>{if(editing)v.warmRails()},
 moveDraftProps:items=>editing&&v.moveDraftProps(items),
 pickObject:e=>editing?v.pickObject(e):null,
 highlightSelection:ids=>{if(editing)v.highlightSelection(ids)},
 surface:e=>editing?v.authorSurface(e):null,
 focus:p=>v.focusAt(p),plane:(e,y)=>v.plane(e,y),pick:(e,options)=>v.walkPoint(e,0,options),
 project:p=>v.project(p.x,p.y,p.z),overlay:fn=>v.onOverlay(fn),
 close:async()=>{if(editing){const id=canvas.scene?.id;v.roof(true,false);stop(false,true);loaded=id+':draft';await start(true)}}
}

function signal(kind,details={}){
 if(visible&&!editing&&sceneOK())Hooks.callAll('kars3d'+kind,{sceneId:canvas.scene.id,...details})
}
Hooks.on('targetToken',(user,t,on)=>{if(allowed(t))signal('Target',{userId:user.id,tokenId:t.id,on})})
Hooks.on('moveToken',(doc,move,operation)=>{
 if(!visible||editing||doc.parent!==canvas.scene||isGhost(doc))return
 if((walk?.transfer()===doc.parent||observations.stats().entries)&&move.passed?.waypoints?.length){
  const origin=doc.getCenterPoint({x:0,y:0,elevation:0,width:doc.width,height:doc.height,shape:doc.shape})
  const transform=basis()
  const points=move.passed.waypoints.map(p=>transform.fromBoard(p.x+origin.x,p.y+origin.y,p.elevation))
  if(walk?.transfer()===doc.parent)v.flySegment(doc.id,points)
  if(observations.stats().entries&&participant(doc.object)){
   const shape=body(doc.object)
   observations.path(doc.id,points.map(p=>({...shape,...p})))
  }
 }
 movement(doc,move,basis(),body,refresh,!!operation?.karsTravel)
})
Hooks.on('updateToken',(doc,changes)=>{
 if(canvas.scene!==doc.parent||!visible||editing||!allowed(doc.object))return
 if(['x','y','elevation','level'].some(k=>Object.hasOwn(changes,k)))signal('Move',{tokenId:doc.id,point:body(doc.object)})
})
for(const action of ['create','update','delete'])Hooks.on(action+'Combat',combat=>{
 if(combat.scene?.id===canvas.scene?.id)signal('Combat',{action,combatId:combat.id,round:combat.round,turn:combat.turn})
})

Hooks.once('setup',()=>installGhost(doc=>{
 if(!visible||editing)return
 if(isGhost(doc)){
  if(hover?.id===doc.id){hover=null;v.highlight(null)}
  if(pinned===doc.id)pinned=null
  down=null
  v?.releaseFlight(doc.id)
  walk?.dropToken(doc.id)
 }
 observations.clear();refresh()
}))
installFacing(inPlay)
installAppearance(inPlay)
installModelActions(()=>inPlay()&&!previewing())
// Claim only native board drops of owned folder-configured world actors.
// 3D dispatches the same hook from its own canvas and awaits placement there.
Hooks.on('dropCanvasData',(board,data,event)=>{
 if(data.type!=='Actor'||event?.target?.id!=='board'||!data.uuid?.startsWith('Actor.'))return
 const actor=game.actors.get(data.uuid.slice(6)),scene=board.scene
 if(!actor?.isOwner||!game.user.can('TOKEN_CREATE')||!modelFolder(actor.prototypeToken.flags?.[recipe.id]?.miniature?.asset))return
 if(!board.dimensions.rect.contains(data.x,data.y))return
 placeFolder(event,data,()=>board.ready&&board.scene===scene).catch(()=>ui.notifications.error('Foundry could not place this token.'))
 return false
})

function refreshLights(){
 if(!visible||editing||!v||!canvas.ready)return
 v.nativeLights(map?.linkedLights===true?propLights(canvas.scene):null)
 lightButtons?.draw()
}
for(const action of ['create','update','delete'])Hooks.on(action+'AmbientLight',d=>{
 if(linkedLight(d)&&d.parent===canvas.scene)refreshLights()
})
Hooks.on('lightingRefresh',()=>{if(visible&&v){if(editing)v.invalidate();else refreshLights()}})
for(const event of ['renderSceneControls','activateCanvasLayer','kars3dPlay'])Hooks.on(event,()=>lightButtons?.draw())
Hooks.on('canvasTearDown',()=>{
 lightButtons?.clear()
 if(v?.diagnostics().propLighting.props){
  v.releaseProps()
  if(loaded)loaded=loaded.split(':')[0]+':draft'
 }
})
