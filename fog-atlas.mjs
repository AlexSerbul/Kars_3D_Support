import * as T from './three.module.js'

// The CPU canvas is always complete, even if several sight results arrive
// between draws. A first upload or context restore uses that full image.
const pending=new Set()
export function discardAtlas(atlas){
 if(!atlas)return
 pending.delete(atlas)
 atlas.texture.dispose()
}
export function makeAtlas(w,h,linear){
 const image=document.createElement('canvas')
 image.width=w;image.height=h
 const texture=new T.CanvasTexture(image)
 texture.flipY=false
 texture.minFilter=texture.magFilter=linear?T.LinearFilter:T.NearestFilter
 texture.generateMipmaps=false
 const atlas={texture,ctx:image.getContext('2d'),dirty:new Map(),ready:false}
 texture.onUpdate=()=>{atlas.ready=true}
 return atlas
}
export function markBand(atlas,band,area){
 const {dirty}=atlas
 if(!dirty.has(band))dirty.set(band,area.clone())
 else dirty.get(band).union(area)
 pending.add(atlas)
}
export function uploadFog(renderer){
 // A crop copy queries WebGL unpack state synchronously. On a frame
 // rasterizing a new feather, that can wait for all pending strokes
 // before concealment. Let the normal render upload both masks together.
 const redrawEdge=[...pending].some(a=>a.texture.magFilter===T.LinearFilter)
 for(const a of pending){
  const {texture,dirty}=a,image=texture.image
  const pixels=[...dirty.values()].reduce((n,b)=>n+(b.max.x-b.min.x)*(b.max.y-b.min.y),0)
  if(a.ready){
   if(redrawEdge||!renderer.state?.activeTexture||!renderer.copyTextureToTexture||pixels>=image.width*image.height*.4||dirty.size>12){
    a.ready=false;texture.needsUpdate=true
   }else{
    // Upload an independent crop with zero unpack offsets. Avoid CPU
    // readback, which can switch a canvas to a different rasterizer.
    try{
     for(const box of dirty.values()){
      const w=box.max.x-box.min.x,h=box.max.y-box.min.y
      const crop=document.createElement('canvas')
      crop.width=w;crop.height=h
      crop.getContext('2d').drawImage(image,box.min.x,box.min.y,w,h,0,0,w,h)
      const source=new T.Texture(crop)
      // The bundled renderer binds the destination on slot zero, but
      // may skip activation when the binding is already cached there.
      // Explicitly select it so another material cannot receive the upload.
      renderer.state.activeTexture(renderer.getContext().TEXTURE0)
      try{renderer.copyTextureToTexture(source,texture,null,box.min,0,0)}
      finally{source.dispose()}
     }
    }catch{
     a.ready=false;texture.needsUpdate=true
    }
   }
  }
  dirty.clear()
 }
 pending.clear()
}