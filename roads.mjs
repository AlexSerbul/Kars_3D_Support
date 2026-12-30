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
const tracks=Uint8Array.from({length:256},(_,i)=>{
 const d=Math.abs(i/255-.56)
 return Math.round(255*(.68*smooth(1-d/.19)+.32*smooth(1-d/.075)))
})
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
 for(let i=1;i<data.length;i+=2)data[i]=tracks[data[i]]
 if(roads.length>1)soften(data,width,height,sx,sy,t,roads)
 return {data,width,height}
}
export function roadMap(t,mat){
 const f=roadField(t)
 if(!f)return null
 const map=new T.DataTexture(f.data,f.width,f.height,T.RGFormat)
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
 map.generateMipmaps=true;map.needsUpdate=true
 mat.addEventListener('dispose',()=>map.dispose())
 return {roadMask:{value:map},roadBounds:{value:new T.Vector4(t.west,t.south,1/t.w,1/t.h)}}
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
   float rut=field.g*clamp(1.06-grit*.7,.52,1.);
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
   #ifdef GRIM_SURFACES
   if(grimActive)roadDirt=roadDirt*vec3(1.27,1.46,1.56);
   #endif
   diffuseColor.rgb=mix(diffuseColor.rgb,roadDirt,weight);
   grainData=mix(grainData,roadGrain,weight);
   coat=true;
  }
 }
`
