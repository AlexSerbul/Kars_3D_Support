import {particleWeather,particleMist} from './grim.mjs'
// Each quad is one independently cycling world-space particle. All sources
// on a prop share one draw. The render loop only updates the clock.
const attached=new WeakMap()
let phase=0
export function attachFire(T,root,entry){
 if(!entry.fire?.length)return null
 if(attached.has(root))return attached.get(root)
 const pos=[],coords=[],seed=[],origin=[],ix=[],ranges=[]
 const pit=entry.id==='kars-scene-editor:object-burning-firepit'
 const torch=entry.id==='kars-scene-editor:object-torch-bracket'||!entry.id
 const hearth=entry.id==='kars-scene-editor:object-open-hearth'
 let reach=0
 for(const [i,a] of entry.fire.entries()){
  const wick=a.kind==='wick',first=pos.length/3
  const count=wick?19:92,spread=wick ? .054:torch ? .154:pit ? .51:.33
  reach=Math.max(reach,2*a.height)
  // Low discrepancy origins over the coals. Each birth also wanders a
  // little within its fuel pocket. Sparks are a separate, sparser stream.
  for(let j=0;j<count;j++){
   const k=pos.length/3,spark=!wick&&j<10
   const angle=j*2.399963+i*1.7
   const r=Math.sqrt((j*.75487766+.05)%1)*spread
   // Four broad fuel pockets, with smaller independent births between them.
   const pocket=angle*.29+Math.PI*.5*(j%4)
   const x=.59*Math.cos(angle)*r+.29*Math.cos(pocket)*spread
   const z=(.59*Math.sin(angle)*r+.29*Math.sin(pocket)*spread)*(hearth ? .53:1)
   const height=wick ? .92:pit?(.51+.36*Math.max(0,Math.cos(angle))):.94
   const width=wick ? .101:torch ? .107:.163
   for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
    pos.push(...a.position)
    coords.push(u,v)
    seed.push(a.height,j*.618034+i*2.613,wick?1:0,spark?1:0)
    origin.push(x,z,height,width)
   }
   ix.push(k,k+1,k+2,k,k+2,k+3)
  }
  ranges.push([first,pos.length/3])
 }
 const geometry=new T.BufferGeometry()
 for(const [k,v,n] of [['position',pos,3],['uv',coords,2],['style',seed,4],['birth',origin,4]])geometry.setAttribute(k,new T.Float32BufferAttribute(v,n))
 const enabled=new T.Float32BufferAttribute(new Float32Array(pos.length/3).fill(1),1)
 geometry.setAttribute('burning',enabled)
 geometry.setIndex(ix)
 const uniforms={...particleWeather,time:{value:0},offset:{value:(phase++*.733)%26},hue:{value:new T.Color('#ffa238')}}
 const material=new T.ShaderMaterial({transparent:true,premultipliedAlpha:true,depthTest:true,depthWrite:false,toneMapped:false,uniforms,
 vertexShader:`
 ${particleMist}
 uniform float time,offset;
 attribute vec4 style,birth;
 attribute float burning;
 varying vec2 st;
 varying vec4 life;
 void main(){
  if(burning<.5){gl_Position=vec4(2.,2.,2.,1.);return;}
  float seed=style.y+offset,wick=style.z,spark=style.w;
  float cycle=seed+time*(1.48+.39*sin(seed*32.1)-.52*spark);
  float age=fract(cycle),id=floor(cycle)*2.13+seed*43.56;
  float t=time*5.1+offset;
  vec2 drift=vec2(sin(t+age*4.),cos(1.31*t-age*3.));
  vec2 gust=vec2(cos(id+age*3.),sin(id*1.4-age*4.));
  float width=birth.w;
  vec3 p;
  p.xz=birth.xy*(1.-.58*age)+width*(age*drift*.68+gust*(.24+age*.62))*mix(1.,.36,wick);
  p.y=age*(birth.z*(.84+.16*sin(id))+.63*spark)-.016;
  vec4 eye=modelViewMatrix*vec4(position+p*style.x,1.);
  vec3 up=modelViewMatrix[1].xyz;
  float h=length(up)*style.x;
  vec2 axis=length(up.xy)>.0001?normalize(up.xy):vec2(0.,1.);
  float twist=.46*sin(id+age*6.)+.13*cos(t);
  axis=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*axis;
  float radius=mix(width*(1.11-.66*age)*(.95+.22*cos(id)),.018,spark);
  float stretch=1.+length(normalize(up).xy)*(.92+.4*sin(id*.73)+.86*spark);
  eye.xy+=h*radius*(uv.x*vec2(axis.y,-axis.x)+uv.y*axis*stretch);
  transmissionAtEdge=clearAir(cameraPosition+eye.xyz*mat3(viewMatrix));
  gl_Position=projectionMatrix*eye;
  life=vec4(age,id,spark,wick);
  st=uv;
 }`,
 fragmentShader:`
 varying float transmissionAtEdge;
 uniform vec3 hue;
 varying vec2 st;
 varying vec4 life;
 void main(){
  float age=life.x,spark=life.z;
  vec2 p=st;
  p.x+=.16*(1.-spark)*sin(4.*p.y+life.y+age*5.)*p.y;
  p.x*=1.+.28*p.y;
  float r=length(p);
  float edge=r+.078*sin(6.*p.x-4.*p.y+life.y)*r;
  // Advect two broad folds through the edge as each wisp cools.
  float flow=life.y+age*6.;
  float fold=sin(5.*p.x+3.2*p.y+flow)*cos(4.*p.y-1.41*flow);
  edge+=fold*(.08+.23*age)*(1.-spark);
  float alpha=(1.-smoothstep(.23,.95,edge))*smoothstep(0.,.1,age)*(1.-smoothstep(.50,1.,age));
  alpha*=mix(1.-smoothstep(.73,1.19,age-.28*fold),.75+.25*sin(3.*flow),spark);
  alpha*=mix(.50+.21*life.w,.98,spark);
  alpha*=transmissionAtEdge*transmissionAtEdge;
  if(alpha<.003)discard;
  float heat=1.-age-.35*edge+.10*fold+.063*sin(life.y);
  // Linear RGB. Keep pale yellow confined to the hottest parts of the fuel bed.
  vec3 color=mix(hue*vec3(.91,.029,.018),hue*vec3(1.,.39,.048),smoothstep(.09,.46,heat));
  color=mix(color,mix(hue,vec3(1.,.61,.003),.94),smoothstep(.44,.72,heat));
  color=mix(color,vec3(1.,.88,.24),smoothstep(.79,.96,heat));
  // Average in the display space used for compositing, before multiplying by coverage.
  vec3 soft=mix(hue*vec3(.72,.112,.22),hue,smoothstep(.08,.53,heat));
  soft=mix(soft,mix(hue,vec3(1.,.94,.56),.94),smoothstep(.48,.80,heat));
  gl_FragColor=mix(linearToOutputTexel(vec4(soft,alpha)),linearToOutputTexel(vec4(color,alpha)),.5);
  // Mostly alpha compositing with a small emission component at hot cores.
  gl_FragColor.rgb*=alpha*(1.+.13*smoothstep(.53,.86,heat)+.22*spark);
 }`})
 const mesh=new T.Mesh(geometry,material)
 mesh.userData.fireReach=reach;mesh.name='KARS fire';mesh.userData.karsEffect=true;mesh.raycast=()=>{};mesh.frustumCulled=false
 root.add(mesh)
 let disposed=false
 const handle={mesh,update(seconds){if(!disposed&&Number.isFinite(seconds))uniforms.time.value=seconds},
 setEnabled(index,on){
  if(disposed||!Number.isInteger(index)||!entry.fire[index])throw new RangeError('Unknown wick')
  const v=Number(!!on),[start,end]=ranges[index]
  if(enabled.array[start]===v)return
  enabled.array.fill(v,start,end);enabled.needsUpdate=true
  mesh.visible=enabled.array.includes(1)
 },
 tint(value){uniforms.hue.value.set(value??'#ffa238')},
 dispose(){if(disposed)return;disposed=true;mesh.removeFromParent();geometry.dispose();material.dispose();attached.delete(root)}}
 attached.set(root,handle)
 return handle
}
