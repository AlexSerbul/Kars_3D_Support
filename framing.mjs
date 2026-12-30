// The surround and its supports use the same clearance, including narrow
// returns and closely spaced openings. All measurements are in feet.
export function trimMargin(openings,op,t,length){
 const half=op.width/2
 let margin=Math.min(.85,t-half-.01,length-t-half-.01)
 for(const other of openings)if(other!==op)
  margin=Math.min(margin,(Math.abs(other.distance-op.distance)-half-other.width/2)/2-.01)
 return margin
}
export function jambWidth(half,style,margin){
 const w=Math.min(margin,style==='stone'?.67:style==='log'?.42:.31,half*.43)
 return w<.09?0:w
}
export const sillDrop=.225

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
  const openings=[],frames=[]
  for(const s of chain)for(const op of wall.openings??[]){
   const t=op.distance-s.start
   if(t<0||t>=s.length)continue
   const margin=op.type==='breach'?.65:0
   frames.push({op,x:s.offset+t})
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
    const desired=Math.max(bayCount-1,(gap>=9.5||from>0&&to<length)?1:0)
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
  const height=wall.rise??10
  const boundaries=[.275,...centers,length-.275]
  // Use the whole elevation to set the rhythm, never individual sampled spans.
  const hall=length>=30&&openings.length>=2
  const upper=(wall.y??0)>=height*.75
  // Frame intermediate panels independently of the structural post grid.
  function accent(left,right,kind,direction=1){
   const pieces=chain.filter(s=>s.offset+s.length>left+1e-6&&s.offset<right-1e-6)
   const plaster=side=>pieces.every(s=>(s.section?.[side]??'house')==='house')
   const front=plaster('front'),back=plaster('back')
   if(!front&&!back)return
   for(const s of pieces)s.braces.push({kind,direction,left:left-s.offset,right:right-s.offset,front,back})
  }
  const clear=frames.every(({op})=>op.type!=='breach')
  if(clear&&height>=6){
   const piers=[]
   for(let i=1;i<openings.length;i++){
    const left=openings[i-1][1],right=openings[i][0],gap=right-left
    if(gap<2.4||gap>=6.75)continue
    // Snap near-centred piers to a shared half-bay grid across storeys.
    const mid=(left+right)/2,unit=(length-.55)/(2*bays)
    const grid=.275+Math.round((mid-.275)/unit)*unit
    const x=Math.abs(grid-mid)<=.48&&Math.min(right-grid,grid-left)>=1.12?grid:mid
    accent(x-.21,x+.21,'pier')
    piers.push([x-.21,x+.21])
   }
   // Continue the sill only as far as the next post, never through a doorway.
   const stops=[...boundaries.map(x=>[x-.275,x+.275]),...piers,...openings]
   for(const {op,x} of frames){
    if(!op.window||op.bars)continue
    const a=x-op.width/2,b=x+op.width/2
    let left,right
    for(const span of stops){
     if(span[1]<=a&&(!left||left[1]<span[1]))left=span
     if(span[0]>=b&&(!right||right[0]>span[0]))right=span
    }
    if(left&&!openings.includes(left)&&a-left[1]>.75)accent(left[1],a,'rail')
    if(right&&!openings.includes(right)&&right[0]-b>.75)accent(b,right[0],'rail')
   }
   // Window groups leave a deep unframed end next to the outermost post.
   if(openings.length)for(const side of [-1,1]){
    const jamb=side<0?openings[0][0]:openings.at(-1)[1]
    const post=side<0?(centers.filter(x=>x<jamb).at(-1)??.275)+.275:
     (centers.find(x=>x>jamb)??length-.275)-.275
    const span=Math.abs(jamb-post)
    if(span>=4.2&&span<=10)
     accent(Math.min(post,jamb+side*1.15),Math.max(post,jamb+side*1.15),'knee',side)
   }
  }
  let last=-2
  for(let i=1;i<boundaries.length;i++){
   const left=boundaries[i-1]+.275,right=boundaries[i]-.275,width=right-left
   if(width<3.9||width>11||height-.42-.5>2.35*width||height<6)continue
   if(openings.some(([a,b])=>a<right+.2&&b>left-.2))continue
   if(!openings.length&&boundaries.length===3){
    accent(left,right,'paired',i===1?-1:1)
    continue
   }
   if(i===last+1){
    if(width>=5.2)accent(left,right,'studs')
    continue
   }
   const end=i===1||i===boundaries.length-1
   const kind=hall&&end?(upper?'cross':'curve'):width>=6.5&&length>=27?'cross':'single'
   accent(left,right,kind,(left+right)<length?-1:1)
   last=i
  }
  for(const s of chain){
   // Reserve a whole panel beneath the sill, with room for adjacent trim.
   if(height>=6)for(const op of wall.openings??[]){
    if(!op.window||op.bars||op.type==='breach'||op.width<3||op.width>5.5)continue
    const at=op.distance-s.start
    if(at-op.width/2<.65||at+op.width/2>s.length-.65)continue
    const front=(s.section?.front??'house')==='house',back=(s.section?.back??'house')==='house'
    const trim=jambWidth(op.width/2,'house',trimMargin(wall.openings,op,at,s.length))
    const overhang=Math.max(.095,trim)
    if(front||back)s.braces.push({kind:'sill',frameColor:op.colors?.frame,inset:overhang+.095,drop:trim?sillDrop:.09,pattern:Math.abs(at+s.offset-length/2)<.55?'cross':upper?'v':'apron',left:at-op.width/2-overhang,right:at+op.width/2+overhang,front,back})
   }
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
