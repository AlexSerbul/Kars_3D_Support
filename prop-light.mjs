import {catalog} from './core-index.mjs'
const namespace='kars-3d-support'
export const key=(id,index)=>JSON.stringify([id,'fire-'+index])
export function linked(l){
 const tag=l.flags?.[namespace]?.propLight
 if(tag?.version===1&&typeof tag.fixture==='string'&&/^fire-\d+$/.test(tag.anchor))return JSON.stringify([tag.fixture,tag.anchor])
}
export function sources(f){
 if(!f?.mount)return []
 const {center,heading,scale}=f.mount
 const item=catalog.get(f.asset)
 const fire=item?.fire??(f.asset==='Torch'?[{position:[0,1.37,-.58],height:1.1}]:f.asset==='Light'?[{position:[0,0,0]}]:[])
 const units=item?scale/.3048:scale
 return fire.map(({position:[x,y,z],height,kind},i)=>{
  const point={x:center.x+units*(x*Math.cos(heading)+z*Math.sin(heading)),y:center.y+units*y,z:center.z+units*(x*Math.sin(heading)-z*Math.cos(heading))}
  const range=f.asset==='Torch'?40:f.asset==='Light'?(f.range??30):kind==='wick'?9:26
  return {key:key(f.id,i),i,point,range,kind,fixture:f.id,height:(height??0)*units,
   color:f.color??(f.asset==='Light'?0xffbb77:0xffb365),power:f.power??(item?(kind==='wick' ? .78 : 9)*Math.min(1.5,scale)**2:f.asset==='Light'?50:42)}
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
  const level=scene.levels?.sorted?.find(l=>l.elevation.bottom<=p.elevation&&p.elevation<l.elevation.top)
  if(level)coords.levels=[level.id]
  if(!doc){
   add.push({...coords,hidden:false,config:{bright:s.range*.38,dim:s.range,color:'#'+s.color.toString(16).padStart(6,'0'),alpha:.34},
    flags:{[namespace]:{propLight:{version:1,fixture:s.fixture,anchor:'fire-'+s.i,range:s.range,color:s.color}}}})
  }else{
   const patch={}
   for(const k of ['x','y','elevation'])if(Math.abs(doc[k]-coords[k])>.00001)patch[k]=coords[k]
   if(level&&(!doc.levels?.has(level.id)||doc.levels.size!==1))patch.levels=coords.levels
   const tag=doc.flags[namespace].propLight
   if(tag.range!==s.range){
    patch['config.dim']=s.range;patch['config.bright']=s.range*.38
    patch['flags.'+namespace+'.propLight.range']=s.range
   }
   if(tag.color!==s.color){
    patch['config.color']='#'+s.color.toString(16).padStart(6,'0')
    patch['flags.'+namespace+'.propLight.color']=s.color
   }
   if(Object.keys(patch).length)edit.push({_id:doc.id,...patch})
  }
 }
 for(const d of scene.lights){const k=linked(d);if(k&&(!wanted.has(k)||existing.get(k)!==d))remove.push(d.id)}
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
 const controls=new Map()
 const allowed=d=>game.user.isGM&&d?.canUserModify(game.user,'update')
 const active=()=>play()&&game.user.isGM&&ui.controls?.control?.name==='lighting'
 function clear(){for(const b of controls.values())b.remove();controls.clear()}
 function draw(){
  if(!active()){if(controls.size)clear();return}
  const docs=documents(scene()),seen=new Set(),taken=new Set()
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
    const toggle=async e=>{
     e.stopPropagation();e.preventDefault()
     if(!active()||!allowed(d)||d.locked||b.dataset.busy||documents(scene()).get(s.key)!==d)return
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
   let [x,y]=project(s.point.x,s.point.y,s.point.z)
   // Cluster nearby wicks horizontally first. Reserve surrounding cells for large groups.
   const inside=x>=0&&x<innerWidth&&y>=0&&y<innerHeight
   const cx=inside?Math.max(15,Math.min(innerWidth-15,x)):x
   const cy=inside?Math.max(15,Math.min(innerHeight-15,y-24)):y-24
   let found=false
   for(let ring=0;ring<12&&!found;ring++)for(let dy=-ring;dy<=ring&&!found;dy++)for(let dx=-ring;dx<=ring;dx++){
    if(ring!==Math.max(Math.abs(dx),Math.abs(dy)))continue
    const a=cx+dx*30,c=cy+dy*30
    if(inside&&(a<14||c<14||a+14>innerWidth||c+14>innerHeight))continue
    let blocked=false
    for(const pt of taken)if(Math.abs(pt.x-a)<29&&Math.abs(pt.y-c)<29){blocked=true;break}
    if(blocked)continue
    x=a;y=c;taken.add({x,y});found=true;break
   }
   const pos='translate('+Math.round(x-14)+'px,'+Math.round(y-14)+'px)'
   if(b.style.transform!==pos)b.style.transform=pos
  }
  for(const [id,b] of controls)if(!seen.has(id)){b.remove();controls.delete(id)}
 }
 return {draw,clear}
}
