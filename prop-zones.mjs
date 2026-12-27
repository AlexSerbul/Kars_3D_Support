import {attachFire} from './fire.mjs'
// KARS props. Inject the renderer's Three namespace. The caller owns the GLTF template.
function rgb(hex){
 if(typeof hex!=='string'||!/^#[0-9a-f]{6}$/i.test(hex))throw new TypeError('Expected #RRGGBB')
 return hex.slice(1).match(/../g).map(s=>parseInt(s,16))
}
function tinted(T,map,parts,changes,channels){
 const canvas=document.createElement('canvas')
 canvas.width=map.image.width;canvas.height=map.image.height
 const ctx=canvas.getContext('2d')
 ctx.drawImage(map.image,0,0)
 const image=ctx.getImageData(0,0,canvas.width,canvas.height),p=image.data
 // Move the painted midtone while retaining luminance contrast and some local hue variation.
 const luma=(r,g,b)=>.2126*r+.7152*g+.0722*b
 const owners=new Uint8Array(p.length/4),palette=[]
 for(const [key,ranges] of parts){
  const src=rgb(channels.get(key).defaultColor)
  const value=changes.get(key)
  const index=palette.length
  palette.push(value?{src,dst:rgb(value),mid:luma(...src)}:null)
  if(ranges)for(let j=0;j<ranges.length;j+=2)owners.fill(index,ranges[j],ranges[j+1])
 }
 for(let i=0;i<p.length;i+=4){
  const paint=palette[owners[i/4]]
  if(!paint)continue
  const {src,dst,mid}=paint
  const d=luma(p[i],p[i+1],p[i+2])-mid
  for(let j=0;j<3;j++){
   const delta=p[i+j]-src[j]-d
   const limit=d<0?dst[j]/mid:(255-dst[j])/(255-mid)
   p[i+j]=dst[j]+d*(.36+.64*Math.min(1.45,limit))+.24*delta
  }
 }
 ctx.putImageData(image,0,0)
 const result=new T.CanvasTexture(canvas)
 for(const key of ['colorSpace','flipY','mapping','channel','wrapS','wrapT','magFilter','minFilter','anisotropy','rotation','matrixAutoUpdate'])result[key]=map[key]
 for(const key of ['offset','repeat','center','matrix'])result[key].copy(map[key])
 result.name=map.name
 return result
}
export function propInstance(T,template,entry,state){
 const object=template.clone(true),parts=new Map(),changes=new Map()
 const channels=new Map(entry.channels.map(c=>[c.id,c]))
 object.traverse(mesh=>{
  if(!mesh.isMesh)return
  const m=mesh.material,id=m.userData.karsZone??m.name
  if(!channels.has(id)||parts.has(id)||!m.map)throw Error('Unexpected material zone '+id)
  mesh.material=m.clone()
  const layers=new Map([[id,null],...Object.entries(m.userData.paintMasks??{})])
  const binding={material:mesh.material,base:m.map,layers}
  for(const key of layers.keys()){
   if(!channels.has(key)||parts.has(key))throw Error('Invalid paint mask '+key)
   parts.set(key,binding)
  }
 })
 const fire=attachFire(T,object,entry)
 if(fire&&parts.has('glass')){
  const m=parts.get('glass').material;m.transparent=true;m.depthWrite=false;m.opacity=.27
 }
 if(fire&&channels.get('flame')?.effect)parts.set('flame',{fire})
 if(parts.size!==channels.size)throw Error('Missing material zone')
 let closed=false
 function set(id,color=null){
  if(closed||!parts.has(id))throw Error('Invalid prop or zone '+id)
  const {material,base,layers}=parts.get(id),from=channels.get(id).defaultColor
  if(color!==null){rgb(color);color=color.toLowerCase()}
  if(color===from.toLowerCase())color=null
  if((changes.get(id)??null)===color)return
  const desired=new Map(changes)
  if(color)desired.set(id,color)
  else desired.delete(id)
  if(parts.get(id).fire){
   fire.tint(color)
   if(color)changes.set(id,color)
   else changes.delete(id)
   return
  }
  if(id==='glass')fire?.tint(color)
  const next=[...layers.keys()].some(k=>desired.has(k))?tinted(T,base,layers,desired,channels):base
  if(material.map!==base)material.map.dispose()
  material.map=next
  if(color)changes.set(id,color)
  else changes.delete(id)
 }
 function serialize(){return {version:1,asset:entry.id,overrides:Object.fromEntries(changes)}}
 function dispose(retire){
  if(closed)return
  closed=true
  fire?.dispose();object.removeFromParent()
  for(const {material,base} of new Set(parts.values())){
   if(!material)continue
   if(material.map!==base)material.map.dispose()
   if(retire)retire(material)
   else material.dispose()
  }
 }
 if(state!==undefined){
  try{
   if(state?.version!==1||state.asset!==entry.id||!state.overrides||typeof state.overrides!=='object'||Array.isArray(state.overrides))throw Error('Incompatible prop overrides')
   for(const [id,c] of Object.entries(state.overrides))set(id,c)
  }catch(e){dispose();throw e}
 }
 return {object,set,serialize,dispose,fire,update:seconds=>fire?.update(seconds)}
}
