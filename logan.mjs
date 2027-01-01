import * as T from './three.module.js'
import {particleWeather,particleMist} from './grim.mjs'

// The first shipped Logan predates effect tags. Recognize that exact
// export even when moved or renamed. No filename or actor-name matching.
export function loganCrown(json,buffer){
 if(json.scenes?.[json.scene??0]?.extras?.karsEffect==='logan-crown-v1')return true
 if(buffer.byteLength!==4711940||json.nodes?.[0]?.name!=='Logan')return false
 let stamp=2166136261
 const bytes=new Uint8Array(buffer)
 for(let i=0;i<bytes.length;i++)stamp=Math.imul(stamp^bytes[i],16777619)
 return (stamp>>>0)===2273064051
}

// FX09 in head space on the released figure. XYZ in metres plus linear
// green and blue from the scalp mask. Red is always one.
const roots=[
 0.072782,0.153188,0.041611,0.093165,0.000226,
 0.078461,0.153188,0.012656,0.093165,0.000226,
 0.078889,0.153188,-0.017084,0.093223,0.000226,
 0.072782,0.153188,-0.045728,0.127098,0.000228,
 0.060406,0.153188,-0.070881,0.237633,0.000354,
 0.040169,0.153188,-0.092453,0.381339,0.001157,
 0.013965,0.153188,-0.104761,0.455426,0.002174,
 -0.015498,0.153188,-0.104393,0.453446,0.002139,
 -0.041507,0.153188,-0.091432,0.374559,0.00109,
 -0.061408,0.153188,-0.069359,0.22856,0.000334,
 -0.073393,0.153188,-0.043901,0.12239,0.000227,
 -0.079057,0.153188,-0.01511,0.093165,0.000226,
 -0.078202,0.153188,0.014946,0.093165,0.000226,
 -0.072783,0.159252,0.042898,0.093165,0.000226,
 0.081007,0.176957,-0.002137,0.17393,0.000253,
 -0.080929,0.176957,-1.4e-05,0.171027,0.000251,
 0.077063,0.178391,0.028117,0.122185,0.000227,
 0.078403,0.178391,-0.0306,0.253513,0.000396,
 0.068244,0.178391,-0.05829,0.420943,0.001628,
 0.051404,0.178391,-0.080882,0.651225,0.009091,
 0.028045,0.178391,-0.096838,0.844703,0.027056,
 0.0,0.178391,-0.102809,0.908606,0.036747,
 -0.028045,0.178391,-0.096838,0.844703,0.027056,
 -0.051404,0.178391,-0.080882,0.651225,0.009091,
 -0.068244,0.178391,-0.05829,0.420943,0.001628,
 -0.078403,0.178391,-0.0306,0.253513,0.000396,
 -0.076837,0.18265,0.027897,0.138484,0.000231,
 0.067396,0.189587,0.051923,0.106391,0.000226,
 -0.066362,0.190949,0.053363,0.108021,0.000226,
 0.0,0.197616,0.08504,0.108096,0.000226,
 0.028494,0.19892,0.081349,0.112186,0.000226,
 -0.047185,0.19892,0.072618,0.115212,0.000226,
 -0.077118,0.201496,-0.013907,0.550773,0.00457,
 0.075638,0.202769,0.014394,0.377408,0.001118,
 0.076749,0.202769,-0.013853,0.57418,0.00541,
 0.070036,0.202769,-0.042193,0.732365,0.014853,
 0.055592,0.202769,-0.066449,0.902012,0.035642,
 0.015045,0.202769,-0.091877,0.969458,0.048204,
 -0.013557,0.202769,-0.092199,0.969458,0.048204,
 -0.055592,0.202769,-0.066449,0.902012,0.035642,
 -0.070036,0.202769,-0.042193,0.732365,0.014853,
 0.050123,0.207748,0.06536,0.176003,0.000255,
 -0.074007,0.207748,0.013756,0.448754,0.002057,
 -0.022712,0.212543,0.075568,0.212021,0.000302,
 0.063171,0.214867,0.04036,0.332049,0.000752,
 -0.063345,0.216011,0.038356,0.358583,0.000948,
 0.033578,0.217141,-0.076375,0.969458,0.048204,
 -0.032338,0.217141,-0.077104,0.969458,0.048204,
 0.009498,0.220454,0.071771,0.317896,0.000666,
 -0.044132,0.222597,0.057902,0.364714,0.001,
 0.001306,0.224684,-0.079822,0.969458,0.048204,
 -0.064008,0.224684,-0.025651,0.960758,0.046421,
 0.065549,0.225706,0.000945,0.841732,0.026658,
 0.053943,0.225706,-0.04741,0.969458,0.048204,
 -0.048574,0.226715,-0.053521,0.969458,0.048204,
 0.032689,0.229653,0.058089,0.479473,0.002644,
 -0.061425,0.230603,0.002429,0.888206,0.033408,
 -0.017983,0.234253,0.058083,0.564593,0.005052,
 0.05069,0.235986,0.026802,0.735647,0.015134,
 0.02894,0.236829,-0.056687,0.969458,0.048204,
 -0.018147,0.236829,-0.062333,0.969458,0.048204,
 0.05238,0.237657,-0.020707,0.969458,0.048204,
 -0.048491,0.237657,0.027037,0.754692,0.016849,
 0.008683,0.241551,0.049821,0.70542,0.012693,
 -0.041712,0.242281,-0.030991,0.969458,0.048204,
 0.040332,0.246919,0.002816,0.969458,0.048204,
 0.003991,0.246919,-0.048441,0.969458,0.048204,
 -0.039576,0.247513,-0.003154,0.969458,0.048204,
 -0.022596,0.24809,0.032685,0.816327,0.023436,
 0.028356,0.24865,-0.030586,0.969458,0.048204,
 0.024525,0.249191,0.027872,0.841779,0.026665,
 -0.014757,0.252885,-0.028419,0.969458,0.048204,
 -0.000751,0.254895,0.016148,0.884634,0.032848,
 0.01225,0.256063,-0.008677,0.969458,0.048204,
 ]

const vertexShader=`
${particleMist}
attribute vec3 root;
attribute vec4 wave;
attribute vec2 heat;
uniform float time;
varying vec2 st;
varying vec3 tone;
varying float frontDepth;
varying float cycle;
varying float turn;
void main(){
 vec4 eye=modelViewMatrix*vec4(root,1.);
 vec3 up=modelViewMatrix[1].xyz;
 float scale=length(up);
 // Resolve the camera around this token, including its facing and pose.
 vec3 localEye=-modelViewMatrix[3].xyz*mat3(modelViewMatrix);
 vec2 dir=localEye.xz/max(.00001,length(localEye.xz));
 float top=smoothstep(.15,.258,root.y);
 float angle=-(.13+.24*top+.22*smoothstep(.025,.08,root.z))*dir.x
             -.12*sin(2.6*time+wave.x)-5.5*(root.x*dir.y-root.z*dir.x)*(1.-.52*top);
 vec2 axis=length(up.xy)>.00001?normalize(up.xy):vec2(0.,1.);
 axis=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*axis;
 vec2 span=vec2(.062+.063*top,wave.w*(1.+.085*sin(time*3.2+wave.x)));
 vec2 delta=(uv-vec2(.5,.105))*span;
 vec2 shift=delta.x*vec2(axis.y,-axis.x)+delta.y*axis;
 vec3 offset=normalize(root-vec3(0.,.15,0.))*.004;
 eye.xyz+=mat3(modelViewMatrix)*offset;
 eye.xy+=shift*scale;
 vec3 local=root+offset+vec3(shift,0.)*mat3(modelViewMatrix)/scale;
 frontDepth=local.z+.44*max(local.y-.216,0.);
 transmissionAtEdge=clearAir(cameraPosition+eye.xyz*mat3(viewMatrix));
 gl_Position=projectionMatrix*eye;
 st=uv;tone=vec3(1.,heat);cycle=time*wave.y+wave.x;turn=wave.z;
}`
const fragmentShader=`
uniform float fade;
varying float transmissionAtEdge;
varying vec2 st;
varying vec3 tone;
varying float frontDepth;
varying float cycle;
varying float turn;
void main(){
 float t=cycle;
 float h=st.y/(.83+.115*sin(t)+.04*sin(2.3*t));
 float x=st.x-.5-h*(.09*turn+.125*sin(6.*h-t)+.045*sin(13.*h-1.45*t));
 float w=.224*pow(max(0.,1.-h),.78)*(1.+.19*sin(11.*h-2.*t));
 float d=abs(x)-w;
 float a=(1.-smoothstep(-.056,.057,d))*(1.-smoothstep(.88,1.,h));
 float halo=.15*exp(-14.*max(0.,d))*(1.-smoothstep(.55,1.,h));
 float alpha=(1.-smoothstep(.042,.082,frontDepth))*min(1.,a*.68+halo)*smoothstep(0.,.13,st.y);
 vec3 orange=pow(vec3(1.,.34,.022),vec3(2.2));
 gl_FragColor=vec4(mix(tone,orange,smoothstep(.28,.98,h)),alpha*fade*transmissionAtEdge);
 #include <colorspace_fragment>
}`

export function attachCrown(parent){
 const g=new T.InstancedBufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(12),3))
 g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2))
 g.setIndex([0,1,2,0,2,3])
 let seed=32981
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const XYZ=[],heat=[],wave=[]
 for(let i=0;i<roots.length;i+=5){
  const [x,y,z,a,b]=roots.slice(i,i+5)
  XYZ.push(x,y,z);heat.push(a,b)
  const top=T.MathUtils.smoothstep(y,.15,.258)
  wave.push(rand()*6.283,2+rand()*2,rand()*2-1,.028+(.043+.085*rand())*top)
 }
 for(const [key,values,size] of [['root',XYZ,3],['wave',wave,4],['heat',heat,2]])
  g.setAttribute(key,new T.InstancedBufferAttribute(new Float32Array(values),size))
 g.instanceCount=roots.length/5
 g.boundingSphere=new T.Sphere(new T.Vector3(0,.24,0),.31)
 const uniforms={...particleWeather,time:{value:0},fade:{value:1}}
 const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,transparent:true,depthWrite:false,toneMapped:false})
 const fx=new T.Mesh(g,material)
 fx.name='Logan · crown fire'
 fx.position.set(.11032667,1.43661066,.11095912)
 fx.rotation.x=Math.PI/180
 fx.raycast=()=>{}
 fx.userData.tokenEffect=true
 parent.add(fx)
 return {fx,uniforms,dispose(){fx.removeFromParent();material.dispose();g.dispose()}}
}
