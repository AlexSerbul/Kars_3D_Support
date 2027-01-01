import * as T from './three.module.js'

// One GPU batch per visible wraith. No camera-facing cutout of the creature.
const vertexShader=`
attribute vec4 seed;
attribute vec2 corner;
attribute vec3 origin;
uniform float time;
varying vec2 v;
varying vec4 tone;
varying float phase;
void main(){
 float layer=seed.w;
 float j=seed.y;
 float age=fract(seed.x+time*seed.z);
 float theta=6.2831853*j+age*(1.1+seed.x);
 vec3 p=origin;

 float radius;
 float stretch;
 float angle;
 float opacity;
 float kind=0.;
 if(layer<.5){
  // Follow the curved waist, decelerate above the floor, then roll out.
  float t=min(1.,age/.64);
  float fan=smoothstep(.51,.94,age);
  float fall=mix(t,smoothstep(0.,1.,t),.47);
  float h=mix(1.24,.093,fall);
  float turn=6.2831853*j+.42*age+.53*fan+.12*sin(6.2831853*seed.x+7.*age);
  float r=.12+.073*seed.x+.055*t+(.41+.28*seed.x)*fan;
  vec2 axis=mix(vec2(-.112,.075),vec2(.06,-.084),smoothstep(.06,.87,t))*(1.-fan);
  vec2 radial=vec2(cos(turn),.89*sin(turn));
  p+=vec3(axis.x+r*radial.x,h+(.006+.084*seed.x)*fan,axis.y+r*radial.y);
  radius=mix(.018,.158+.086*seed.x,smoothstep(.0,.65,age))+(.135+.08*j)*fan;
  stretch=mix(1.82,.96,smoothstep(.42,.72,age));
  angle=mix(.16*sin(turn+4.*age),turn,fan);
  opacity=mix(.43,.71,fan);
 }else if(layer<1.5){
  // Wake behind the wing edges.
  p+=vec3(.062*sin(theta+age*3.),age*.45,age*.09*cos(theta));
  radius=(.095+.125*seed.x)*(.7+.55*age);stretch=1.68;
  angle=.36*sin(theta);opacity=.38;
 }else if(layer<2.5){
  // Violet wisps between the ribs, throat and hollow abdomen.
  bool high=origin.y>1.5;
  p+=vec3(.023*sin(theta*1.7),high?.052*age:-.052*age,.022*cos(theta));
  radius=.021+.022*seed.x;stretch=1.14;
  angle=.41*sin(theta);opacity=.47;kind=1.;
 }else{
  p+=vec3(.052*cos(theta),-age*(.21+.19*j),.070*sin(theta));
  radius=.005+.008*seed.x;stretch=1.7;
  angle=.35*cos(theta);opacity=.95;kind=2.;
 }
 vec4 center=modelViewMatrix*vec4(p,1.);
 vec2 a=corner*vec2(radius,radius*stretch);
 a=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*a;
 center.xy+=a*length(modelMatrix[0].xyz);
 gl_Position=projectionMatrix*center;
 v=corner;phase=theta+age*3.;
 tone=vec4(kind,j,age,opacity*smoothstep(0.,layer<.5?.35:.25,age)*(1.-smoothstep(layer<.5?.725:.52,1.,age)));
}`
const fragmentShader=`
varying vec2 v;
varying vec4 tone;
varying float phase;
uniform float fade;
float hash(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
 q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main(){
 float r=dot(v,v);if(r>=1.)discard;
 float alpha=tone.w*fade;
 vec3 c;
 if(tone.x>1.5){
  alpha*=1.-smoothstep(.035,.93,r);
  c=mix(vec3(.47,.31,1.),vec3(.91,.85,1.),1.-r);
 }else{
  vec2 q=v;
  q.x+=.19*sin(4.*q.y+phase);
  float a=1.6*(1.-r);
  q=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
  q=q*2.6+vec2(phase,-tone.z*1.4);
  float f=.61*noise(q)+.28*noise(2.24*q+phase)+.11*noise(q*5.);
  float m=1.-r+f*.98-.48;
  alpha*=smoothstep(.03,.83,m)*(1.-smoothstep(.36,1.,r));
  if(tone.x<.5){
   c=mix(vec3(.002,.001,.006),vec3(.058,.042,.112),smoothstep(.47,.92,f)*.68);
   alpha*=.54+.66*f;
  }else{
   c=mix(vec3(.10,.042,.38),vec3(.70,.67,1.),smoothstep(.46,1.33,m));
   alpha*=smoothstep(.12,.88,m);
  }
 }
 if(alpha<.004)discard;
 gl_FragColor=vec4(c,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`

export function attachWraith(parent,id){
 // Composite the translucent skirt below the moving wisps from every angle.
 // A conventional depth shadow would draw its full outline even at zero alpha.
 parent.traverse(o=>{
  if(o.isMesh&&o.material?.name==='Smoke'&&o.material.transparent){
   o.castShadow=false
   o.renderOrder=-1
  }
 })
 let n=7121
 for(const c of String(id))n=Math.imul(n^c.charCodeAt(0),16777619)
 const random=()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296
 const shapes=[],seeds=[]
 function emit(layer,x,y,z,speed){
  shapes.push(x,y,z)
  seeds.push(random(),random(),speed*(.78+.41*random()),layer)
 }
 for(let i=0;i<135;i++)emit(0,0,0,0,.115)
 for(let i=0;i<27;i++){
  const j=random()
  emit(1,(i%2?1:-1)*(.77-.44*j*j),.21+1.76*j,-.36+.14*random(),.105)
 }
 for(let i=0;i<18;i++){
  const high=i%2===0
  emit(2,-.105+(random()-.5)*(high?.16:.22),high?1.739:1.28+.07*random(),(high?.19:.17)+.044*random(),.30)
 }
 for(let i=0;i<12;i++)emit(3,(random()-.5)*1.03,.38+random()*.96,random()*.46,.25)
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(12),3))
 g.setAttribute('corner',new T.Float32BufferAttribute([-1,-1,1,-1,1,1,-1,1],2))
 g.setIndex([0,1,2,0,2,3])
 g.setAttribute('seed',new T.InstancedBufferAttribute(new Float32Array(seeds),4))
 g.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(shapes),3))
 g.instanceCount=seeds.length/4
 g.boundingSphere=new T.Sphere(new T.Vector3(0,1.13,0),1.93)
 const uniforms={time:{value:0},fade:{value:1}}
 const m=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,depthTest:true})
 const fx=new T.Mesh(g,m)
 fx.name='Invidiak · shadow wake'
 fx.raycast=()=>{}
 fx.userData.tokenEffect=true
 parent.add(fx)
 return {fx,uniforms,dispose(){fx.removeFromParent();m.dispose();g.dispose()}}
}
