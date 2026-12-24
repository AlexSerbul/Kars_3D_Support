export function terrainHeight(t,p){
 if(!t||p.x<t.west||p.z<t.south||p.x>t.west+t.w||p.z>t.south+t.h)return null
 if(!t.samples)return 0
 const x=p.x-t.west,z=p.z-t.south,i=Math.min(t.w-1,Math.floor(x)),j=Math.min(t.h-1,Math.floor(z)),u=x-i,v=z-j
 const k=i+j*(t.w+1),a=t.samples[k],b=t.samples[k+1],c=t.samples[k+t.w+1],d=t.samples[k+t.w+2]
 // Same diagonal as the rotated Three PlaneGeometry.
 return v>=u? a+(c-a)*v+(d-c)*u : a+(b-a)*u+(d-b)*v
}
export function slope(t,x,z){
 if(!t?.samples)return 0
 const i=Math.max(0,Math.min(t.w-1,Math.floor(x-t.west))),j=Math.max(0,Math.min(t.h-1,Math.floor(z-t.south)))
 const k=i+j*(t.w+1),a=t.samples[k],b=t.samples[k+1],c=t.samples[k+t.w+1],d=t.samples[k+t.w+2]
 return Math.atan(Math.max(Math.hypot(d-c,c-a),Math.hypot(b-a,d-b)))*180/Math.PI
}
export function cliff(t,x,z){
 if(!t?.samples||x<t.west||z<t.south||x>=t.west+t.w||z>=t.south+t.h)return false
 const key=Math.floor(x-t.west)+','+Math.floor(z-t.south)
 const rule=t.faces?.find(f=>f.cell===key)
 return rule?rule.mode==='Cliff':t.autoCliff!==false&&slope(t,x,z)>=(t.cliffLimit??61)
}
