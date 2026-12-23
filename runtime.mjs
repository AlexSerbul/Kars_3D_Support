import * as recipe from './scene.mjs'
import * as spatial from './spatial.mjs'
import {paint} from './ring.mjs'
let map,loaded,walk
function basis(){return recipe.coordinates(canvas.dimensions.sceneRect,canvas.grid,map.origin)}
function body(t){
 const width=t.document.width*canvas.grid.distance
 return {...basis().fromBoard(t.center.x,t.center.y,t.document.elevation),radius:width/2,height:Math.max(t.document.depth||0,t.document.width)*canvas.grid.distance}
}
const supported=()=>game.version==='14.371' && game.system?.id==='pf2e' && game.system.version==='8.7.2'
const sceneOK=()=>supported()&&canvas.ready&&canvas.scene.getFlag('kars-3d-support','scene')?.version===1&&canvas.grid.isGridless
let root,v,down,hover,queued=false,visible=false,loading,pinned,alt=false
const labels=new Map()
const allowed=t=>!!(t?.actor&&t.isVisible&&!t.document.hidden)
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
  if(!add)game.user.updateTokenTargets([])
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
   el.hidden=!p||!(alt||id===hover?.id||id===pinned)
   if(!el.hidden){
    const pawn=v.pawns.get(id),q=pawn.position
    const bottom=v.project(q.x,q.y,-q.z)
    const r=Math.max(48,Math.abs(bottom[1]-p[1])*.92+20)
    el.style.setProperty('--r',r+'px')
    el.style.left=p[0]+'px';el.style.top=(p[1]*.6+bottom[1]*.4)+'px'
    el.style.zIndex=id===hover?.id?3:id===pinned?2:1
   }
 }
}
function refresh(){
 if(!visible||!sceneOK()||queued)return
 queued=true
 requestAnimationFrame(()=>{queued=false;if(visible&&sceneOK())sync()})
}
function sync(){
 const a=selected(), b=target(),list=new Map()
 const sel=new Set(controlled().map(t=>t.id))
 for(const t of canvas.tokens.placeables.filter(allowed)){
  const id=t.id,team=t.actor.type==='npc'?2:t.isOwner?0:1
  const shape=body(t)
  list.set(id,{team,diameter:shape.radius*2,height:shape.height,point:shape})
  if(!labels.has(id)){
   const el=document.createElement('div')
   el.className='pawn-label';root.append(el);labels.set(id,el)
  }
  const el=labels.get(id),isTarget=game.user.targets.has(t)
  el.classList.toggle('selected',sel.has(id));el.classList.toggle('targeted',isTarget)
  if(id===pinned&&!t.isOwner)pinned=null
  if(id===pinned||id===hover?.id||alt)paint(el,t,a,body,id===pinned)
 }
 for(const [id,el] of labels)if(!list.has(id)){el.remove();labels.delete(id)}
 v.sync(list,sel)
 for(const [id,pawn] of v.pawns){
  const targeted=game.user.targets.has(canvas.tokens.get(id)),ring=pawn.children[3]
  ring.visible=targeted||sel.has(id)
  ring.material.color.set(targeted?0xff7149:0xffeeb0)
 }
 walk?.update()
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
 const i=levels.indexOf(canvas.level)
 const next=levels[direction?i+direction:(i+1)%levels.length]
 if(!next||next===canvas.level)return
 switching=true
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
 if(t){if(!linked())v.floor(v.upstairs(t.document.elevation));v.center(t.id)}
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
 walk=(await import('./walk.mjs')).walking({root,v,selected,allowed,body,basis,levelAt})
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
   // Delegate creation, ownership, compendium import, PF2e size linkage,
   // synthetic actors, hidden state and centering to Foundry 14.
   await canvas.tokens._onDropActorData(e,data)
   refresh()
  }catch(err){console.error('Kars actor drop',err);ui.notifications.error('Foundry could not place the actor. Check permissions and the compendium entry.')}
 })
 v.onOverlay(redraw)
 v.surface.addEventListener('webglcontextlost',()=>{stop();ui.notifications.warn('3D unavailable. Switched to 2D.')})
 v.surface.addEventListener('pointerdown',e=>{down=e},true)
 v.surface.addEventListener('pointermove',e=>{if(!e.buttons){walk.move(e);const t=pick(e);if(hover!==t){hover=t;refresh()}v.highlight(t?.id);v.surface.style.cursor=t?'pointer':'grab'}})
 v.surface.addEventListener('pointerleave',()=>{hover=null;v.highlight(null);refresh()})
 v.surface.addEventListener('contextmenu',e=>e.preventDefault())
 v.surface.addEventListener('pointerup',e=>{
  if(!down||Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>5)return
  down=null
  const t=pick(e)
  if(pinned&&pinned!==t?.id){pinned=null;refresh()}
  if(walk.click(e,t))return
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
   if(e.key==='Escape'){pinned=null;walk.cancel();refresh()}
 })
 const release=()=>{alt=false;refresh()}
 window.addEventListener('keyup',e=>{if(e.key==='Alt')release()})
 window.addEventListener('blur',release)
}
async function start(){
 if(!sceneOK())return
 if(!game.settings.get(recipe.id,'enabled'))return
 try{
  await (loading??=mount())
  if(!sceneOK())return
  const key=canvas.scene.id+':'+canvas.scene.getFlag(recipe.id,'scene').revision
  const wasLoaded=loaded?.split(":")[0]===canvas.scene.id
  if(key!==loaded){
    const source=canvas.scene.getFlag(recipe.id,'scene')
    map=source.fixture==='landing'?recipe.landing():recipe.snapshot(canvas.scene)
    v.refreshDraft({...map,native:true},loaded?.split(':')[0]===canvas.scene.id)
    v.doors(map.doors.map(d=>({...d,tip:d.open?d.swung:d.closed})))
    v.teamBases(true)
    walk.load(map)
    loaded=key
    Hooks.callAll('kars3dReady',{sceneId:canvas.scene.id,revision:map.revision})
  }
  if(linked())v.floor(v.upstairs(canvas.level.elevation.bottom))
  visible=true;root.hidden=false
  
  sync()
  if(!wasLoaded){
    const own=canvas.tokens.placeables.find(t=>allowed(t)&&t.isOwner&&t.actor.type==='character')
    if(own){if(!linked())v.floor(v.upstairs(own.document.elevation));v.center(own.id)}
  }
  v.invalidate()
 }catch(e){stop();console.error('KARS',e);ui.notifications.error('Kars 3D failed to load. Native board restored.')}
}
function stop(){
 v?.turn(null);visible=false;hover=pinned=null;alt=false;walk?.cancel()
 if(root)root.hidden=true
}
Hooks.once('init',()=>{
 const id=recipe.id
 game.settings.register(id,'enabled',{name:'Use 3D on Kars scenes',scope:'client',type:Boolean,default:true,config:true,onChange:on=>on?start():stop()})
 game.keybindings.register(id,'target',{
  name:'Target miniature in 3D',editable:[{key:'KeyT'}],reservedModifiers:['Shift'],
  precedence:CONST.KEYBINDING_PRECEDENCE.PRIORITY,
  onDown:ctx=>{if(!visible)return false;aim(hover,ctx.isShift);return true}
 })
 const bind=(name,key,action)=>game.keybindings.register(id,key,{
  name,editable:[{key,modifiers:['Shift','Control']}],onDown:()=>{
   if(!sceneOK()||(!visible&&key!=='Digit3'))return false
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
    if(!visible&&!switching)return false
    if(!ctx.repeat&&visible)viewFloor(direction)
    return true
   },
   onUp:()=>visible||switching
  })
 }
 bind('Toggle roof','KeyR',()=>v.toggleRoof())
 bind('Toggle balanced resolution','KeyB',()=>v.toggleScale())
})
Hooks.once('ready',()=>{if(!supported())return
 game.modules.get('kars-3d-support').api={version:1,validate:recipe.validate,snapshot:recipe.snapshot,publish:recipe.publish,coordinates:recipe.coordinates,registerAssets:recipe.registerAssets,resolveAsset:recipe.resolveAsset,slots:recipe.slots,spatial,start,stop,refresh,point:id=>v?.point(id),frames:()=>v?.frames(),get visible(){return visible}}
 if(sceneOK()&&!visible)start()
})
Hooks.on('canvasReady',()=>{if(game.ready&&sceneOK())start()})
Hooks.on('canvasTearDown',()=>{stop()})
for(const name of ['refreshToken','createToken','deleteToken','updateToken','controlToken','targetToken','sightRefresh','updateActor','updateItem','createItem','deleteItem','updateCombat','createCombatant','deleteCombat','deleteCombatant'])Hooks.on(name,refresh)

Hooks.on('updateScene',(scene,changes)=>{
 if(scene.id!==canvas.scene?.id||!changes.flags?.[recipe.id])return
 if(!sceneOK()){stop()}
 else if(visible||!loaded)start()
})
