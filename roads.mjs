import * as T from './three.module.js'

// One field on the actual terrain. Max coverage per material makes crossings
// independent of stroke order. An edge near .5 leaves room for soft shoulders.
const types=['dirt','gravel','stone']
export function roadField(t){
 if(!Array.isArray(t.layers)||![t.w,t.h,t.west,t.south].every(Number.isFinite)||t.w<1||t.h<1)return null
 const roads=t.layers.filter(l=>l?.tool==='Road'&&types.includes(l.surface)&&Array.isArray(l.points)&&l.points.length>1&&Number.isFinite(l.radius)&&l.radius>0&&l.radius<=100)
 if(!roads?.length)return null
 const density=Math.min(5,1536/Math.max(t.w,t.h))
 const width=Math.ceil(t.w*density),height=Math.ceil(t.h*density)
 const sx=width/t.w,sy=height/t.h,data=new Uint8Array(width*height*4)
 for(const l of roads){
  const channel=types.indexOf(l.surface),r=l.radius,fade=Math.max(.38,Math.min(1.25,.24*r)),extent=r+fade
  for(let i=1;i<l.points.length;i++){
   const a=l.points[i-1],b=l.points[i]
   if(![a?.x,a?.y,b?.x,b?.y].every(Number.isFinite))continue
   const x=a.x-t.west,y=a.y-t.south,u=b.x-t.west,v=b.y-t.south
   const dx=u-x,dy=v-y,len=dx*dx+dy*dy
   if(len<1e-10)continue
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
     data[offset+channel]=Math.max(data[offset+channel],Math.min(255,Math.round(127.5*(1+(r-gap)/fade))))
     data[offset+3]=Math.max(data[offset+3],Math.round(255*(1-gap/extent)))
    }
   }
  }
 }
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
   vec3 edge=smoothstep(vec3(.08),vec3(.93),field.rgb+grit*.54)*step(vec3(.001),field.rgb);
   // Feather the harder finish into the underlying track across a broader shoulder.
   edge.g=mix(edge.g,smoothstep(.05,1.,field.g*.78+grit*.62),edge.r*step(.001,field.g));
   edge.b=mix(edge.b,smoothstep(.06,1.,field.b*.89+grit*.58),max(edge.r,edge.g)*step(.001,field.b));
   float weight=smoothstep(.035,.95,reach+grit*.52);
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
