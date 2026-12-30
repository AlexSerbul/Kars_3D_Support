import {aperture} from './breach.mjs'
import {makeAtlas,discardAtlas,markBand} from './fog-atlas.mjs'
import * as T from './three.module.js'
import {roomAt,portalGraph,roomState,hasUnderground,undergroundAt,floorChanges} from './rooms.mjs'
const black=new T.MeshBasicMaterial({color:0x10121a,side:T.DoubleSide})
// A lower ceiling can be coplanar with the next walkable floor. Bias
// only the two caps in depth, keeping the extrusion closed at the seam.
const capBlack=black.clone()
capBlack.polygonOffset=true;capBlack.polygonOffsetUnits=2
const volumes=new T.Group(),count={value:0},data={value:null}
let map,states,signature,firstFrame=false,epoch=0,until=0
const interior={value:false},below={value:false},switchCount={value:0}
// Pack only mode changes. Independent from room atlas bands, including
// entirely roomless levels and fragments beyond the atlas rectangle.
const switches={value:new Float32Array(64)}
let atlas
function drop(){
 discardAtlas(atlas?.color);discardAtlas(atlas?.ramp)
 data.value=edge.value=null;atlas=null
}
const fading=new Map(),elapsed={value:0}
export function tickRooms(now){
 elapsed.value=(now-epoch)/1000
 return now<until
}
// A cold shader compile can block the first draw for longer than the
// entire reveal. Anchor that frame to submission, preserving any existing
// transition offsets. This clock affects display only.
export function roomFrameDrawn(before,now){
 if(!firstFrame)return
 firstFrame=false
 if(before>=until||now-before<100)return
 const stall=now-before
 epoch+=stall;until+=stall
 for(const item of fading.values())item.start+=stall
}
// Only opaque, active fog volumes block an interaction ray. The soft
// feather at an already known doorway is visual and cannot block input.
export function opaqueFog(ray){
 return !!map&&volumes.children.some(m=>m.visible&&m.material[0]===capBlack&&ray.intersectObject(m,false).length>0)
}
export const fogIdentity=()=>signature
// Keep a custom Region private if any part intersects unknown space.
// Work in horizontal slices separated by real room and storey heights.
export function exploredVolume(loops,bottom,top,source=map,status=states){
 if(!source)return true
 if(!loops.length||!status||!Number.isFinite(bottom)||!Number.isFinite(top)||bottom>top)return false
 const C=globalThis.ClipperLib
 if(!C)return false
 const rooms=(source.rooms??[]).filter(r=>!r.orphan&&r.top>bottom&&r.y<=top)
 const path=points=>{
  const p=points.map(v=>({X:Math.round(v.x*10000),Y:Math.round((v.z??v.y)*10000)}))
  if(!C.Clipper.Orientation(p))p.reverse()
  return p
 }
 const subject=loops.map(path)
 const cuts=[...new Set([bottom,top,...floorChanges(source.undergroundFloors),...rooms.flatMap(r=>[r.y,r.top])])].filter(v=>v>=bottom&&v<=top).sort((a,b)=>a-b)
 function overlap(paths,op){
  const clip=new C.Clipper(),out=[]
  if(!clip.AddPaths(subject,C.PolyType.ptSubject,true))return true
  clip.AddPaths(paths,C.PolyType.ptClip,true)
  const fill=C.PolyFillType.pftNonZero
  return !clip.Execute(op,out,fill,fill)||out.length>0
 }
 for(let i=0;i<Math.max(cuts.length-1,1);i++){
  const y=(cuts[i]+(cuts[i+1]??cuts[i]))/2
  const shown=[],hidden=[]
  for(const r of rooms)if(y>=r.y&&y<r.top)(status.get(r.group)>0?shown:hidden).push(path(r.points))
  if(hidden.length&&overlap(hidden,C.ClipType.ctIntersection))return false
  if(undergroundAt(source,y)&&(!shown.length||overlap(shown,C.ClipType.ctDifference)))return false
 }
 return true
}
export function known(p){
 return !map||roomState(map,states,p)!==0
}
export function refreshFog(scene,width){
 if(map)shroud(scene,map,states,width)
}
export function shroud(scene,source,status=new Map(),width=2.5){
 const walls=source?.objects?.filter(o=>o.kind==='Wall')??[]
 const leaves=source?.doors?.filter(d=>!d.open)??[]
 const key=JSON.stringify([width,source?.underground,source?.undergroundFloors,source?.revision,source?.rooms,walls,leaves,...status])
 const softness=Math.min(5,Math.max(0,width))
 if(map===source&&key===signature)return
 epoch=performance.now();until=0;elapsed.value=0
 if(!source){fading.clear();firstFrame=false}
 for(const [id,value] of status){
  const prior=states?.get(id)
  // Only known surfaces can recede into memory. Unknown is an immediate
  // cut, including reset, revocation, or removal during a transition.
  if(!value||prior==null||!prior&&value===1){fading.delete(id);continue}
  if(value===prior)continue
  const prev=fading.get(id)
  let light=Number(prior===2),black=Number(!prior)
  if(prev){
   // Resume from the currently mixed colour, even for a reversal
   // during the initial black-to-visible reveal.
   const t=Math.max(0,Math.min(1,(epoch-prev.start)/1000))
   const remain=1-t*t*(3-2*t)
   light+=(prev.light-light)*remain
   black=prev.black*remain
  }
  firstFrame=true
  fading.set(id,{start:epoch,light,black})
 }
 for(const [id,item] of fading)if(!status.has(id)||epoch>=item.start+1000)fading.delete(id)
 else until=Math.max(until,item.start+1000)
 signature=key;map=source;states=status;interior.value=hasUnderground(source)
 below.value=undergroundAt(source,-Infinity)
 const changes=floorChanges(source?.undergroundFloors)
 switchCount.value=changes.length
 switches.value.set(changes)
 for(const m of volumes.children)m.geometry.dispose()
 volumes.clear()
 scene.add(volumes)
 const rooms=(map?.rooms??[]).filter(r=>!r.orphan&&states.has(r.group))

 for(const r of rooms){
  const level=states.get(r.group)
  if(level===0){
   const shape=new T.Shape(r.points.map(p=>new T.Vector2(p.x,p.y)))
   const mesh=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:r.top-r.y,bevelEnabled:false}),[capBlack,black])
   mesh.rotation.x=-Math.PI/2
   mesh.position.y=r.y
   mesh.userData.floor=r.y
   volumes.add(mesh)
  }

 }
 if(softness&&rooms.length&&map.portals?.length)portalEdges(map,states,softness)
 enabled.value=false;count.value=0
 if(!rooms.length){drop();return}
 const bounds=new T.Box2()
 for(const r of rooms)for(const p of r.points)bounds.expandByPoint(p)
 if(softness>0&&rooms.some(r=>states.get(r.group)===0)){
  enabled.value=true;bounds.expandByScalar(softness+.5)
 }
 const x=bounds.min.x,z=bounds.min.y
 const w=Math.max(1,bounds.max.x-x),h=Math.max(1,bounds.max.y-z)
 rect.value.set(x,z,1/w,1/h)
 const heights=[...new Set(rooms.flatMap(r=>[r.y,r.top]))].sort((a,b)=>a-b)
 const bands=Math.min(heights.length-1,64)
 if(bands<1){drop();return}
 const dx=Math.min(1536,Math.ceil(w*6))
 const dy=Math.min(Math.floor(4096/bands),Math.ceil(h*6))
 const layout=JSON.stringify([interior.value,changes,x,z,w,h,heights,enabled.value,rooms.map(r=>[r.group,r.y,r.top,r.points])])
 if(layout!==atlas?.layout){
  drop()
  atlas={layout,rows:[],color:makeAtlas(dx,bands*dy,false),
   ramp:enabled.value?makeAtlas(dx,bands*dy,true):null}
  data.value=atlas.color.texture;edge.value=atlas.ramp?.texture??null
 }
 // Each interval uses two limits, including the last band after a scene switch.
 limits.value[bands]=heights[bands]
 const {color,ramp,rows}=atlas
 for(let i=0;i<bands;i++){
  const y=limits.value[i]=heights[i]
  const list=rooms.filter(r=>r.y<=y&&r.top>y).reverse()
  const colors=list.map(r=>{
   const transition=fading.get(r.group)
   const state=states.get(r.group)
   if(!transition)return ['#000000','#7fff00','#ffffff'][state]
   // R high bit selects the goal, low bits encode the starting
   // non-black fraction. G is elapsed time and B starts in full colour.
   const red=(state===2?255:127)-Math.round(transition.black*95)
   return 'rgb('+red+','+Math.round((epoch-transition.start)*.255)+','+Math.round(transition.light*255)+')'
  })
  const hidden=list.map(r=>states.get(r.group)===0)
  const boundary=ramp&&hidden.includes(true)?JSON.stringify([softness,
   walls.filter(o=>y>=o.y-.025&&y<o.y+(o.rise??10)-.025),
   leaves.filter(d=>d.hinge&&y>=d.hinge.y-.025&&y<d.hinge.y+(d.height??8))]):null
  const old=rows[i]
  rows[i]={colors,hidden,boundary}
  // Categorical updates include neighbouring overlaps and a two-texel guard.
  function dirty(values,prior){
   const band=new T.Box2(new T.Vector2(0,i*dy),new T.Vector2(dx,(i+1)*dy))
   if(!prior)return band
   const box=new T.Box2()
   for(let j=0;j<values.length;j++)if(values[j]!==prior[j])
    for(const p of list[j].points)box.expandByPoint(p)
   if(box.isEmpty())return null
   for(const p of [box.min,box.max]){
    p.x=dx*(p.x-x)/w;p.y=dy*(p.y-z)/h+i*dy
   }
   box.expandByScalar(2);box.min.floor();box.max.ceil()
   return box.intersect(band)
  }
  function paint(layer,box,fill){
   const c=layer.ctx
   c.save();c.beginPath()
   c.rect(box.min.x,box.min.y,box.max.x-box.min.x,box.max.y-box.min.y)
   c.clip()
   if(layer===color&&switchCount.value)c.clearRect(0,0,dx,bands*dy)
   else{c.fillStyle=fill;c.fillRect(0,0,dx,bands*dy)}
   c.setTransform(dx/w,0,0,dy/h,-x*dx/w,i*dy-z*dy/h)
   markBand(layer,i,box)
   return c
  }
  const changed=dirty(colors,old?.colors)
  if(changed){
   const ctx=paint(color,changed,interior.value?'#000000':'#ffffff')
   for(let j=0;j<list.length;j++){
    ctx.fillStyle=colors[j];ctx.beginPath()
    for(const p of list[j].points)ctx.lineTo(p.x,p.y)
    ctx.fill()
   }
   ctx.restore()
  }
  if(!ramp)continue
  if(old?.boundary===boundary&&hidden.every((v,j)=>old.hidden[j]===v))continue
  // Chromium can round coverage anywhere along a combined path
  // differently when a subpath changes. Keep the entire affected band,
  // including the blur margin, as the atomic edge update.
  const zone=new T.Box2(new T.Vector2(0,i*dy),new T.Vector2(dx,(i+1)*dy))
  const ink=paint(ramp,zone,'black')
  if(boundary){
   const path=new Path2D()
   for(let j=0;j<list.length;j++)if(hidden[j]){
    const r=list[j]
    path.moveTo(r.points[0].x,r.points[0].y)
    for(const p of r.points)path.lineTo(p.x,p.y)
    path.closePath()
   }
   strokes(ink,path,softness)
   blockWalls(ink,map,y,softness)
  }
  ink.restore()
 }
 count.value=bands
}
const rect={value:new T.Vector4()},limits={value:new Float32Array(65)}
// A second, linear atlas contains only the cosmetic distance ramp. Never
// interpolate the categorical visibility texture or sample an adjacent floor.
const ceiling={value:1e6},edge={value:null},enabled={value:false}
const featherGLSL=`
 uniform sampler2D fogEdge;
 uniform bool fogEnabled;
 float featherAt(vec2 pos,vec2 uv,int i){
  if(!fogEnabled)return 0.;
  float bands=float(volumeCount);
  vec2 halfPixel=vec2(0.5)/vec2(textureSize(fogEdge,0));
  halfPixel.y*=bands;
  vec2 cell=clamp(uv,halfPixel,vec2(1.)-halfPixel);
  float t=texture2D(fogEdge,vec2(cell.x,(float(i)+cell.y)/bands)).r;
  if(t<=0.||t>=1.)return t;
  // Static world coordinates keep the contour still under zoom and orbit.
  float ripple=sin(dot(pos,vec2(1.33,2.21)))+sin(dot(pos,vec2(-3.1,1.69)))+
    .45*sin(dot(pos,vec2(5.2,4.37)));
  return smoothstep(0.,1.,t+.17*t*(1.-t)*ripple);
 }
`
// Stop the floor gradient at physical boundaries. Work in the same world
// coordinates as wall(), including its half-foot thickness and jambs.
// The opaque volumes remain sealed. No translucent lid above furniture.
function blockWalls(ctx,map,y,width){
 const walls=new Path2D()
 // Pad ends by the jamb, independently of softness. Round caps would
 // close narrow open thresholds when width exceeds half the doorway.
 function segment(x,z,u,v,padStart=true,padEnd=true){
  const len=Math.hypot(u-x,v-z)
  if(!len)return
  const dx=.6*(u-x)/len,dz=.6*(v-z)/len
  walls.moveTo(padStart?x-dx:x,padStart?z-dz:z);walls.lineTo(padEnd?u+dx:u,padEnd?v+dz:v)
 }
 for(const o of map.objects??[]){
  if(o.kind!=='Wall'||y<o.y-.025||y>=o.y+(o.rise??10)-.025)continue
  let offset=0
  const openings=[...(o.openings??[])].filter(p=>!p.window&&y<o.y+(p.height??8)).sort((a,b)=>a.distance-b.distance)
  for(let i=0;i<o.points.length;i++){
   const a=o.points[i],b=o.points[i+1]??(o.closed?o.points[0]:null)
   if(!b)break
   const dx=b.x-a.x,dz=b.y-a.y,len=Math.hypot(dx,dz)
   if(!len)continue
   let start=0,padStart=true
   const solid=(end,padEnd=true)=>{
    if(end<=start)return
    segment(a.x+dx*start/len,a.y+dz*start/len,a.x+dx*end/len,a.y+dz*end/len,padStart,padEnd)
   }
   for(const p of openings){
    const mid=p.distance-offset
    if(mid<0||mid>=len)continue
    if(p.type==='breach'){
     const [l,r]=aperture(p,y-o.y)
     if(r>l){solid(l-offset,false);start=Math.max(start,r-offset);padStart=false}
     continue
    }
    solid(mid-p.width/2);start=Math.max(start,mid+p.width/2);padStart=true
   }
   solid(len);offset+=len
  }
 }
 for(const d of map.doors??[]){
  // A swung leaf already occludes through ordinary depth testing.
  // It must not seal the open threshold or stop the floor gradient.
  if(d.open||d.bars===true)continue
  const a=d.hinge,b=d.closed
  if(!a||!b||y<a.y-.025||y>=a.y+(d.height??8))continue
  segment(a.x,a.z,b.x,b.z)
 }
 ctx.strokeStyle='black';ctx.lineCap='butt'
 ctx.lineWidth=2*(width+.6)
 ctx.stroke(walls)
}
function strokes(ctx,path,width){
 ctx.strokeStyle='white';ctx.lineJoin='round'
 // Nested round strokes approximate distance to the union of hidden rooms.
 // Each step raises linear coverage by 1/n even where edges meet.
 const n=20
 for(let j=n;j>0;j--){
  ctx.lineWidth=2*width*(j-.5)/n
  ctx.globalAlpha=1/j
  ctx.stroke(path)
 }
 ctx.globalAlpha=1
 ctx.fillStyle='white';ctx.fill(path)
}
export function maskFloor(up,y){
 ceiling.value=up||!Number.isFinite(y)?1e6:y
 for(const m of volumes.children)m.visible=up||m.userData.floor<y-.001
}
export function shade(shader,ground=true){
 shader.uniforms.karsInterior=interior
 shader.uniforms.karsBelow=below
 shader.uniforms.karsSwitchCount=switchCount
 shader.uniforms.karsSwitch=switches
 shader.uniforms.groundMask={value:ground!==false}
 shader.uniforms.fogCeiling=ceiling
 shader.uniforms.fogEdge=edge;shader.uniforms.fogEnabled=enabled
 shader.uniforms.revealTime=elapsed;shader.uniforms.volumeCount=count;shader.uniforms.volumeData=data
 shader.uniforms.volumeBounds=rect;shader.uniforms.volumeLimits=limits
 shader.fragmentShader=`
 uniform float revealTime;
 uniform float fogCeiling;
 uniform bool groundMask;
 uniform bool karsInterior;
 uniform bool karsBelow;
 uniform int karsSwitchCount;
 uniform vec4 karsSwitch[16];
 bool undergroundAtHeight(float y){
  bool dark=karsBelow;
  for(int j=0;j<karsSwitchCount;j++){
   if(y<karsSwitch[j/4][j%4]-.0005)break;
   dark=!dark;
  }
  return dark;
 }
 uniform int volumeCount;
 uniform sampler2D volumeData;
 uniform vec4 volumeBounds;
 uniform float volumeLimits[65];
 ${featherGLSL}
 vec4 visibilityAt(vec3 p){
  vec4 outside=undergroundAtHeight(p.y)?vec4(0.):vec4(1.,1.,1.,0.);
  if(volumeCount==0||p.y>=fogCeiling-.025)return outside;
  vec2 uv=(p.xz-volumeBounds.xy)*volumeBounds.zw;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.))))return outside;
  for(int i=0;i<volumeCount;i++){
   float bias=karsSwitchCount>0?.0005:.025;
   if(p.y>=volumeLimits[i]-bias && p.y<volumeLimits[i+1]-bias){
    vec4 sampleState=texture2D(volumeData,vec2(uv.x,(float(i)+uv.y)/float(volumeCount)));
    vec3 state=mix(outside.rgb,sampleState.rgb,sampleState.a);
    return vec4(state,groundMask?featherAt(p.xz,uv,i):0.);
   }
  }
  return outside;
 }
 `+shader.fragmentShader.replace('#include <opaque_fragment>',`
 if(volumeCount>0||karsInterior){
  vec4 maskState=visibilityAt((cameraPosition-vViewPosition*mat3(viewMatrix))*vec3(1.,1.,-1.));
  vec3 dark=karsInterior?vec3(.00518,.00605,.01033):vec3(.006);
  vec3 grey=vec3(dot(outgoingLight,vec3(.06,.12,.02)));
  bool lit=maskState.r>.5;
  float black=clamp(((lit?255.:127.)-maskState.r*255.)/95.,0.,1.);
  vec3 prior=mix(grey,outgoingLight,maskState.b)+(dark-grey)*black;
  outgoingLight=maskState.r<.1?dark:mix(prior,lit?outgoingLight:grey,smoothstep(0.,1.,maskState.g+revealTime));
  outgoingLight=mix(outgoingLight,vec3(.00518,.00605,.01033),maskState.a);
 }
 #include <opaque_fragment>`)
}

// Keep the sealed extrusion behind the opening. Scatter a little light
// across the visible jamb and lintel, without sampling the hidden side.
// One batched draw per elevation, no depth copies or atlas uploads.
const throat=new T.ShaderMaterial({
 transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
 vertexShader:`
 attribute vec4 aperture;
 attribute vec2 shape;
 varying vec4 mouth;
 varying vec2 arch;
 varying vec3 point;
 void main(){
  mouth=aperture;arch=shape;point=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
 fragmentShader:`
 varying vec4 mouth;
 varying vec2 arch;
 varying vec3 point;
 void main(){
  float x=mouth.x,y=mouth.y,w=mouth.z,h=mouth.w;
  float top=h-arch.x*(1.-sqrt(max(0.,1.-x*x/(w*w))));
  float edge=min(w-abs(x),min(top-y,y+.3));
  if(edge<0.)discard;
  float textureNoise=sin(point.x*1.3+point.z*1.6+point.y*.9)+.6*sin(dot(point,vec3(3.3,-2.5,1.8)));
  float strength=clamp(arch.y/5.,0.,1.);
  float spread=.3+.65*arch.y;
  float rim=1.-smoothstep(0.,spread,max(0.,edge*(1.+.12*textureNoise)));
  gl_FragColor=vec4(vec3(.23,.22,.24),strength*(.045+.37*rim)*(.92+.05*textureNoise));
  #include <colorspace_fragment>
 }`
})
function portalEdges(map,states,width){
 const openings=new Map(map.objects.flatMap(o=>(o.openings??[]).map(p=>[p.id,p])))
 const bands=new Map(),links=new Map(portalGraph(map).map(p=>[p.id,p]))
 for(const p of map.portals??[]){
  const link=links.get(p.id)
  if(!link?.transmitsLight||link.ambiguous||link.window||p.vertices?.length)continue
  const from=states.get(link.from)===0,to=states.get(link.to)===0
  if(from===to)continue
  const [a,b]=p.points,w=Math.hypot(b.x-a.x,b.y-a.y)/2
  if(w<.05)continue
  const dx=(b.x-a.x)/(2*w),dz=(b.y-a.y)/(2*w),x=(a.x+b.x)/2,z=(a.y+b.y)/2
  const hidden=from?link.from:link.to
  const sign=[1,-1].find(s=>roomAt(map,{x:x+dz*s*.18,y:p.y+.1,z:z-dx*s*.18})===hidden)
  if(!sign)continue
  const arch=openings.get(p.opening)?.arch?Math.min(w,.4*p.height):0
  if(!bands.has(p.y))bands.set(p.y,{pos:[],uv:[],shape:[]})
  const {pos,uv,shape}=bands.get(p.y)
  for(const [u,v] of [[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]){
   pos.push(x+dx*u*w-dz*sign*.06,p.y+v*p.height,-z-dz*u*w-dx*sign*.06)
   uv.push(u*w,v*p.height,w,p.height)
   shape.push(arch,width)
  }
 }
 for(const [y,{pos,uv,shape}] of bands){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('aperture',new T.Float32BufferAttribute(uv,4))
  g.setAttribute('shape',new T.Float32BufferAttribute(shape,2))
  const mesh=new T.Mesh(g,throat)
  mesh.userData.floor=y;volumes.add(mesh)
 }
}
