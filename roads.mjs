import * as T from './three.module.js'

// One field on the actual terrain. Max dirt coverage makes crossings
// independent of stroke order. An edge near .5 leaves room for soft shoulders.
const types=['dirt','gravel','stone']
// Locate actual centerline contacts. Mere proximity, even on parallel paths,
// must never open up a new shortcut. Work only inside small junction patches.
function junctions(roads){
 const found=new Map(),segments=[]
 for(const road of roads){
  const start=segments.length
  for(let i=1;i<road.points.length;i++){
   const a=road.points[i-1],b=road.points[i]
   if(![a?.x,a?.y,b?.x,b?.y].every(Number.isFinite))continue
   const u=b.x-a.x,v=b.y-a.y,len=u*u+v*v
   if(len<1e-10)continue
   const minX=Math.min(a.x,b.x)-1e-6,maxX=Math.max(a.x,b.x)+1e-6
   const minY=Math.min(a.y,b.y)-1e-6,maxY=Math.max(a.y,b.y)+1e-6
   for(let j=0;j<start;j++){
    const o=segments[j]
    if(o.maxX<minX||o.minX>maxX||o.maxY<minY||o.minY>maxY)continue
    const dx=o.a.x-a.x,dy=o.a.y-a.y
    const det=u*o.v-v*o.u
    let t
    if(Math.abs(det)>1e-9){
     const s=(dx*v-dy*u)/det
     if(s< -1e-6||s>1.000001)continue
     t=(dx*o.v-dy*o.u)/det
     if(t< -1e-6||t>1.000001)continue
    }else{
     // A straight handoff between collinear paths still needs a material mix.
     if(Math.abs(dx*v-dy*u)>.00001)continue
     const p=(dx*u+dy*v)/len,q=p+(o.u*u+o.v*v)/len
     if(Math.min(p,q)>1.000001||Math.max(p,q)< -1e-6)continue
     t=Math.min(1,Math.max(0,Math.min(p,q)))
    }
    const x=Math.round((a.x+t*u)*10000)/10000,y=Math.round((a.y+t*v)*10000)/10000
    const key=x+','+y
    const node=found.get(key)??{x,y,arms:new Set()}
    // Collinear extensions keep their tracks across the join.
    if(Math.abs(det)>.0001*Math.sqrt(len*(o.u*o.u+o.v*o.v)))node.turn=true
    node.arms.add(road).add(o.road);found.set(key,node)
   }
   segments.push({a,u,v,road,minX,maxX,minY,maxY})
  }
 }
 return [...found.values()].sort((a,b)=>a.x-b.x||a.y-b.y)
}
const clamp=x=>Math.min(1,Math.max(0,x))
function smooth(x){x=clamp(x);return x*x*(3-2*x)}
function soften(data,width,height,sx,sy,t,roads){
 for(const node of junctions(roads)){
  const w=Math.max(...Array.from(node.arms,l=>l.radius)),reach=Math.min(40,w*3.4)
  const arms=[]
  for(const l of node.arms){
   const parts=[]
   for(let i=1;i<l.points.length;i++){
    const a=l.points[i-1],b=l.points[i]
    if(![a?.x,a?.y,b?.x,b?.y].every(Number.isFinite))continue
    if(Math.min(a.x,b.x)>node.x+2*reach||Math.max(a.x,b.x)<node.x-2*reach||Math.min(a.y,b.y)>node.y+2*reach||Math.max(a.y,b.y)<node.y-2*reach)continue
    const u=b.x-a.x,v=b.y-a.y,len=u*u+v*v
    if(len>1e-10)parts.push({a,u,v,len})
   }
   arms.push({parts,r:l.radius})
  }
  const cx=node.x-t.west,cy=node.y-t.south
  const left=Math.max(0,Math.floor((cx-reach)*sx)),right=Math.min(width,Math.ceil((cx+reach)*sx))
  const top=Math.max(0,Math.floor((cy-reach)*sy)),end=Math.min(height,Math.ceil((cy+reach)*sy))
  for(let row=top;row<end;row++)for(let col=left;col<right;col++){
   const x=(col+.5)/sx+t.west,y=(row+.5)/sy+t.south
   const blend=smooth((reach-Math.hypot(x-node.x,y-node.y))/(reach*.48))
   if(!blend)continue
   let coverage=0
   for(const arm of arms){
    let best=Infinity
    for(const {a,u,v,len} of arm.parts){
     const dx=x-a.x,dy=y-a.y,s=clamp((dx*u+dy*v)/len)
     const px=dx-s*u,py=dy-s*v,d=px*px+py*py
     if(d<best){best=d;arm.px=px;arm.py=py}
    }
    const r=arm.r,gap=Math.sqrt(best)
    arm.gap=gap;arm.inset=r-gap
    const fade=Math.max(.38,Math.min(1.25,.24*r))
    coverage=Math.max(coverage,clamp(.5+.5*arm.inset/fade))
   }
   // Smooth union only where the nearest points pull in different directions.
   // This rounds the two inside corners of a T without bulging its far side.
   for(let i=1;i<arms.length;i++)for(let j=0;j<i;j++){
    const a=arms[i],b=arms[j],r=Math.min(a.r,b.r)
    if(a.gap*b.gap<1e-7)continue
    const cos=(a.px*b.px+a.py*b.py)/(a.gap*b.gap)
    const k=1.96*r*clamp(1-cos)
    if(k<.001)continue
    const h=Math.max(0,k-Math.abs(a.inset-b.inset))
    const inset=Math.max(a.inset,b.inset)+.25*h*h/k
    coverage=Math.max(coverage,clamp(.5+.5*inset/Math.max(.55,Math.min(1.5,.34*r))))
   }
   const offset=2*(row*width+col)
   if(!coverage)continue
   data[offset]=Math.round(Math.max(data[offset],255*coverage*blend))
   // Fade the tracks only where two approaches actually share ground.
   // Min is idempotent when T and X patches overlap. Never interpolate a
   // distance through the rut threshold here (it creates rings).
   if(!node.turn)continue
   let first=0,second=0
   for(const arm of arms){
    const traffic=smooth(1-arm.gap/(arm.r+1.35*w))
    second=Math.max(second,Math.min(first,traffic))
    first=Math.max(first,traffic)
   }
   data[offset+1]=Math.min(data[offset+1],Math.round(255*(1-blend*second)))
  }
 }
}


// Extend the terminal tangent beyond a map seam. This keeps the entire
// diagonal cross-section at the boundary without changing the saved path.
export function continued(t,l){
 if(l.closed||!Array.isArray(l.points)||l.points.length<2)return l
 const edge=(a,b)=>{
  if(!a||!b||Math.min(Math.abs(a.x-t.west),Math.abs(a.x-t.west-t.w),Math.abs(a.y-t.south),Math.abs(a.y-t.south-t.h))>.0001)return
  const x=a.x-b.x,y=a.y-b.y,d=Math.hypot(x,y)
  if(d>1e-5)return {x:a.x+x*(4*l.radius+4)/d,y:a.y+y*(4*l.radius+4)/d}
 }
 const pts=l.points,start=edge(pts[0],pts[1]),end=edge(pts.at(-1),pts.at(-2))
 if(!start&&!end)return l
 return {...l,points:[...(start?[start]:[]),...pts,...(end?[end]:[])]}
}
// World-space soil firmness. Broad patches interrupt both ruts while
// smaller ones wear one side away. Evaluate once when building the mask.
function sample(x,z){
 let h=Math.imul(x,1597334677)^Math.imul(z,3812015801)
 h=Math.imul(h^(h>>>16),0x7feb352d)
 return ((h^(h>>>15))>>>0)/4294967296
}
function patch(x,z){
 const i=Math.floor(x),j=Math.floor(z),a=smooth(x-i),b=smooth(z-j)
 return (1-b)*((1-a)*sample(i,j)+a*sample(i+1,j))+b*((1-a)*sample(i,j+1)+a*sample(i+1,j+1))
}
function wheel(value,x,z){
 if(value<65||value>221)return 0
 const bed=patch(.063*x+.047*z+27,.063*z-.047*x-13)
 const grit=patch(x*.36-21,z*.36+37)
 const pressure=smooth((.62*bed+.38*grit-.31)*2.8)
 if(!pressure)return 0
 const drift=patch(x*.14+53,z*.14-41)-.5
 const d=Math.abs(value/255-.56+.129*drift)
 return Math.round(255*pressure*(.68*smooth(1-d/(.13+.11*grit))+.32*smooth(1-d/.075)))
}
export function roadField(t){
 if(!Array.isArray(t.layers)||![t.w,t.h,t.west,t.south].every(Number.isFinite)||t.w<1||t.h<1)return null
 const eligible=t.layers.filter(l=>l?.tool==='Road'&&types.includes(l.surface)&&Array.isArray(l.points)&&l.points.length>1&&Number.isFinite(l.radius)&&l.radius>0&&l.radius<=100)
 if(!eligible.length)return null
 // Retracing the same sampled curve must not treat every knot as a
 // new junction. Compare both directions without changing saved points.
 const seen=new Set()
 const roads=eligible.length===1?eligible:eligible.filter(l=>{
  const points=l.points.map(p=>p?.x+','+p?.y)
  const a=points.join(';'),b=points.reverse().join(';')
  const key=l.radius+':'+!!l.closed+':'+(a<b?a:b)
  if(seen.has(key))return false
  seen.add(key)
  return true
 })
 const density=Math.min(5,1536/Math.max(t.w,t.h))
 const width=Math.ceil(t.w*density),height=Math.ceil(t.h*density)
 const sx=width/t.w,sy=height/t.h,data=new Uint8Array(width*height*2)
 for(const road of roads){
  const l=continued(t,road),r=l.radius,fade=Math.max(.38,Math.min(1.25,.24*r)),extent=r+fade
  const total=l.points.reduce((n,p,i)=>i?n+(Math.hypot(p?.x-l.points[i-1]?.x,p?.y-l.points[i-1]?.y)||0):0,0)
  const taper=Math.min(total*.48,Math.max(1.5,1.25*r))
  let along=0
  for(let i=1;i<l.points.length;i++){
   const a=l.points[i-1],b=l.points[i]
   if(![a?.x,a?.y,b?.x,b?.y].every(Number.isFinite))continue
   const x=a.x-t.west,y=a.y-t.south,u=b.x-t.west,v=b.y-t.south
   const dx=u-x,dy=v-y,len=dx*dx+dy*dy
   if(len<1e-10)continue
   const length=Math.sqrt(len),start=along;along+=length
   const left=Math.max(0,Math.floor((Math.min(x,u)-extent)*sx))
   const right=Math.min(width,Math.ceil((Math.max(x,u)+extent)*sx))
   const top=Math.max(0,Math.floor((Math.min(y,v)-extent)*sy))
   const end=Math.min(height,Math.ceil((Math.max(y,v)+extent)*sy))
   // Limit a long diagonal to the span this scanline can actually touch.
   for(let row=top;row<end;row++){
    const py=(row+.5)/sy-y
    let lo=left,hi=right
    if(Math.abs(dy)>.001){
     const center=x+py*dx/dy,spread=extent*Math.sqrt(len)/Math.abs(dy)
     lo=Math.max(left,Math.floor((center-spread)*sx))
     hi=Math.min(right,Math.ceil((center+spread)*sx))
    }
    for(let col=lo;col<hi;col++){
     const px=(col+.5)/sx-x
     const s=Math.max(0,Math.min(1,(px*dx+py*dy)/len))
     const ex=px-dx*s,ey=py-dy*s,d2=ex*ex+ey*ey
     if(d2>=extent*extent)continue
     const offset=2*(row*width+col),gap=Math.sqrt(d2)
     // Fade along the track as well as across it, even on densely sampled curves.
     const m=start+s*length
     const endWear=l.closed?1:smooth((Math.min(m,total-m)+r-.78*gap)/(taper+r))
     data[offset]=Math.max(data[offset],Math.round(255*endWear*clamp(.5+.5*(r-gap)/fade)))
     data[offset+1]=Math.max(data[offset+1],Math.round(255*(1-gap/extent)))
    }
   }
  }
 }
 // Convert nearest centerline distance to wheel wear before combining
 // junctions and before mip filtering. Reuse the existing RG texture.
 for(let row=0;row<height;row++)for(let col=0;col<width;col++){
  const i=2*(row*width+col)+1
  if(data[i])data[i]=wheel(data[i],t.west+(col+.5)/sx,t.south+(row+.5)/sy)
 }
 if(roads.length>1)soften(data,width,height,sx,sy,t,roads)
 // Perturb the final union, never individual strokes. A shift of .15
 // in the feather changes a typical radius by at most seven percent.
 for(let row=0;row<height;row++)for(let col=0;col<width;col++){
  const i=2*(row*width+col),v=data[i]/255
  if(v===0||v===1)continue
  const x=t.west+(col+.5)/sx,z=t.south+(row+.5)/sy
  const shift=.081*Math.sin(.314*x+.23*z)+.052*Math.sin(.53*z-.19*x)+.026*Math.sin(.91*x-.83*z)
  data[i]=Math.round(255*(v+4*v*(1-v)*shift))
 }
 return {data,width,height}
}

// Sparse hoof impressions. Store a center and heading per touched cell,
// so close views can shade a curved shoe even on coarse terrain masks.
export function hoofField(t){
 const cell=Math.max(1,Math.ceil(Math.max(t.w,t.h)/1024))
 const width=Math.ceil(t.w/cell),height=Math.ceil(t.h/cell)
 const data=new Uint8Array(width*height*4),paths=new Map()
 for(const l of t.layers){
  if(l?.tool!=='Road'||!types.includes(l.surface)||!Array.isArray(l.points)||!(l.radius>0&&l.radius<=100))continue
  const pts=l.points.filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y))
  if(pts.length<2)continue
  const key=pts.map(p=>p.x+','+p.y),a=key.join(';'),b=key.reverse().join(';')
  paths.set((a<b?a:b)+':'+l.radius,{pts:a<b?pts:pts.reverse(),r:l.radius})
 }
 for(const key of [...paths.keys()].sort()){
  const {pts,r}=paths.get(key)
  let seed=193
  for(let j=0;j<key.length;j++)seed=Math.imul(seed^key.charCodeAt(j),16777619)
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  let run=0,offset=0,next=1.3+random()*3,side=1,along=0,budget=8*(width+height)+512
  for(let j=1;j<pts.length;j++){
   const a=pts[j-1],b=pts[j],dx=b.x-a.x,dz=b.y-a.y,len=Math.hypot(dx,dz)
   if(!len||!Number.isFinite(len))continue
   const ux=dx/len,uz=dz/len
   for(;next<along+len&&budget-- > 0;next+=1.46+1.15*random()){
    // Short traces in soft ground, separated by stretches of hard dirt.
    if(run===0){
     run=2+Math.floor(random()*4)
     offset=(random()-.5)*Math.min(1.6,r*.44)
     if(next>5){next+=3+random()*9;continue}
    }
    run--
    side=-side
    const drift=(offset+side*.33+.21*Math.sin(next*.33)+.32*(random()-.5))*Math.min(1,r*.43)
    const angle=Math.atan2(uz,ux)+.52*(random()-.5)
    if(random()<.15||r<.8)continue
    const x=(a.x+ux*(next-along)-uz*drift-t.west)/cell,z=(a.y+uz*(next-along)+ux*drift-t.south)/cell
    const span=.48/cell
    const x0=Math.max(0,Math.floor(x-span)),x1=Math.min(width-1,Math.floor(x+span))
    const z0=Math.max(0,Math.floor(z-span)),z1=Math.min(height-1,Math.floor(z+span))
    // Reserve the entire footprint, including at forks. Never crop an
    // earlier impression or stack two on the same patch of ground.
    let busy=false
    for(let v=z0;v<=z1;v++)for(let u=x0;u<=x1;u++)if(data[4*(v*width+u)+2]||data[4*(v*width+u)+3])busy=true
    if(busy)continue
    for(let v=z0;v<=z1;v++)for(let u=x0;u<=x1;u++){
     const i=4*(v*width+u)
     data[i]=Math.round((x-u+.5)*127)
     data[i+1]=Math.round((z-v+.5)*127)
     data[i+2]=Math.round(128+127*Math.cos(angle))
     data[i+3]=Math.round(128+127*Math.sin(angle))
    }
   }
   along+=len
  }
 }
 return {data,width,height,cell}
}
export function roadMap(t,mat){
 const f=roadField(t)
 if(!f)return null
 const map=new T.DataTexture(f.data,f.width,f.height,T.RGFormat)
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
 map.generateMipmaps=true;map.needsUpdate=true
 const h=hoofField(t),prints=new T.DataTexture(h.data,h.width,h.height,T.RGBAFormat)
 prints.needsUpdate=true
 mat.addEventListener('dispose',()=>{map.dispose();prints.dispose()})
 return {hoofMask:{value:prints},hoofCell:{value:h.cell},roadMask:{value:map},roadBounds:{value:new T.Vector4(t.west,t.south,1/t.w,1/t.h)}}
}
export const roadShader=`
 if(reliefSurface>.5){
  vec2 roadP=vec2(loc.x,-loc.z);
  vec4 field=texture(roadMask,(roadP-roadBounds.xy)*roadBounds.zw);
  float reach=field.r;
  vec2 dxRoad=dFdx(roadP),dyRoad=dFdy(roadP);
  if(reach>.002){
   // Both scales stay in world feet through bends, forks and crossings.
   vec2 roadUV=roadP*.105+.046*sin(roadP.yx*.71);
   vec2 fineUV=roadP*.233+vec2(.41,.68)+.023*sin(roadP.yx*1.32);
   vec3 soil=reliefReady[1]>.5?textureGrad(reliefBase,vec3(roadUV,1.),dxRoad*.105,dyRoad*.105).rgb:vec3(.24,.145,.074);
   vec3 chip=reliefReady[2]>.5?textureGrad(reliefBase,vec3(roadP*.135,2.),dxRoad*.135,dyRoad*.135).rgb:vec3(.33,.30,.26);
   float grit=clamp((chip.g-.21)*2.6+(soil.g-.14)*1.4,-.42,.42);
   float weight=smoothstep(.035,.95,reach+grit*.6*smoothstep(.0,.24,reach));
   vec3 fine=reliefReady[1]>.5?textureGrad(reliefBase,vec3(fineUV,1.),dxRoad*.233,dyRoad*.233).rgb:soil;
   float compression=smoothstep(.03,.32,fine.g+.12*grit);
   float rut=field.g*clamp(1.27-grit*.72-.53*compression,.44,1.);
   trackWet=weight*(.032+.17*rut);
   float shoulder=1.-smoothstep(.3,.93,reach);
   float chips=smoothstep(.055,.165,fine.g-soil.g*.54-.04)*(.86-.54*rut);
   float wear=clamp(.5+(fine.g-.16)*3.8+grit*.72,0.,1.);
   vec3 roadDirt=mix(soil*vec3(1.32,1.05,.85),vec3(.36,.21,.104),.28)*(.91-.32*rut+.24*grit+.18*wear-.13*shoulder);
   roadDirt=mix(roadDirt,fine*vec3(1.23,1.09,.96),chips);
   roadDirt*=mix(vec3(.88,.86,.89),vec3(1.08,1.04,.98),wear);
   vec3 roadGrain=reliefReady[1]>.5?textureGrad(reliefData,vec3(roadUV,1.),dxRoad*.105,dyRoad*.105).rgb:vec3(.5,.5,.94);
   vec3 smallGrain=reliefReady[1]>.5?textureGrad(reliefData,vec3(fineUV,1.),dxRoad*.233,dyRoad*.233).rgb:roadGrain;
   roadGrain.rg=clamp(.502+(roadGrain.rg-.502)*(1.16-.53*rut)+(smallGrain.rg-.502)*(.36+chips),0.,1.);
   roadGrain.b=clamp(roadGrain.b-.16*rut,.58,1.);
   float footprint=max(length(dxRoad),length(dyRoad));
   if(footprint<.135){
    vec2 cellP=(roadP-roadBounds.xy)/hoofCell;
    vec4 mark=texelFetch(hoofMask,clamp(ivec2(cellP),ivec2(0),textureSize(hoofMask,0)-1),0)*255.;
    if(mark.b+mark.a>0.){
     vec2 axis=(mark.ba-128.)/127.;
     vec2 delta=(fract(cellP)+.5-mark.rg/127.)*hoofCell;
     vec2 shoe=vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));
     float d=length(vec2(max(0.,shoe.x-.024),shoe.y))+grit*.038;
     float pressure=.23+.73*fract(dot(mark.ba,vec2(.037,.153)));
     float aa=.022+footprint*.53;
     float fade=pressure*(1.-smoothstep(.033,.135,footprint))*smoothstep(-.196-aa,-.12+aa,shoe.x);
     float rim=1.-smoothstep(.018,.055+aa,abs(d-.18));
     float lip=1.-smoothstep(.005,.028+aa,abs(d-.255));
     roadDirt*=1.+fade*(.26*lip-.42*rim-.09*(1.-smoothstep(.12,.23,d)));
     roadGrain.rg+=delta*fade*(lip-rim)*.43;
    }
   }
   #ifdef GRIM_SURFACES
   if(grimActive){
    // Expose worn mineral flecks under the cool sky. Retain dark ruts,
    // irregular shoulders and the actual lighting and shadow response.
    float mineral=grimNight*(.17+.14*wear)*(1.-.35*rut);
    roadDirt*=vec3(1.27,1.46,1.56)+mineral*vec3(1.12,1.48,1.87);
   }
   #endif
   diffuseColor.rgb=mix(diffuseColor.rgb,roadDirt,weight);
   grainData=mix(grainData,roadGrain,weight);
   coat=true;
  }
 }
`
