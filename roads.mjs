import * as T from './three.module.js'

// One field on the actual terrain. Max coverage per material makes crossings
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
   arms.push({parts,r:l.radius,c:types.indexOf(l.surface)})
  }
  const cx=node.x-t.west,cy=node.y-t.south
  const left=Math.max(0,Math.floor((cx-reach)*sx)),right=Math.min(width,Math.ceil((cx+reach)*sx))
  const top=Math.max(0,Math.floor((cy-reach)*sy)),end=Math.min(height,Math.ceil((cy+reach)*sy))
  const weights=[0,0,0]
  for(let row=top;row<end;row++)for(let col=left;col<right;col++){
   const x=(col+.5)/sx+t.west,y=(row+.5)/sy+t.south
   const blend=smooth((reach-Math.hypot(x-node.x,y-node.y))/(reach*.48))
   if(!blend)continue
   weights.fill(0)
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
    weights[arm.c]=Math.max(weights[arm.c],smooth((arm.inset+1.15*r)/(1.95*r)))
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
   const offset=4*(row*width+col),peak=Math.max(...weights)
   if(!peak||!coverage)continue
   for(let c=0;c<3;c++){
    const f=data[offset+c]
    data[offset+c]=Math.round(Math.max(f,255*coverage*weights[c]/peak*blend))
   }
   data[offset+3]=Math.round(data[offset+3]*(1-blend)+blend*coverage*245)
  }
 }
}


export function roadField(t){
 if(!Array.isArray(t.layers)||![t.w,t.h,t.west,t.south].every(Number.isFinite)||t.w<1||t.h<1)return null
 const roads=t.layers.filter(l=>l?.tool==='Road'&&types.includes(l.surface)&&Array.isArray(l.points)&&l.points.length>1&&Number.isFinite(l.radius)&&l.radius>0&&l.radius<=100)
 if(!roads?.length)return null
 const density=Math.min(5,1536/Math.max(t.w,t.h))
 const width=Math.ceil(t.w*density),height=Math.ceil(t.h*density)
 const sx=width/t.w,sy=height/t.h,data=new Uint8Array(width*height*4)
 for(const l of roads){
  const channel=types.indexOf(l.surface),r=l.radius,fade=Math.max(.38,Math.min(1.25,.24*r)),extent=r+fade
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
     const offset=4*(row*width+col),gap=Math.sqrt(d2)
     // Fade along the track as well as across it, even on densely sampled curves.
     const m=start+s*length
     const endWear=l.closed?1:smooth((Math.min(m,total-m)+r-.78*gap)/(taper+r))
     data[offset+channel]=Math.max(data[offset+channel],Math.round(255*endWear*clamp(.5+.5*(r-gap)/fade)))
     data[offset+3]=Math.max(data[offset+3],Math.round(255*(1-gap/extent)))
    }
   }
  }
 }
 if(roads.length>1)soften(data,width,height,sx,sy,t,roads)
 return {data,width,height}
}
export function roadMap(t,mat){
 const f=roadField(t)
 if(!f)return null
 const map=new T.DataTexture(f.data,f.width,f.height)
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
 map.generateMipmaps=true;map.needsUpdate=true
 mat.addEventListener('dispose',()=>map.dispose())
 return {roadMask:{value:map},roadBounds:{value:new T.Vector4(t.west,t.south,1/t.w,1/t.h)}}
}
export const roadShader=`
 if(reliefSurface>.5){
  vec2 roadP=vec2(loc.x,-loc.z);
  vec4 field=texture(roadMask,(roadP-roadBounds.xy)*roadBounds.zw);
  float reach=max(field.r,max(field.g,field.b));
  vec2 dxRoad=dFdx(roadP),dyRoad=dFdy(roadP);
  if(reach>.002){
   vec2 roadUV=roadP*.105+.046*sin(roadP.yx*.71);
   vec3 soil=reliefReady[1]>.5?textureGrad(reliefBase,vec3(roadUV,1.),dxRoad*.105,dyRoad*.105).rgb:vec3(.24,.145,.074);
   vec3 chip=reliefReady[2]>.5?textureGrad(reliefBase,vec3(roadP*.135,2.),dxRoad*.135,dyRoad*.135).rgb:vec3(.33,.30,.26);
   float grit=clamp((chip.g-.21)*2.6+(soil.g-.14)*1.4,-.42,.42);
   // Premix the three finishes independently of total track coverage.
   vec3 ratio=field.rgb/max(.001,reach);
   vec3 pigment=ratio*ratio*(vec3(1.)+grit*vec3(-.65,.18,.65));
   vec3 edge=vec3(0.,pigment.g/max(.0001,pigment.r+pigment.g),pigment.b/max(.0001,dot(pigment,vec3(1.))));
   float weight=smoothstep(.035,.95,reach+grit*.6*smoothstep(.0,.24,reach));
   float rut=1.-smoothstep(.03,.145,abs(field.a-.56+grit*.08));
   vec3 roadDirt=mix(soil*vec3(1.32,1.05,.85),vec3(.36,.21,.104),.28)*(.98-.23*rut+.14*grit);
   vec3 roadGravel=mix(mix(chip,vec3(dot(chip,vec3(.28,.62,.1))),.7)*vec3(1.19,1.2,1.18),roadDirt,.09)*(1.-.08*rut);
   vec3 roadColor=mix(roadDirt,roadGravel,edge.g);
   vec3 roadGrain=reliefReady[1]>.5?textureGrad(reliefData,vec3(roadUV,1.),dxRoad*.105,dyRoad*.105).rgb:vec3(.5,.5,.94);
   if(edge.g>0.&&reliefReady[2]>.5)roadGrain=mix(roadGrain,textureGrad(reliefData,vec3(roadP*.135,2.),dxRoad*.135,dyRoad*.135).rgb,edge.g);
   if(edge.b>0.){
    vec2 paver=roadP*vec2(.72,1.16)+.042*sin(roadP.yx*2.3)+.044*grit;
    paver.x+=.5*mod(floor(paver.y),2.);
    float fleck=fract(sin(dot(floor(paver),vec2(37.37,81.79)))*4293.3);
    vec2 local=fract(paver)-.5;
    vec2 box=abs(local)-vec2(.35,.32);
    float joint=.144-length(max(box,0.))-min(max(box.x,box.y),0.);
    float aa=min(.23,max(length(dxRoad),length(dyRoad))*.55);
    float block=smoothstep(.008-aa,.065+aa,joint);
    vec3 stone=mix(vec3(.087,.066,.052),mix(chip,vec3(.255,.235,.208),.67)*(.76+.49*fleck+grit*.28),block);
    vec2 lip=normalize(local*max(box,0.)+vec2(.0001))*(1.-smoothstep(.03,.115,joint))*block;
    roadGrain=mix(roadGrain,vec3(.5+.19*lip,.85),edge.b);
    roadColor=mix(roadColor,stone,edge.b);
   }
   diffuseColor.rgb=mix(diffuseColor.rgb,roadColor,weight);
   grainData=mix(grainData,roadGrain,weight);
   coat=true;
  }
 }
`
