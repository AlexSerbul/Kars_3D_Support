import {validCut} from './breach.mjs'
import {plan,syncLights} from './prop-light.mjs'
import {floorChanges} from './rooms.mjs'
import {applyDoors} from './door-state.mjs'
export const id='kars-3d-support',version=1
export const slots=Object.freeze(['wood','plaster','glass','metal','fabric','light'])
const assets=new Map()
export function registerAssets(pack,entries){
 if(!/^[a-z0-9-]+$/.test(pack))throw Error('Invalid package identifier')
 for(const [key,path] of Object.entries(entries)){
  if(!/^[a-z0-9-]+$/.test(key)||!/^([\w-]+\/)*[\w-]+\.(glb|webp)$/.test(path))throw Error('Invalid packaged asset')
  assets.set(pack+':'+key,'modules/'+pack+'/'+path)
 }
}
export const defaultMini='modules/kars-3d-support/minis/Humanoid.glb'
// Exact retired built-in URLs only. User folders can have identically named files.
export function miniaturePath(value){
 const path=resolveAsset(value)??value
 return !path||typeof path!=='string'||path.endsWith('/')||/^(?:kars-3d-support:)?(?:Knight|Barbarian|Rogue|Mage)(?:\.glb)?$/i.test(path)||/^\/?modules\/kars-3d-support\/minis\/(?:Knight|Barbarian|Rogue|Mage)\.glb$/i.test(path)?defaultMini:path
}
export function resolveAsset(key){return assets.get(key)??null}
export function miniDiameter(t){const full=(t.diameter||5)*3/5;return t.small?Math.max(full/3,full-1):full}
// Keep the rules body intact for reach, sight, areas and measurements.
export function movementBody(shape,token,system){
 const radius=miniDiameter({diameter:shape.radius*2,small:smallFigure(token,system)})/2
 return {...shape,radius}
}
// Synthetic actors can differ in size from their world actor at identical width.
export function smallFigure(token,system){
 if(system!=='pf2e')return false
 const actor=token.document?.actor??token.actor
 const size=actor?.system?.traits?.size
 return (size?.value??size??actor?.size)==='sm'
}
const number=n=>Number.isFinite(n)&&Math.abs(n)<100000
const point=p=>p&&number(p.x)&&number(p.y)&&number(p.z)
export function validate(s){
 const errors=[]
 if(s?.version!==version)return ['Unsupported scene version']
 if(!Number.isSafeInteger(s.revision)||s.revision<1)errors.push('Invalid revision')
 if(!number(s.origin?.x)||!number(s.origin?.z))errors.push('Invalid origin')
 if(s.underground!=null&&typeof s.underground!=='boolean')errors.push('Invalid underground mode')
 if(s.weather!=null&&(!s.weather||typeof s.weather!=='object'||Array.isArray(s.weather)||
   ['mist','rain','mud'].some(k=>s.weather[k]!==undefined&&(!Number.isFinite(s.weather[k])||s.weather[k]<0||s.weather[k]>1))))errors.push('Invalid weather')
 const floors=s.undergroundFloors
 if(floors!=null&&(!Array.isArray(floors)||floors.some((f,i)=>!number(f?.y)||typeof f.underground!=='boolean'||i>0&&f.y<=floors[i-1].y)||
    floorChanges(floors).length>64))errors.push('Invalid Underground floors or more than 64 changes between modes')
 const t=s.terrain
 if(t?.samples&&(!Number.isInteger(t.w)||!Number.isInteger(t.h)||t.w<1||t.h<1||t.w>600||t.h>600||!Array.isArray(t.samples)||t.samples.length!==(t.w+1)*(t.h+1)||!t.samples.every(number)))errors.push('Invalid terrain samples')
 if(t?.faces&&(!Array.isArray(t.faces)||t.faces.length>t.w*t.h||t.faces.some(f=>!f||typeof f.cell!=='string'||
   (f.profile!=null&&(!number(f.profile)||f.profile<0||f.profile>.45))||
   (f.bandScale!=null&&(!number(f.bandScale)||f.bandScale<.1||f.bandScale>200))||
   (f.bandAngle!=null&&!number(f.bandAngle))||
   (f.shade!=null&&![0,1,2].includes(f.shade)))))errors.push('Invalid cliff profile')
 if(s.rooms?.some?.(r=>r?.openTop!==undefined&&typeof r.openTop!=='boolean'))errors.push('Invalid open top')
 const ids=new Set()
 const unique=o=>typeof o?.id==='string'&&o.id.length>0&&!ids.has(o.id)&&ids.add(o.id)
 if(!Array.isArray(s.objects)||s.objects.length>4096)return ['Invalid object list']
 for(const o of s.objects){
  if(!unique(o)||!number(o.y)||!Array.isArray(o.points)||!o.points.every(p=>number(p?.x)&&number(p?.y))||
     !['Floor','Foundation','FloorCut','Stairs','Wall','Gable','Patch','Flat','Shed'].includes(o.kind))errors.push('Invalid object '+o?.id)
  if(o?.kind==='Stairs'&&(!Array.isArray(o.stairs?.stops)||!Array.isArray(o.stairs?.steps)||!o.stairs.steps.length||o.stairs.steps.length!==o.stairs.stops?.length||!o.stairs.stops.every(point)))errors.push('Invalid stair stops')
  if(o?.roof?.openingPath&&(!Array.isArray(o.roof.openingPath)||o.roof.openingPath.length<3||!o.roof.openingPath.every(p=>number(p?.x)&&number(p?.y))))errors.push('Invalid infill path')
  if(o?.kind==='Wall'&&(!number(o.rise)||!Array.isArray(o.openings)||!o.openings.every(x=>number(x?.distance)&&number(x.width)&&number(x.height)&&x.width>0&&x.height>0&&(x.type!=="breach"||validCut(o,x)))))errors.push('Invalid wall')
 }
 for(const o of s.objects)if(o?.kind==='FloorCut'&&!s.objects.some(f=>f?.kind==='Floor'&&f.id===o.floorOwner))errors.push('Orphan opening')
 if(!Array.isArray(s.fixtures)||s.fixtures.length>8192||!s.fixtures.every(f=>f&&(f.blocksMovement===undefined||typeof f.blocksMovement==='boolean')&&(!f.mount||point(f.mount.center)&&number(f.mount.heading)&&number(f.mount.scale))))errors.push('Invalid fixtures')
 if(!Array.isArray(s.doors)||!s.doors.every(d=>unique(d)&&point(d.hinge)&&point(d.closed)&&point(d.swung)&&typeof d.open==='boolean'))errors.push('Invalid door')
 return errors
}
// Mist, rain and mud can update without rebuilding the scene. Unknown weather properties still
// invalidate geometry so a future feature cannot silently reuse old data.
export function structuralWeather(weather){
 const {mist,rain,mud,...other}=weather??{}
 return Object.keys(other).length?other:undefined
}
export function snapshot(scene){
 const data=scene.getFlag(id,'scene')
 if(!data)return null
 const errors=validate(data)
 if(errors.length)throw Error(errors.join(', '))
 return applyDoors(scene,structuredClone(data))
}
const publishing=new WeakSet()
export async function publish(scene,data,expected,size){
 if(publishing.has(scene))throw Error('Scene update pending. Wait for the current revision.')
 publishing.add(scene)
 try{return await commit(scene,data,expected,size)}
 finally{publishing.delete(scene)}
}
async function commit(scene,data,expected,size){
 if(!game.user.isGM||game.users.activeGM?.id!==game.user.id)throw Error('Only the active GM may publish')
 const prior=snapshot(scene)
 if((prior?.revision??0)!==expected)throw Error('Scene changed. Reload before publishing.')
 const next=structuredClone({...data,revision:expected+1})
 // Old drafts can still carry the automatic Foundry level adapter flag.
 delete next.nativeLevels
 if(prior)for(const key of Object.keys(prior))if(!(key in next))next[key]=null
 const issues=validate(next)
 if(issues.length)throw Error(issues.join(', '))
 // Foundry recursively merges flags. When another slider remains active,
 // omitting a disabled effect would silently keep its old intensity.
 if(next.weather&&prior?.weather)for(const key of ['mist','rain','mud']){
  if(prior.weather[key]!=null&&next.weather[key]===undefined)next.weather[key]=0
 }
 const patch={['flags.'+id+'.scene']:next}
 if(size&&(size.width!==scene.width||size.height!==scene.height)){
  const {width,height}=size
  if(![width,height].every(n=>Number.isSafeInteger(n)&&n>0)||!scene.grid.isGridless)throw Error('Expected gridless scene dimensions in pixels')
  const draft=scene.clone({width,height})
  const a=scene.getDimensions().sceneRect,b=draft.getDimensions().sceneRect
  const scale=scene.grid.size/scene.grid.distance
  const dx=b.x+b.width/2-a.x-a.width/2+((prior?.origin.x??next.origin.x)-next.origin.x)*scale
  const dy=b.y+b.height/2-a.y-a.height/2-((prior?.origin.z??next.origin.z)-next.origin.z)*scale
  Object.assign(patch,{width,height})
  if(scene.tokens.size&&(dx||dy))patch.tokens=scene.tokens.map(t=>{
   const x=Math.round(t.x+dx),y=Math.round(t.y+dy)
   if(!b.contains(x+t.width*scene.grid.size/2,y+t.height*scene.grid.size/2))throw Error('Move tokens inside the new scene bounds before resizing')
   return {_id:t.id,x,y}
  })
 }
 if(next.linkedLights===true)plan(scene,next,coordinates(scene.getDimensions().sceneRect,scene.grid,next.origin).toBoard)
 await scene.update(patch,{autoReposition:false})
 if(next.linkedLights===true)try{
  await syncLights(scene,next,coordinates(scene.getDimensions().sceneRect,scene.grid,next.origin).toBoard)
 }catch(e){console.error(e);globalThis.ui?.notifications?.warn('Map published. Linked light update failed. Reopen Play as active GM to retry.')}
 return next.revision
}
export function coordinates(rect,grid,origin){
 const scale=grid.size/grid.distance,cx=rect.x+rect.width/2,cy=rect.y+rect.height/2
 return {
  fromBoard:(x,y,elevation)=>({x:origin.x+(x-cx)/scale,y:elevation,z:origin.z+(cy-y)/scale}),
  toBoard:p=>({x:cx+(p.x-origin.x)*scale,y:cy-(p.z-origin.z)*scale,elevation:p.y})
 }
}
export function landing(){
 const rect=(x,z)=>[[-x,-z],[x,-z],[x,z],[-x,z]].map(([x,y])=>({x,y}))
 return {version,revision:1,origin:{x:0,z:0},doors:[],fixtures:[],objects:[
  {kind:'Floor',id:'floor',points:rect(22,17),y:0},
  {kind:'Wall',id:'north',points:[{x:-22,y:17},{x:22,y:17}],rise:9,y:0,openings:[-13,0,13].map(x=>({distance:22+x,width:5,height:8,window:true,arch:true}))}
 ]}
}
