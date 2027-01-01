import {catalog as core} from './core-index.mjs'
import {bounded,download} from './transfer.mjs'

const pack='kars-strahd-environments',root='modules/'+pack+'/'
const prefix=pack+':object-',props=new Map()
export const isProp=id=>typeof id==='string'&&id.startsWith(prefix)
export const catalog={get:key=>core.get(key)??props.get(key)}
export function modelURL(entry){
 if(isProp(entry.id))return props.get(entry.id)?.url
 return 'modules/kars-scene-editor/Core/'+entry.file
}
const text=s=>typeof s==='string'&&s.length<=160&&s.trim()&&!/[<>\x00-\x1f]/.test(s)
const vector=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)
const list=(a,n,valid)=>Array.isArray(a)&&a.length<=n&&a.every(valid)
function record(o){
 if(!isProp(o?.id)||!/^[-a-z0-9]+$/.test(o.id.slice(prefix.length))||o.id.length>180||
    !text(o.label)||!text(o.category)||!text(o.mount)||!list(o.tags??[],64,text)||
    typeof o.file!=='string'||o.file.length>256||!/^([\w-]+\/)*[\w-]+\.glb$/.test(o.file)||
    !vector(o.physicalSizeFeetXYZ)||!o.physicalSizeFeetXYZ.every(x=>x>0&&x<=4096)||
    !list(o.channels,128,c=>text(c?.id)&&Number.isInteger(c.slot)&&c.slot>=0&&/^#[0-9a-f]{6}$/i.test(c.defaultColor))||
    new Set(o.channels.map(c=>c.id)).size!==o.channels.length||
    !list(o.fire??[],32,f=>vector(f?.position)&&Number.isFinite(f.height)&&f.height>0))return
 const collision=o.collision==='footprint'||(o.collision==null&&o.visualOnly===false)?'footprint':'none'
 return {id:o.id,label:o.label,category:o.category,tags:o.tags??[],mount:o.mount,file:o.file,url:root+o.file,
  location:text(o.location)?o.location:'',thumbnail:/^thumbs\/[\w-]+\.png$/.test(o.thumbnail)?o.thumbnail:null,
  channels:o.channels,fire:o.fire??[],physicalSizeFeetXYZ:o.physicalSizeFeetXYZ,collision,visualOnly:collision==='none'}
}
export function environmentIndex(manifest){
 if(manifest?.version!==1||!Array.isArray(manifest.objects)||manifest.objects.length>8192)throw Error('Invalid environment catalog')
 const result=new Map(),labels=new Set()
 for(const row of manifest.objects){
  if(row?.placeable===false)continue
  const item=record(row)
  if(!item||core.has(item.id)||core.has(item.label)||labels.has(item.label)||result.has(item.id))continue
  labels.add(item.label);result.set(item.id,item)
 }
 return result
}
let pending
export async function environmentProps(){
 if(!globalThis.game?.modules?.has(pack))return []
 pending??=bounded(async(signal,touch)=>{
  const blob=await download(root+'manifest.json',signal,touch,8388608)
  const index=environmentIndex(JSON.parse(await blob.text()))
  signal.throwIfAborted()
  for(const [id,item] of index)props.set(id,item)
 }).catch(error=>console.warn('Optional environment catalog unavailable',error))
 await pending
 return structuredClone([...props.values()])
}
export async function prepareProps(scene){
 if(scene?.fixtures?.some(f=>isProp(f?.asset)))await environmentProps()
}
// Only validated dimensions and movement tags for used props cross to the worker.
export function propGeometry(map){
 const rows=new Map()
 for(const f of map.fixtures??[]){
  const o=props.get(f.asset)
  if(o&&(o.collision==='footprint'||f.blocksMovement===true))rows.set(o.id,{id:o.id,mount:o.mount,tags:o.tags,physicalSizeFeetXYZ:o.physicalSizeFeetXYZ,collision:o.collision})
 }
 return [...rows.values()]
}
export function workerProps(rows=[]){
 props.clear()
 for(const o of rows)if(isProp(o.id))props.set(o.id,o)
}
