import * as T from './three.module.js'

// Work only from displayed, already shrouded pixels. No geometry depth,
// light positions or hidden surface color is available to these passes.
const frame={value:null},input={value:null},delta={value:new T.Vector2()}
const strength={value:1}
let small,temp
const plane=new T.BufferGeometry()
plane.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
function pass(fragment,apply=false){
 const material=new T.ShaderMaterial({
  depthWrite:false,depthTest:false,toneMapped:false,
  uniforms:{frame,tex:input,delta,strength},transparent:apply,
  blending:apply?T.CustomBlending:T.NoBlending,
  blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
  vertexShader:`varying vec2 screenUV;
   void main(){
    screenUV=.5+.5*position.xy;
    gl_Position=vec4(position.xy,0.,1.);
   }`,
  fragmentShader:`varying vec2 screenUV;
   uniform sampler2D tex,frame;
   uniform vec2 delta;
   uniform float strength;
   void main(){
    ${fragment}
   }`
 })
 const mesh=new T.Mesh(plane,material)
 mesh.frustumCulled=false
 return mesh
}
const gather=pass(`
 float total=0.;
 for(int y=0;y<4;y++)for(int x=0;x<4;x++){
  vec3 c=texture2D(frame,screenUV+(vec2(x,y)-1.5)*delta).rgb;
  float amber=smoothstep(.13,.47,c.r-c.b)*smoothstep(.16,.46,c.g);
  total+=amber*smoothstep(.46,.96,c.r);
 }
 gl_FragColor=vec4(total/16.,0.,0.,1.);
`)
const blur=pass(`
 float energy=0.;
 float weight=0.;
 for(int i=-8;i<=8;i++){
  float k=float(i)*.125;
  float w=exp(-3.5*k*k);
  weight+=w;
  energy+=texture2D(tex,screenUV+delta*float(i)).r*w;
 }
 gl_FragColor=vec4(energy/weight,0.,0.,1.);
`)
const composite=pass(`
 float energy=texture2D(tex,screenUV).r;
 float a=strength*.54*energy/(.36+energy);
 gl_FragColor=vec4(vec3(.94,.535,.245)*a,a*.83);
`,true)

export function clearGlow(){
 frame.value?.dispose()
 frame.value=null
 input.value=null
 small?.dispose();temp?.dispose();small=temp=null
}
export function glow(renderer,cam,on,distance){
 if(!on){if(frame.value)clearGlow();return}
 const {width:w,height:h}=renderer.domElement
 if(!w||!h)return
 if(frame.value?.image.width!==w||frame.value.image.height!==h){
  clearGlow()
  frame.value=new T.FramebufferTexture(w,h)
  frame.value.minFilter=frame.value.magFilter=T.LinearFilter
  const target=()=>new T.WebGLRenderTarget(Math.ceil(w/8),Math.ceil(h/8),{depthBuffer:false,format:T.RedFormat})
  small=target();temp=target()
 }
 const auto=renderer.autoClear,shadow=renderer.shadowMap.enabled
 const info=renderer.info,reset=info.autoReset
 try{
  info.autoReset=false
  renderer.autoClear=false;renderer.shadowMap.enabled=false
  renderer.copyFramebufferToTexture(frame.value)
  delta.value.set(.25/small.width,.25/small.height)
  renderer.setRenderTarget(small);renderer.render(gather,cam)
  const radius=Math.max(.6,Math.min(2.5,h*.061/64*45/Math.max(25,distance)))
  delta.value.set(radius/small.width,0)
  input.value=small.texture
  renderer.setRenderTarget(temp);renderer.render(blur,cam)
  delta.value.set(0,radius/small.height)
  input.value=temp.texture
  renderer.setRenderTarget(small);renderer.render(blur,cam)
  input.value=small.texture
  renderer.setRenderTarget(null);renderer.render(composite,cam)
 }finally{
  renderer.setRenderTarget(null)
  info.autoReset=reset
  renderer.autoClear=auto;renderer.shadowMap.enabled=shadow
 }
}
