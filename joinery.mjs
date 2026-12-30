import {jambWidth,sillDrop} from './framing.mjs'
import * as T from './three.module.js'

// Decorative work is batched per opening. Dimensions here are feet in a
// local frame centred horizontally at the opening and vertically at floor.
function batch(){
 const xyz=[],rgb=[],uv=[],layers=[]
 function triangle(a,b,c,color,layer,vertical=false){
  for(const p of [a,b,c]){
   xyz.push(...p)
   rgb.push(...color)
   uv.push(...(vertical?[p[1],-p[0]]:[p[0],p[1]]))
   layers.push(layer)
  }
 }
 function panel(points,inner,outer,color,layer,vertical=false){
  const low=points.map(q=>[...q,Math.min(inner,outer)])
  const high=points.map(q=>[...q,Math.max(inner,outer)])
  const face=(a,b,c)=>triangle(a,b,c,color,layer,vertical)
  // Chamfer only the exposed edges of the major stones. One extra
  // perimeter catches light along the arris without rounding the opening.
  const rim=outer>0?high:low
  const bevel=layer===2&&Math.abs(outer-inner)>.12
  const cx=points.reduce((x,p)=>x+p[0],0)/points.length
  const cy=points.reduce((y,p)=>y+p[1],0)/points.length
  const edge=bevel?rim.map(([x,y,z])=>[x+(cx-x)*.081,y+(cy-y)*.061,z]):rim
  const top=outer>0?edge:high,base=outer>0?low:edge
  if(bevel)for(const p of rim)p[2]-=Math.sign(outer)*.033
  // A strap's arrow tip is concave. Fanning it from the hinge draws
  // overlapping faces on both sides of the leaf.
  if(points.length===7){
   for(const [i,j,k] of T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(...p)),[])){
    face(top[i],top[j],top[k]);face(base[i],base[k],base[j])
   }
  }else for(let i=2;i<low.length;i++){
   face(top[0],top[i-1],top[i]);face(base[0],base[i],base[i-1])
  }
  for(let i=0;i<low.length;i++){
   const j=(i+1)%low.length
   if(bevel){
    const l=outer>0?rim:edge,r=outer>0?edge:rim
    face(l[i],l[j],r[j]);face(l[i],r[j],r[i])
   }
   face(low[i],low[j],high[j]);face(low[i],high[j],high[i])
  }
 }
 function rect(x,y,w,h,...rest){
  if(w>0&&h>0)panel([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],...rest)
 }
 function finish(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('karsJoin',new T.Int8BufferAttribute(layers,1))
  g.computeVertexNormals()
  return g
 }
 return {rect,panel,finish,triangle}
}
const iron=[.036,.029,.024],bronze=[.26,.129,.048]
export function surround(op,section,sill,head,limit,margin){
 const out=batch(),half=op.width/2,h=head-sill
 if(h<.25||half<.15)return
 const rise=op.arch?Math.min(half,h*.4):0,spring=head-rise
 const light=[1.36,1.27,1.12],oak=[.79,.62,.5]
 for(const sign of [1,-1]){
  const style=sign===1?section?.front:section?.back
  const stone=style==='stone',log=style==='log'
  const w=jambWidth(half,style,margin),layer=stone?2:1
  if(w<.09)continue
  const front=stone?.75:log?.69:.65,back=sign*.51
  const color=stone?light:log?[.64,.49,.36]:oak
  const variation=i=>color.map(n=>n*(.91+.1*Math.sin(i*17.2)))
  if(!op.window&&half>.25)out.rect(-half+.046,.004,op.width-.092,.027,sign*.018,sign*(front+.047),color,layer)
  const top=Math.max(.02,Math.min(limit-head-.01,w))
  for(const side of [-1,1]){
   const count=stone?Math.max(1,Math.round((spring-sill)/1.15)):1
   const step=(spring-sill)/count
   for(let j=0;j<count;j++){
    const breadth=w*(stone&&j%2?.87:1)
    out.rect(side<0?-half-breadth:half-.04,sill+j*step+.012,breadth+.04,step-.024,
     back,sign*(front+.014*Math.sin(j*7)),variation(j+side),layer,!stone)
   }
   if(rise&&w>.18)out.rect(side<0?-half-w:half-.04,spring-.17,w+.04,.165,sign*(front+.015),sign*(front+.083),color,layer)
   if(!stone&&w>.18){
    for(const y of [sill+.18,spring-.36])if(y>sill&&y<spring-.1)
     out.rect(side*(half+w*.42)-.054,y,.108,.108,sign*(front-.01),sign*(front+.04),iron,-1)
   }
  }
  if(!rise){
   out.rect(-half-w,head-.006,2*(half+w),top+.006,back,sign*(front+.04),color,layer)
   if(stone&&top>.2)out.rect(-w*.48,head-.005,w*.96,top-.006,sign*(front+.04),sign*(front+.095),light,layer)
  }else{
   const n=stone?Math.max(7,2*Math.floor(half*2.2)+1):16
   for(let i=0;i<n;i++){
    const key=stone&&i===(n-1)/2
    const gap=stone?.012/half:0
    const a=i*Math.PI/n+gap,b=(i+1)*Math.PI/n-gap
    const point=(u,outer)=>[-Math.cos(u)*(half+(outer?w:-.025)),spring+Math.sin(u)*(rise+(outer?top:-.025))]
    out.panel([point(a,false),point(b,false),point(b,true),point(a,true)],back,
      sign*(front+(key?.09:stone?.013*Math.cos(i):0)),key?light:variation(stone?i:1),layer)
   }
  }
  if(op.window&&sill>.24)out.rect(-half-w,sill-sillDrop,2*(half+w),sillDrop+.006,sign*.495,sign*(front+.18),color,layer)
 }
 if(op.window){
  const b=Math.min(.105,half*.14)
  out.rect(-b,sill,2*b,h,-.23,.23,[.43,.34,.28],1,true)
  for(const side of [-1,1])out.rect(side<0?-half:half-b,sill,b,spring-sill,-.21,.21,oak,1,true)
  if(rise){
   for(let i=0;i<24;i++){
    const p=(j,d)=>[-(half-d)*Math.cos(Math.PI*j/24),spring+(rise-d)*Math.sin(Math.PI*j/24)]
    out.panel([p(i,b),p(i+1,b),p(i+1,0),p(i,0)],-.20,.20,oak,1)
   }
  }
 }
 const g=out.finish()
 return g.attributes.position.count?g:null
}
export function fittings(width,height,arch,double,tint){
 const out=batch()
 const w=width/2,h=height/2
 const spring=height-(arch?Math.min(double?width:w,height*.4):0)
 const unit=Math.min(1,width/2,spring/2)
 const length=Math.min(width*.62,2.15)
 const x=w-Math.min(.62,width*.24),y=Math.min(3.5,spring*.68)-h
 for(const s of [1,-1]){
  function stud(px,py,r,raised=true){
   const points=Array.from({length:6},(_,i)=>[px+r*Math.cos(i*Math.PI/3),py+r*Math.sin(i*Math.PI/3)])
   out.panel(points,raised?s*.122:s*.089,raised?s*.154:s*.125,raised?bronze:iron,-1)
  }
  for(const pos of [.19,.85]){
   const a=-w+.07*unit,b=a+length,mid=spring*pos-h,k=.092*unit
   out.panel([[a,mid-k],[b-k,mid-k*.6],[b,mid-1.55*k],[b+1.7*k,mid],[b,mid+1.55*k],[b-k,mid+k*.6],[a,mid+k]],s*.088,s*.127,iron,-1)
   for(const f of [.12,.48,.82])stud(a+length*f,mid,.037*unit)
  }
  if(arch&&width>=2&&height>=5){
   const radius=double?width:w
   for(let i=0;i<5;i++){
    const theta=(i+.5)*Math.PI/(double?10:5)
    stud((double?w:0)-(radius-.215)*Math.cos(theta),spring-h+(height-spring-.32)*Math.sin(theta),.056,false)
   }
  }
  const r=unit*.228
  out.panel([[x-r,y],[x,y-1.36*r],[x+r,y],[x,y+1.36*r]],s*.088,s*.128,iron,-1)
  stud(x,y,.078*unit)
  const ring=new T.TorusGeometry(r,.052*unit,5,16)
  const p=ring.attributes.position
  const vertex=j=>{const i=ring.index.getX(j);return [x+p.getX(i),y-r+p.getY(i),s*.176+p.getZ(i)]}
  for(let i=0;i<ring.index.count;i+=3)out.triangle(vertex(i),vertex(i+1),vertex(i+2),[.096,.067,.034],-1)
 }
 const g=out.finish().scale(1/width,1/height,1/.18)
 if(tint!=null){
  const c=new T.Color(tint),colors=g.attributes.color
  for(let i=0;i<colors.count;i++){
   const gain=colors.getX(i)>.2?1.5:colors.getX(i)>.06?1:.67
   colors.setXYZ(i,c.r*gain,c.g*gain,c.b*gain)
  }
 }
 return g
}
// One normalized mesh per leaf. Local -X is always the hinge, including
// the right-hand leaf whose entire coordinate frame is rotated by pi.
export function grille(width,height,arch,double,tint){
 const out=batch(),w=width/2,h=height/2
 const unit=Math.min(1.45,width/2.5,height/6),gap=.035*unit
 const color=new T.Color(tint??0x474449)
 const shade=f=>[color.r*f,color.g*f,color.b*f]
 const rise=arch?Math.min(double?width:w,height*.4):0,spring=height-rise
 const top=x=>{
  const u=double?(x-w)/width:x/w
  return spring+rise*Math.sqrt(Math.max(0,1-u*u))-gap
 }
 const pin=.12*unit,frame=.21*unit,rail=.155*unit
 const n=Math.max(2,Math.min(64,Math.ceil((width-frame)/(.76*unit))))
 const extent=w-gap-frame/2
 const courses=[.09,.49,.89].map(t=>t*spring)
 for(let i=0;i<=n;i++){
  const x=extent*(2*i/n-1),post=i===0||i===n,b=post?frame:pin
  const a=x-b/2,c=x+b/2
  out.panel([[a,gap],[c,gap],[c,top(c)],[a,top(a)]],-b/2,b/2,shade(post?.77:1+.12*Math.sin(i*13)),-1)
  for(const y of courses){
   const s=post?.092*unit:.057*unit
   for(const side of [1,-1]){
    const z=side*.158*unit
    out.panel([[x-s,y],[x,y-s],[x+s,y],[x,y+s]],z,z+side*.035*unit,shade(2.15),-1)
   }
  }
 }
 for(const y of courses)out.rect(-w+gap,y-rail/2,width-2*gap,rail,-.16*unit,.16*unit,shade(.87),-1)
 // The arch follows the opening and meets its mate at the centre.
 const steps=arch?(double?12:24):1
 const station=i=>arch?(double?w:0)-(double?width:w)*Math.cos(Math.PI*i/24):i?w:-w
 for(let i=0;i<steps;i++){
  const a=Math.max(-w+gap,station(i)),b=Math.min(w-gap,station(i+1))
  if(b<=a)continue
  out.panel([[a,top(a)-rail],[b,top(b)-rail],[b,top(b)],[a,top(a)]],-.129*unit,.129*unit,shade(1.26),-1)
 }
 // A riveted lock plate and hanging pull, readable from either side.
 const r=.185*unit,x=w-gap-r*1.55,y=Math.min(spring*.49,3.8)
 out.rect(x-r*1.42,y-r*1.5,r*2.84,r*3,-.2*unit,.2*unit,shade(.68),-1)
 const ring=new T.TorusGeometry(r,.044*unit,5,16)
 const v=ring.attributes.position
 for(const s of [-1,1]){
  out.rect(x-r*.37,y-r*.37,r*.74,r*.74,s*.198*unit,s*.31*unit,shade(2.5),-1)
  const at=k=>{const j=ring.index.getX(k);return [x+v.getX(j),y-r+v.getY(j),s*.257*unit+v.getZ(j)]}
  for(let k=0;k<ring.index.count;k+=3)out.triangle(at(k),at(k+1),at(k+2),shade(2.1),-1)
 }
 ring.dispose()
 return out.finish().translate(0,-h,0).scale(1/width,1/height,1/.18)
}
