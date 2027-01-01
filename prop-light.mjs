import {legacyName} from './legacy.mjs'
import {catalog,isProp} from './environment.mjs'
const namespace='kars-3d-support'
export const key=(id,index)=>JSON.stringify([id,'fire-'+index])
export function linked(l){
 const tag=l.flags?.[namespace]?.propLight
 if(tag?.version===1&&typeof tag.fixture==='string'&&/^fire-\d+$/.test(tag.anchor))return JSON.stringify([tag.fixture,tag.anchor])
}
export function sources(f){
 if(!f?.mount)return []
 const {center,heading,scale}=f.mount
 const asset=legacyName(f)??f.asset
 const item=catalog.get(asset)
 const fire=item?.fire??(asset==='Torch'?[{position:[0,1.37,-.58],height:1.1}]:f.asset==='Light'?[{position:[0,0,0]}]:[])
 const units=item?scale/.3048:scale
 return fire.map(({position:[x,y,z],height,kind},i)=>{
  const point={x:center.x+units*(x*Math.cos(heading)+z*Math.sin(heading)),y:center.y+units*y,z:center.z+units*(x*Math.sin(heading)-z*Math.cos(heading))}
  const blaze=kind==='blaze'||asset==='Torch'
  const range=blaze?40:f.asset==='Light'?(f.range??30):9
  const bright=blaze?20:range*.38
  return {key:key(f.id,i),i,point,range,bright,blaze,kind,firepit:item?.id==='kars-scene-editor:object-burning-firepit',fixture:f.id,height:(height??0)*units,
   mouth:f.asset==='Open hearth'?{x:1.07*scale*Math.sin(heading),z:1.07*scale*Math.cos(heading)}:null,
   strength:f.power==null?1:Math.max(0,f.power)/(item?9:42),color:f.color??(f.asset==='Light'?0xffbb77:0xffb365),power:f.power??(item?(kind==='wick' ? .78 : 9)*Math.min(1.5,scale)**2:f.asset==='Light'?50:42)}
 })
}
export function documents(scene){
 const lights=new Map()
 for(const doc of scene?.lights??[]){
  const k=linked(doc)
  if(k&&!lights.has(k))lights.set(k,doc)
 }
 return lights
}
export function enabled(doc){
 if(!doc||doc.hidden)return false
 const c=doc.config
 if(c?.negative||c?.angle===0||Math.max(c?.bright??0,c?.dim??0)<=0)return false
 const darkness=globalThis.canvas?.darknessLevel??0
 return !c.darkness||darkness>=c.darkness.min&&darkness<=c.darkness.max
}
export function plan(scene,map,toBoard){
 const wanted=new Map(),existing=documents(scene)
 const add=[],edit=[],remove=[]
 for(const f of map.fixtures)for(const s of sources(f)){
  if(!s.fixture||typeof s.fixture!=='string')throw Error('Light fixture needs an ID.')
  if(wanted.has(s.key))throw Error('Duplicate light fixture ID. Recreate the copy before publishing.')
  wanted.set(s.key,s)
  const doc=existing.get(s.key),p=toBoard(s.point)
  const coords={x:Math.round(p.x),y:Math.round(p.y),elevation:p.elevation}
  const level=scene.levels?.size===1?scene.levels.sorted[0]:null
  if(level)coords.levels=[level.id]
  if(!doc){
   add.push({...coords,hidden:false,config:{bright:s.bright,dim:s.range,color:'#'+s.color.toString(16).padStart(6,'0'),alpha:.34},
    flags:{[namespace]:{propLight:{version:1,fixture:s.fixture,anchor:'fire-'+s.i,range:s.range,color:s.color}}}})
  }else{
   const patch={}
   for(const k of ['x','y','elevation'])if(Math.abs(doc[k]-coords[k])>.00001)patch[k]=coords[k]
   if(level&&(!doc.levels?.has(level.id)||doc.levels.size!==1))patch.levels=coords.levels
   const tag=doc.flags[namespace].propLight
   const original=doc.config?.dim===tag.range&&doc.config?.bright===tag.range*.38
   if(tag.range!==s.range||s.blaze&&original){
    if(original){patch['config.dim']=s.range;patch['config.bright']=s.bright}
    patch['flags.'+namespace+'.propLight.range']=s.range
   }
   if(tag.color!==s.color){
    patch['config.color']='#'+s.color.toString(16).padStart(6,'0')
    patch['flags.'+namespace+'.propLight.color']=s.color
   }
   if(Object.keys(patch).length)edit.push({_id:doc.id,...patch})
  }
 }
 // An absent library cannot tell us which anchors were removed.
 const unresolved=new Set(map.fixtures.filter(f=>isProp(f.asset)&&!catalog.get(f.asset)).map(f=>f.id))
 for(const d of scene.lights){
  const k=linked(d)
  if(k&&!unresolved.has(d.flags[namespace].propLight.fixture)&&(!wanted.has(k)||existing.get(k)!==d))remove.push(d.id)
 }
 return {add,edit,remove}
}
const tasks=new WeakMap()
export function syncLights(scene,map,toBoard){
 if(map?.linkedLights!==true||!scene?.lights)return
 const previous=tasks.get(scene)??Promise.resolve()
 const operation=previous.catch(()=>{}).then(async()=>{
  const valid=()=>game.user.isGM&&game.users.activeGM?.id===game.user.id&&scene.getFlag(namespace,'scene')?.revision===map.revision
  if(!valid())return
  const {add,edit,remove}=plan(scene,map,toBoard)
  if(edit.length&&valid())await scene.updateEmbeddedDocuments('AmbientLight',edit)
  if(add.length&&valid())await scene.createEmbeddedDocuments('AmbientLight',add)
  if(remove.length&&valid())await scene.deleteEmbeddedDocuments('AmbientLight',remove)
 })
 tasks.set(scene,operation)
 return operation
}
export function lightControls({root,play,points,scene,project}){
 const controls=new Map(),locations=new Map()
 const allowed=d=>game.user.isGM&&d?.canUserModify(game.user,'update')
 const active=()=>play()&&game.user.isGM&&ui.controls?.control?.name==='lighting'
 function clear(){for(const b of controls.values())b.remove();controls.clear();locations.clear()}
 function draw(){
  if(!active()){if(controls.size)clear();return}
  const docs=documents(scene()),seen=new Set()
  for(const s of points()){
   const d=docs.get(s.key)
   if(!allowed(d))continue
   seen.add(d.id)
   let b=controls.get(d.id)
   if(!b){
    b=document.createElement('button')
    b.type='button';b.className='kars-native-light';b.dataset.lightId=d.id
    const img=document.createElement('img');img.alt='';b.append(img)
    for(const t of ['pointerdown','pointerup','dblclick','pointermove'])b.addEventListener(t,e=>e.stopPropagation())
    // Keep clustered wicks at their physical coordinates. Give the closest
    // button priority within overlapping hit boxes. Keyboard focus stays explicit.
    const nearest=e=>{
     let winner=b,best=Infinity
     for(const [other,p] of locations){
      if(other.hidden)continue
      const dx=e.clientX-p.x,dy=e.clientY-p.y,r=dx*dx+dy*dy
      if(Math.abs(dx)<=14&&Math.abs(dy)<=14&&r<best){winner=other;best=r}
     }
     return winner
    }
    b.addEventListener('pointermove',e=>{
     const top=nearest(e)
     for(const other of controls.values())other.style.zIndex=other===top?'16':''
    })
    const toggle=async e=>{
     e.stopPropagation();e.preventDefault()
     if(e.isTrusted&&(e.detail||e.type==='contextmenu')){const top=nearest(e);if(top!==b){top.click();return}}
     if(!active()||b.hidden||!allowed(d)||d.locked||b.dataset.busy||documents(scene()).get(s.key)!==d)return
     b.dataset.busy='1'
     try{await d.update({hidden:!d.hidden})}catch(e){ui.notifications.error(e.message)}finally{delete b.dataset.busy;draw()}
    }
    b.addEventListener('click',toggle);b.addEventListener('contextmenu',toggle)
    controls.set(d.id,b);root.append(b)
   }
   const icon=foundry.utils.getRoute(d.hidden?CONFIG.controlIcons.lightOff:CONFIG.controlIcons.light)
   if(b.firstChild.getAttribute('src')!==icon)b.firstChild.src=icon
   b.title=d.locked?'Locked light':d.hidden?'Turn light on':'Turn light off'
   b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(!d.hidden));b.disabled=!!d.locked
   const [x,y,z]=project(s.point.x,s.point.y,s.point.z)
   b.hidden=z<-1||z>1||!Number.isFinite(x+y)
   locations.set(b,{x,y})
   const pos='translate('+(x-14)+'px,'+(y-14)+'px)'
   if(b.style.transform!==pos)b.style.transform=pos
  }
  for(const [id,b] of controls)if(!seen.has(id)){b.remove();controls.delete(id);locations.delete(b)}
 }
 return {draw,clear}
}
