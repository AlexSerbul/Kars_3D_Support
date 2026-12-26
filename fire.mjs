// One batched view-facing sheet draw per lit prop. No render loop, lights, shadows or picks.
const attached=new WeakMap()
let phase=0
export function attachFire(T,root,entry){
 if(!entry.fire?.length)return null
 if(attached.has(root))return attached.get(root)
 const pos=[],coords=[],settings=[],ix=[]
 for(const [i,a] of entry.fire.entries()){
  for(const [x,y] of [[-1,0],[1,0],[1,1],[-1,1]]){
   pos.push(...a.position);coords.push(x,y);settings.push(a.height,i*2.399,a.kind==='wick'?1:0)
  }
  const k=4*i;ix.push(k,k+1,k+2,k,k+2,k+3)
 }
 const geometry=new T.BufferGeometry()
 for(const [k,v,n] of [['position',pos,3],['uv',coords,2],['style',settings,3]])geometry.setAttribute(k,new T.Float32BufferAttribute(v,n))
 const enabled=new T.Float32BufferAttribute(new Float32Array(pos.length/3).fill(1),1)
 geometry.setAttribute('burning',enabled)
 geometry.setIndex(ix)
 const uniforms={time:{value:0},offset:{value:(phase++*.733)%26},hue:{value:new T.Color('#ff9d22')}}
 const material=new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,toneMapped:false,uniforms,
 vertexShader:`
 attribute vec3 style;attribute float burning;
 varying vec2 st;
 varying vec2 typePhase;
 void main(){
  if(burning<.5){gl_Position=vec4(2.,2.,2.,1.);return;}
  st=uv; typePhase=style.zy;
  vec4 q=modelViewMatrix*vec4(position,1.);
  vec3 up=modelViewMatrix[1].xyz;
  vec2 axis=length(up.xy)>.0001?normalize(up.xy):vec2(0.,1.);
  float h=style.x*length(up);
  float w=style.x*.5*(length(modelViewMatrix[0].xyz)+length(modelViewMatrix[2].xyz));
  q.xy+=vec2(axis.y,-axis.x)*uv.x*w*mix(.64,.44,style.z);
  q.xy+=axis*(uv.y*1.22-.09)*h*max(.42,length(normalize(up).xy));
  q.z+=up.z*style.x*(uv.y*1.22-.09);
  gl_Position=projectionMatrix*q;
 }`,
 fragmentShader:`
 uniform float time,offset;
 uniform vec3 hue;
 varying vec2 st;
 varying vec2 typePhase;
 float lick(vec2 p,float t,float w,float h,float bend){
  float v=p.y/h;
  float u=p.x-bend*v-.078*v*sin(6.8*v-t)-.052*v*sin(11.*v-1.37*t);
  float r=w*(.59+.51*sin(3.14*pow(max(v,0.),.63)))*(1.-v*v);
  float d=max(max(-v-.015,v-1.),abs(u)-r);
  float edge=max(.009,fwidth(d)*.65);
  return 1.-smoothstep(-edge,edge,d);
 }
 void main(){
  float wick=typePhase.x;
  float t=time*5.3+offset+typePhase.y;
  vec2 p=vec2(st.x,st.y*1.22-.09);
  float s=sin(t*.89)*.086+.052*sin(t*1.71);
  float h=.86+s*mix(1.,.54,wick);
  float w=mix(.365,.245,wick)+.025*sin(1.4*t);
  float bend=.135*sin(.637*t);
  float body=lick(p,t,w,h,bend);
  float l=lick(p+vec2(.315,.0),t+.9,.212,.56+.111*cos(1.25*t),-.13);
  float r=lick(p-vec2(.30,.0),t+1.4,.209,.62+.136*sin(t),.102);
  float alpha=max(body,(1.-wick)*max(l,r));
  float heart=lick(p,t+.7,w*.68,h*.67,bend*.71);
  float hot=lick(p,t+1.3,w*.37,h*.418,-.047);
  vec3 outer=hue*vec3(1.,.22,.13);
  vec3 color=mix(outer,hue,body*(.84-.56*p.y));
  color=mix(color,mix(hue,vec3(1.,.91,.17),.61),heart);
  color=mix(color,vec3(1.,.984,.75),hot);
  float glow=.29*pow(max(0.,1.-length((p-vec2(0.,.32))*vec2(1.04,1.42))),1.68);
  alpha=max(alpha,glow)*smoothstep(-.035,.054,p.y);
  if(alpha<.004)discard;
  gl_FragColor=vec4(color,alpha);
  #include <colorspace_fragment>
 }`})
 const mesh=new T.Mesh(geometry,material)
 mesh.name='KARS fire';mesh.userData.karsEffect=true;mesh.raycast=()=>{};mesh.frustumCulled=false
 root.add(mesh)
 let disposed=false
 const handle={mesh,update(seconds){if(!disposed&&Number.isFinite(seconds))uniforms.time.value=seconds},
 setEnabled(index,on){
  if(disposed||!Number.isInteger(index)||!entry.fire[index])throw new RangeError('Unknown wick')
  const v=Number(!!on)
  if(enabled.array[index*4]===v)return
  enabled.array.fill(v,index*4,index*4+4);enabled.needsUpdate=true
  mesh.visible=enabled.array.includes(1)
 },
 tint(value){uniforms.hue.value.set(value??'#ff9d22')},
 dispose(){if(disposed)return;disposed=true;mesh.removeFromParent();geometry.dispose();material.dispose();attached.delete(root)}}
 attached.set(root,handle)
 return handle
}
