// Mount XY maps to Three X,-Z. Keep the camera free to orbit around
// the last tile. Only the point the player is panning to is bounded.
export function mapFrame(map){
 const t=map.terrain
 if(t&&Number.isFinite(t.west)&&Number.isFinite(t.south)&&t.w>0&&t.h>0)
  return {left:t.west,right:t.west+t.w,near:-t.south,far:-t.south-t.h}
 let left=Infinity,right=-Infinity,near=-Infinity,far=Infinity
 for(const o of map.objects??[]){
  for(const p of o.points??[]){
   if(!Number.isFinite(p.x)||!Number.isFinite(p.y))continue
   left=Math.min(left,p.x);right=Math.max(right,p.x)
   near=Math.max(near,-p.y);far=Math.min(far,-p.y)
  }
 }
 return left<=right?{left,right,near,far}:null
}

export function containOrbit(box,target,eye,distance){
 if(!box)return
 const pad=Math.min(25,Math.max(10,distance*.35))
 const x=Math.min(box.right+pad,Math.max(box.left-pad,target.x))
 const z=Math.min(box.near+pad,Math.max(box.far-pad,target.z))
 if(x===target.x&&z===target.z)return
 if(eye){eye.x+=x-target.x;eye.z+=z-target.z}
 target.x=x;target.z=z
 return true
}
