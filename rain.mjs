import * as T from './three.module.js'
import {undergroundAt} from './rooms.mjs'

// Topmost receiver, independent of the current cutaway. Unlike mist, rain
// stops on a balcony even if all four sides of the arcade are open.
export function rainField(map){
 const lids=[]
 for(const o of map.objects??[])if(o.points?.length>=3&&(o.roof||o.kind==='Floor'||o.kind==='Roof'))
  lids.push([o.points,o.y??0])
 for(const r of map.rooms??[])if(!r.orphan&&!r.openTop&&r.points?.length>=3&&Number.isFinite(r.top))lids.push([r.points,r.top])
 if(!lids.length)return null
 let lo=Infinity,hi=-Infinity,bottom=Infinity,top=-Infinity
 for(const [points] of lids)for(const p of points){
  lo=Math.min(lo,p.x);hi=Math.max(hi,p.x);bottom=Math.min(bottom,p.y);top=Math.max(top,p.y)
 }
 const w=hi-lo+2,h=top-bottom+2,x0=lo-1,z0=bottom-1
 const nx=Math.min(1024,Math.ceil(w*4)),nz=Math.min(1024,Math.ceil(h*4))
 const data=new Float32Array(nx*nz).fill(-65504)
 for(const [points,y] of lids){
  for(let j=0;j<nz;j++){
   const z=z0+(j+.5)*h/nz,xs=[]
   let a=points.at(-1)
   for(const b of points){
    if((b.y>z)!==(a.y>z))xs.push((a.x+(b.x-a.x)*(z-a.y)/(b.y-a.y)-x0)*nx/w)
    a=b
   }
   xs.sort((a,b)=>a-b)
   for(let k=0;k+1<xs.length;k+=2){
    const end=Math.min(nx,Math.ceil(xs[k+1]))
    for(let i=Math.max(0,Math.floor(xs[k]));i<end;i++){
     const at=j*nx+i
     data[at]=Math.max(data[at],y)
    }
   }
  }
 }
 return {data,nx,nz,x0,z0,w,h}
}

const vertexShader=`
 uniform highp sampler2DArray groundMap;
 uniform sampler2D shelter;
 uniform vec4 groundBounds,shelterBounds;
 uniform vec2 anchor;
 uniform float clock,amount,cut,air,opening;
 varying float brightness;
 varying vec2 local;
 float lid(vec2 p){
  vec2 uv=(p-shelterBounds.xy)*shelterBounds.zw;
  if(shelterBounds.z<=0.||any(lessThan(uv,vec2(0)))||any(greaterThanEqual(uv,vec2(1))))return -65504.;
  return textureLod(shelter,uv,0.).r;
 }
 void main(){
  // One stable, repeating volume. Wrapping occurs outside the faded radius.
  float id=float(gl_InstanceID)+1.;
  vec4 r=fract(vec4(id)*vec4(.1031,.11369,.13787,.09987));
  r+=dot(r,r.wzxy+33.33);
  r=fract((r.xxyz+r.yzzw)*r.zywx);
  float speed=28.+r.z*18.;
  float t=fract(r.w+clock*speed/36.);
  vec2 p=mod(r.xy*180.-anchor+90.+vec2(3.,.9)*t,180.)-90.+anchor;
  vec2 uv=(p-groundBounds.xy)*groundBounds.zw;
  float floorY=max(air,0.);
  if(groundBounds.z>0.&&all(greaterThanEqual(uv,vec2(0)))&&all(lessThan(uv,vec2(1))))
   floorY=max(air,textureLod(groundMap,vec3(uv,0.),0.).r);
  float roof=lid(p);
  float y=floorY+36.*(1.-t);
  float base=max(floorY,roof);
  if(y<=base||roof>=opening||y>=cut){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 world=vec3(p.x,y,-p.y);
  vec3 ray=world-cameraPosition;
  float d=length(ray);
  float alpha=smoothstep(4.,15.,d)*(1.-smoothstep(67.,90.,length(p-anchor)));
  // Keep the projected opening of a cut-away interior clear from above.
  if(ray.y<-.01&&shelterBounds.z>0.){
   vec2 foot=p+ray.xz*vec2(1.,-1.)*min(100.,(y-floorY)/-ray.y);
   float cover=lid(foot);
   if(cover>floorY+.2&&cover>=opening)alpha=0.;
  }
  // A zero-alpha streak cannot affect color or depth.
  if(alpha<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec4 eye=viewMatrix*vec4(world,1.);
  vec3 axis=mat3(viewMatrix)*vec3(-.083,1.,.025);
  vec2 dir=axis.xy*eye.z-eye.xy*axis.z;
  vec2 side=vec2(-dir.y,dir.x)/max(.001,length(dir));
  float len=min(y-base,.62+.62*r.z);
  eye.xyz+=axis*(position.y-.5)*len;
  eye.xy+=side*position.x*clamp(-eye.z*.00185,.014,.22);
  brightness=alpha*(.19+.25*r.z)*(.52+.48*amount);
  local=position.xy*2.;
  gl_Position=projectionMatrix*eye;
 }`
const fragmentShader=`
 uniform float night;
 varying float brightness;
 varying vec2 local;
 void main(){
  float a=brightness*(1.-smoothstep(.1,1.,abs(local.x)))*(1.-smoothstep(.22,1.,abs(local.y)));
  gl_FragColor=vec4(mix(vec3(.64,.78,.89),vec3(.15,.23,.36),night),a);
  #include <colorspace_fragment>
 }`

export function rainfall(groundMap,groundBounds){
 let mesh,source,mask
 function release(){
  mesh?.removeFromParent();mesh?.geometry.dispose();mesh?.material.dispose()
  mask?.dispose();mesh=source=mask=null
 }
 function start(scene,map){
  const grid=rainField(map),bounds=new T.Vector4()
  if(grid){
   mask=new T.DataTexture(grid.data,grid.nx,grid.nz,T.RedFormat,T.FloatType)
   mask.needsUpdate=true;bounds.set(grid.x0,grid.z0,1/grid.w,1/grid.h)
  }
  const uniforms={groundMap,groundBounds,shelter:{value:mask},shelterBounds:{value:bounds},anchor:{value:new T.Vector2()},
   clock:{value:0},amount:{value:0},night:{value:0},cut:{value:0},opening:{value:0},air:{value:0}}
  const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:false,side:T.DoubleSide})
  mat.forceSinglePass=true
  const geo=new T.InstancedBufferGeometry(),quad=new T.PlaneGeometry()
  geo.setIndex(quad.index);geo.setAttribute('position',quad.attributes.position)
  mesh=new T.Mesh(geo,mat);mesh.frustumCulled=false;mesh.raycast=()=>{}
  mesh.name='Outdoor rain';mesh.renderOrder=3
  scene.add(mesh);source=map
 }
 function frame(scene,map,strength,now,night,limit,focus,air,show,roofs){
  if(!map||!strength||limit<=air||undergroundAt(map,focus.y)){
   if(mesh)mesh.visible=false
   return false
  }
  if(map!==source){release();start(scene,map)}
  const u=mesh.material.uniforms
  u.anchor.value.set(focus.x,-focus.z);u.clock.value=now*.001
  u.amount.value=strength;u.night.value=night;u.air.value=Math.max(-65504,air)
  u.cut.value=Math.min(65504,limit)
  const hidden=!show||roofs.some(r=>r.userData.cutaway)
  u.opening.value=hidden?Math.min(u.cut.value,Math.max(0,focus.y)+2):u.cut.value
  mesh.geometry.instanceCount=Math.ceil(18000*strength)
  mesh.visible=true
  return true
 }
 return {frame,release}
}
