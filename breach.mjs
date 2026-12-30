// Stations are cumulative along the wall, heights relative to its base.
export function validCut(o,op){
 const rows=op.breach?.profile
 if(!Array.isArray(rows)||rows.length<2||rows.length>2048||!Number.isFinite(op.width)||op.width<=0||
    !Number.isFinite(op.distance)||Math.abs(rows[0]?.y)>1e-6||Math.abs(rows.at(-1)?.y-o.rise)>1e-6)return false
 const lo=op.distance-op.width/2,hi=lo+op.width
 if(!Array.isArray(o.points)||op.window||op.height!==o.rise||o.rise<1||
    (op.breach.seed!=null&&!Number.isFinite(op.breach.seed)))return false
 let offset=0,found=false
 for(let i=0;i<o.points.length;i++){
  const a=o.points[i],b=o.points[i+1]??(o.closed?o.points[0]:null)
  if(!a||!b)break
  const next=offset+Math.hypot(b.x-a.x,b.y-a.y)
  if(lo>=offset&&hi<=next)found=true
  offset=next
 }
 if(!found||o.openings.some(v=>v&&v!==op&&Math.abs(v.distance-op.distance)<(v.width+op.width)/2-1e-6))return false
 return rows.every((p,i)=>p&&[p.left,p.right,p.y].every(Number.isFinite)&&p.left<=p.right&&
  p.left>=lo-1e-6&&p.right<=hi+1e-6&&(!i||p.y>rows[i-1].y))
}
// Reserve a little intact masonry on both sides so even a perfectly
// vertical break owns its exposed edges. Never borrow a neighbour's span.
export function cutWidth(o,op,at,len){
 const t=op.distance-at,half=op.width/2
 let margin=Math.min(.64,t-half-.55,len-t-half-.55)
 for(const other of o.openings)if(other!==op)
  margin=Math.min(margin,(Math.abs(other.distance-op.distance)-half-other.width/2)*.45)
 return op.width+2*Math.max(0,margin)
}
export function aperture(op,y){
 const rows=op.breach.profile
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i]
  if(y>b.y)continue
  const t=Math.max(0,(y-a.y)/(b.y-a.y))
  return [a.left+t*(b.left-a.left),a.right+t*(b.right-a.right)]
 }
 return [op.distance,op.distance]
}

// In wall coordinates each side is a trapezoid extruded through one foot.
// Clip the swept cylinder to each vertical band. Between knot crossings
// its projected overlap is a rectangle with linearly moving boundaries.
export function breachHit(e,a,b,r=0,h=0){
 const {rows,lo,width}=e.cut
 const c=(e.b.x-e.a.x)/width,s=(e.b.z-e.a.z)/width
 const x=(a.x-e.a.x)*c+(a.z-e.a.z)*s,z=(a.z-e.a.z)*c-(a.x-e.a.x)*s
 const dx=(b.x-a.x)*c+(b.z-a.z)*s,dz=(b.z-a.z)*c-(b.x-a.x)*s
 const y=a.y-e.base,dy=b.y-a.y,pad=h>0?.0005:0
 if(Math.min(z,z+dz)>.5+r||Math.max(z,z+dz)<-.5-r||
    Math.min(x,x+dx)>width+r||Math.max(x,x+dx)<-r)return false
 for(let i=1;i<rows.length;i++){
  const p=rows[i-1],q=rows[i]
  if(Math.max(y,y+dy)+h-pad<p.y||Math.min(y,y+dy)+pad>q.y)continue
  const times=[0,1]
  if(dy)for(const height of [p.y,q.y]){
   for(const v of [height-y-pad,height-y-h+pad]){
    const t=v/dy
    if(t>0&&t<1)times.push(t)
   }
  }
  times.sort((a,b)=>a-b)
  for(let j=1;j<times.length;j++){
   const t=times[j-1],u=times[j],mid=y+dy*(t+u)/2
   if(mid+pad>q.y||mid+h-pad<p.y)continue
   const side=(t,key,upper)=>{
    const f=(y+dy*t+(upper?h-pad:pad)-p.y)/(q.y-p.y)
    return p[key]-lo+Math.max(0,Math.min(1,f))*(q[key]-p[key])
   }
   const l=q.left>p.left,right=q.right<p.right
   const X=x+t*dx,U=x+u*dx,Z=z+t*dz,V=z+u*dz
   const L=side(t,'left',l),M=side(u,'left',l),R=side(t,'right',right),S=side(u,'right',right)
   if((L>1e-8||M>1e-8)&&sweep(X,U,Z,V,0,0,L,M,r))return true
   if((R<width-1e-8||S<width-1e-8)&&sweep(X,U,Z,V,R,S,width,width,r))return true
  }
 }
 return false
}
// Squared distance to the rectangle is quadratic between side crossings.
function sweep(x,u,z,v,l,m,r,s,radius){
 const cuts=[0,1]
 function split(a,b){if(a*b<0)cuts.push(a/(a-b))}
 split(x-l,u-m);split(x-r,u-s);split(z+.5,v+.5);split(z-.5,v-.5)
 cuts.sort((a,b)=>a-b)
 let px,pz
 for(const t of cuts){
  const X=x+t*(u-x),Z=z+t*(v-z)
  const a=X-Math.max(l+t*(m-l),Math.min(r+t*(s-r),X)),b=Z-Math.max(-.5,Math.min(.5,Z))
  if(a*a+b*b<=radius*radius+1e-14)return true
  if(px!=null){
   const dx=a-px,dz=b-pz,k=-(px*dx+pz*dz)/(dx*dx+dz*dz)
   if(k>0&&k<1&&(px+k*dx)**2+(pz+k*dz)**2<=radius*radius+1e-14)return true
  }
  px=a;pz=b
 }
 return false
}
