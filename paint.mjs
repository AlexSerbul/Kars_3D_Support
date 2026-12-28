import * as T from './three.module.js'

export const soils=['grass','earth','gravel','heath','shale']
const clamp=x=>Math.max(0,Math.min(1,x))
// One coverage sample per stroke, even where the pointer pauses or doubles back.
// The remaining weight belongs to the original (possibly tinted) soil.
export function paintField(t,cache){
 if(!Array.isArray(t.layers)||![t.w,t.h,t.west,t.south].every(Number.isFinite)||t.w<1||t.h<1)return null
 const density=Math.min(6,1536/Math.max(t.w,t.h))
 const width=Math.ceil(t.w*density),height=Math.ceil(t.h*density),size=width*height
 const sx=width/t.w,sy=height/t.h
 let rgba,shale,coverage,touched
 const strokes=t.layers.filter(l=>l?.tool==='Paint')
 const keys=cache&&strokes.map(l=>JSON.stringify(l))
 const bounds=cache&&JSON.stringify([t.w,t.h,t.west,t.south,t.surface])
 // A retained mesh owns this cache. Never trust object identity across in-place
 // edits. Undo, reorder, or a changed prefix must replay from clean soil.
 const append=cache&&cache.bounds===bounds&&cache.keys.every((key,i)=>keys[i]===key)
 let soilDirty=false,shaleDirty=false
 if(append)({rgba,shale,coverage,touched}=cache)
 for(let index=append?cache.keys.length:0;index<strokes.length;index++){
  const l=strokes[index]
  const k=soils.indexOf(l.surface),r=l.radius,pts=l.points,alpha=l.opacity??1,hard=l.hardness??.5
  if(k<0&&(l.surface!=='erase'||!rgba))continue
  if(![alpha,hard,r].every(Number.isFinite)||r<=0||r>100||alpha<=0||!Array.isArray(pts)||!pts.length||
    pts.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y)))continue
  if(!rgba){
   rgba=new Uint8Array(size*4);shale=new Uint8Array(size)
   coverage=new Uint8Array(size);touched=new Uint32Array(Math.min(size,16384))
  }
  let count=0
  const feather=Math.max(.00001,r*(1-clamp(hard)))
  for(let j=pts.length===1?0:1;j<pts.length;j++){
   const a=pts[j?j-1:0],b=pts[j],x=a.x-t.west,y=a.y-t.south
   const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy||1
   const top=Math.max(0,Math.floor((y+Math.min(0,dy)-r)*sy))
   const end=Math.min(height,Math.ceil((y+Math.max(0,dy)+r)*sy))
   for(let row=top;row<end;row++){
    const v=(row+.5)/sy-y
    const left=dy?dx*clamp((v-r)/dy):0,right=dy?dx*clamp((v+r)/dy):dx
    const lo=Math.max(0,Math.floor((x+Math.min(left,right)-r)*sx))
    const hi=Math.min(width,Math.ceil((x+Math.max(left,right)+r)*sx))
    for(let col=lo;col<hi;col++){
     const u=(col+.5)/sx-x,s=clamp((u*dx+v*dy)/len)
     const d=clamp((r-Math.sqrt((u-s*dx)**2+(v-s*dy)**2))/feather)
     const w=Math.round(255*clamp(alpha)*d*d*(3-2*d)),i=row*width+col
     if(w>coverage[i]){
      if(!coverage[i]){
       if(count===touched.length){
        const larger=new Uint32Array(Math.min(size,count*2))
        larger.set(touched);touched=larger
       }
       touched[count++]=i
      }
      coverage[i]=w
     }
    }
   }
  }
  for(let j=0;j<count;j++){
   const i=touched[j],w=coverage[i],keep=1-w/255
   // Any brush can attenuate either mask. Compare the quantized results.
   for(let c=0;c<4;c++){
    const p=i*4+c,next=Math.round(rgba[p]*keep)+(k===c?w:0)
    if(rgba[p]!==next){rgba[p]=next;soilDirty=true}
   }
   const next=Math.round(shale[i]*keep)+(k===4?w:0)
   if(shale[i]!==next){shale[i]=next;shaleDirty=true}
   coverage[i]=0
  }
 }
 if(cache){
  // Large imported strokes should not reserve a full canvas of indices forever.
  if(touched?.length>131072)touched=new Uint32Array(16384)
  Object.assign(cache,{bounds,keys,rgba,shale,coverage,touched})
 }
 if(!rgba)return null
 return {width,height,rgba,shale,soilDirty,shaleDirty,grass(x,z){
  const i=Math.floor((z-t.south)*sy)*width+Math.floor((x-t.west)*sx),j=i*4
  return (t.surface??'grass')==='grass'?clamp(1-(rgba[j+1]+rgba[j+2]+rgba[j+3]+shale[i])/255):rgba[j]/255
 }}
}
export function paintMap(t,f,mat){
 if(!f)return null
 function mask(data,format){
  const tex=new T.DataTexture(data,f.width,f.height,format)
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true;tex.needsUpdate=true
  mat.addEventListener('dispose',()=>tex.dispose())
  return {value:tex}
 }
 return {soilMask:mask(f.rgba,T.RGBAFormat),shaleMask:mask(f.shale,T.RedFormat),
  soilBounds:{value:new T.Vector4(t.west,t.south,1/t.w,1/t.h)}}
}

// Replay creates fresh buffers. Compare against the previous texture before
// rebinding, including when a removed stroke leaves a completely empty mask.
export function updatePaintMap(map,field){
 function update(tex,data,dirty){
  const prior=tex.image.data
  if(prior!==data){
   tex.image.data=data
   dirty=prior.length!==data.length
   for(let i=0;!dirty&&i<data.length;i++)dirty=prior[i]!==data[i]
  }
  if(dirty)tex.needsUpdate=true
  return dirty
 }
 const soil=update(map.soilMask.value,field.rgba,field.soilDirty)
 const shale=update(map.shaleMask.value,field.shale,field.shaleDirty)
 return soil||shale
}
