export function terrainHeight(t,p,faces){
 if(!t||p.x<t.west||p.z<t.south||p.x>t.west+t.w||p.z>t.south+t.h)return null
 if(!t.samples)return 0
 const x=p.x-t.west,z=p.z-t.south,i=Math.min(t.w-1,Math.floor(x)),j=Math.min(t.h-1,Math.floor(z)),u=x-i,v=z-j
 const k=i+j*(t.w+1),a=t.samples[k],b=t.samples[k+1],c=t.samples[k+t.w+1],d=t.samples[k+t.w+2]
 const rule=faces?faces.get(i+','+j):t.faces?.find(f=>f.cell===i+','+j)
 if(rule?.mode==='Cliff'&&rule.profile>0){
  const n=8,dx=Math.min(7,Math.floor(u*n)),dz=Math.min(7,Math.floor(v*n))
  const h=(x,z)=>profileHeight(t,i,j,(x+dx)/n,(z+dz)/n,rule.profile)
  return sample(h(0,0),h(1,0),h(0,1),h(1,1),u*n-dx,v*n-dz)
 }
 return sample(a,b,c,d,u,v)
}
function sample(a,b,c,d,u,v){
 // Same diagonal as the rotated Three PlaneGeometry.
 return v>=u? a+(c-a)*v+(d-c)*u : a+(b-a)*u+(d-b)*v
}
export function slope(t,x,z){
 if(!t?.samples)return 0
 const i=Math.max(0,Math.min(t.w-1,Math.floor(x-t.west))),j=Math.max(0,Math.min(t.h-1,Math.floor(z-t.south)))
 const k=i+j*(t.w+1),a=t.samples[k],b=t.samples[k+1],c=t.samples[k+t.w+1],d=t.samples[k+t.w+2]
 return Math.atan(Math.max(Math.hypot(d-c,c-a),Math.hypot(b-a,d-b)))*180/Math.PI
}
export function cliff(t,x,z,faces){
 if(!t?.samples||x<t.west||z<t.south||x>=t.west+t.w||z>=t.south+t.h)return false
 const key=Math.floor(x-t.west)+','+Math.floor(z-t.south)
 const rule=faces?faces.get(key):t.faces?.find(f=>f.cell===key)
 return rule?rule.mode==='Cliff':t.autoCliff!==false&&slope(t,x,z)>=(t.cliffLimit??61)
}

// Shape only the interior of each one-foot cell. Unmodified boundary
// samples meet both an ordinary slope and a differently profiled neighbor.
export function profileHeight(t,i,j,u,v,amount){
 const k=i+j*(t.w+1),a=t.samples[k],b=t.samples[k+1],c=t.samples[k+t.w+1],d=t.samples[k+t.w+2]
 if(u>0&&v>0&&u<1&&v<1&&amount>0){
  const strength=(1-(1-Math.min(1,amount/.45))**3)*Math.min(1,8*u,8*v,8*(1-u),8*(1-v))
  const shelf=(s,q)=>{
   const mid=.5+.105*Math.sin(2.1*q+.6*Math.sin(q))
   const ledge=.5+.15*Math.sin(1.1*q+.8)
   const clamp=x=>Math.max(0,Math.min(1,x))
   const shaped=ledge*clamp((s-.06)/(mid-.14))+(1-ledge)*clamp((s-mid-.08)/(.86-mid))
   return s+(shaped-s)*strength
  }
  const x=shelf(u,t.south+j+v)
  v=shelf(v,t.west+i+u);u=x
 }
 return sample(a,b,c,d,u,v)
}
