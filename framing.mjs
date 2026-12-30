// Circle drafts, including older saves, only store sampled points.
// Require a consistent winding and a common radius. A shallow turn alone
// is insufficient: it could belong to an ordinary polygonal building.
export function isRing(wall){
 const p=wall.points,n=p.length
 if(!wall.closed||n<16)return false
 const a=p[0],b=p[Math.floor(n/3)],c=p[Math.floor(2*n/3)]
 const u=b.x-a.x,v=b.y-a.y,w=c.x-a.x,t=c.y-a.y,d=2*(u*t-v*w)
 if(Math.abs(d)<1e-7)return false
 const x=((u*u+v*v)*t-(w*w+t*t)*v)/d,y=((w*w+t*t)*u-(u*u+v*v)*w)/d
 const radius=Math.hypot(x,y)
 let sweep=0
 for(let i=0;i<n;i++){
  const r=p[i],q=p[(i+1)%n],ax=r.x-a.x-x,ay=r.y-a.y-y,bx=q.x-a.x-x,by=q.y-a.y-y
  if(Math.abs(Math.hypot(ax,ay)-radius)>Math.max(.002,radius*.0002))return false
  const angle=Math.atan2(ax*by-ay*bx,ax*bx+ay*by)*Math.sign(d)
  if(angle<=0||angle>.41)return false
  sweep+=angle
 }
 return Math.abs(sweep-2*Math.PI)<1e-5
}

// Plan one upright grid per straight chain, not per sampled piece or opening.
// Clip it back to the original pieces so picking, room cuts and face paint stay local.
export function framing(wall){
 const p=wall.points,n=p.length-(wall.closed?0:1),parts=[]
 let cursor=0
 for(let i=0;i<n;i++){
  const b=p[(i+1)%p.length],x=b.x-p[i].x,z=b.y-p[i].y,length=Math.hypot(x,z)
  parts.push({start:cursor,length,x:x/length,z:z/length,posts:[],braces:[]})
  cursor+=length
 }
 if(!n)return parts
 if(isRing(wall)){
  for(let i=0;i<n;i++){
   const s=parts[i],a=parts[(i+n-1)%n],b=parts[(i+1)%n]
   s.ring=true;s.head=s.tail=false;s.period=cursor
   s.startAngle=Math.atan2(s.x*a.z-s.z*a.x,s.x*a.x+s.z*a.z)/2
   s.endAngle=Math.atan2(s.x*b.z-s.z*b.x,s.x*b.x+s.z*b.z)/2
  }
  return parts
 }
 let sample=0
 for(let i=0;sample<n;i++){
  const count=wall.knots&&(wall.bends?.[i]||wall.out?.[i]||wall.in?.[(i+1)%wall.knots.length])?16:1
  for(let k=0;k<count&&sample<n;k++)parts[sample++].section=wall.sections?.[i]
 }
 const aligned=(a,b)=>a.x*b.x+a.z*b.z>.999999
 let start=0
 if(wall.closed)while(start<n&&aligned(parts[(start+n-1)%n],parts[start]))start++
 let chain=[],length=0
 function flush(){
  const openings=[]
  let lintel=0
  for(const s of chain)for(const op of wall.openings??[]){
   const t=op.distance-s.start
   if(t<0||t>=s.length)continue
   const margin=op.type==='breach'?.65:0
   if(op.type!=='breach')lintel=Math.max(lintel,(op.window?3:0)+(op.height??(op.window?4:8)))
   openings.push([s.offset+t-op.width/2-margin,s.offset+t+op.width/2+margin])
  }
  openings.sort((a,b)=>a[0]-b[0])
  // Keep matching storeys on the same rhythm where possible. Omit posts
  // near a jamb instead of trying to squeeze a short panel beside it.
  const bays=Math.max(1,Math.round((length-.55)/7.5))
  const centers=[]
  let from=0
  for(const [to,next] of [...openings,[length,length]]){
   const gap=to-from
   if(gap>=6.75){
    const bayCount=Math.max(1,Math.round(gap/7.5))
    const desired=Math.max(bayCount-1,(gap>9.5||from>0&&to<length)?1:0)
    const aligned=[]
    for(let i=1;i<bays;i++){
     const c=.275+i*(length-.55)/bays
     if(c>=from+3.15&&c<=to-3.15)aligned.push(c)
    }
    // Preserve alignment between storeys unless it leaves a crowded
    // corner or an unsupported bay. Rebalance only the affected gap.
    if(aligned.length>=desired&&aligned.length<=bayCount&&
       aligned.every((c,i)=>c-(aligned[i-1]??from)<=9.5)&&to-(aligned.at(-1)??from)<=9.5)
     centers.push(...aligned)
    else for(let i=1;i<=desired;i++)centers.push(from+i*gap/(desired+1))
   }
   from=next
  }
  // Skip the header band where it would squeeze against the top plate.
  const height=wall.rise??10
  const beam=lintel&&height-lintel>=1.55?lintel+.06:0
  const boundaries=[.275,...centers,length-.275]
  let last=-2
  for(let i=1;i<boundaries.length;i++){
   const left=boundaries[i-1]+.275,right=boundaries[i]-.275,width=right-left
   if(width<4||width>11||(beam||height-.42)-.5>2.1*width||height<6||i===last+1)continue
   if(openings.some(([a,b])=>a<right+.2&&b>left-.2))continue
   const pieces=chain.filter(s=>s.offset+s.length>left+1e-6&&s.offset<right-1e-6)
   const plaster=side=>pieces.every(s=>(s.section?.[side]??'house')==='house')
   const front=plaster('front'),back=plaster('back')
   if(!front&&!back)continue
   last=i
   for(const s of pieces)s.braces.push({left:left-s.offset,right:right-s.offset,front,back})
  }
  for(const s of chain){
   s.beam=beam
   for(const c of centers){
    const a=Math.max(0,c-.275-s.offset),b=Math.min(s.length,c+.275-s.offset)
    if(b-a>1e-6)s.posts.push([a,b])
   }
  }
  chain=[];length=0
 }
 for(let i=0;i<n;i++){
  const s=parts[(start+i)%n]
  if(chain.length&&!aligned(chain.at(-1),s))flush()
  s.head=!chain.length
  if(chain.length)chain.at(-1).tail=false
  s.tail=true;s.offset=length
  chain.push(s);length+=s.length
 }
 flush()
 return parts
}
