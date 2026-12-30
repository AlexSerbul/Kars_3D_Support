// Plan one upright grid per straight chain, not per sampled piece or opening.
// Clip it back to the original pieces so picking, room cuts and face paint stay local.
export function framing(wall){
 const p=wall.points,n=p.length-(wall.closed?0:1),parts=[]
 let cursor=0
 for(let i=0;i<n;i++){
  const b=p[(i+1)%p.length],x=b.x-p[i].x,z=b.y-p[i].y,length=Math.hypot(x,z)
  parts.push({start:cursor,length,x:x/length,z:z/length,posts:[]})
  cursor+=length
 }
 if(!n)return parts
 const aligned=(a,b)=>a.x*b.x+a.z*b.z>.999999
 let start=0
 if(wall.closed)while(start<n&&aligned(parts[(start+n-1)%n],parts[start]))start++
 let chain=[],length=0
 function flush(){
  const openings=[]
  for(const s of chain)for(const op of wall.openings??[]){
   const t=op.distance-s.start
   if(t<0||t>=s.length)continue
   const margin=op.type==='breach'?.65:0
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
  for(const s of chain){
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
