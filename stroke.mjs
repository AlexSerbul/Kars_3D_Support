import * as T from './three.module.js'

// Project a ribbon at the segment's actual depth. Only its width and dash
// spacing are in CSS pixels. Near-plane clipping avoids exploding endpoints.
export function strokeMaterial(width=2.6,dashed=true){
 return new T.ShaderMaterial({
  depthTest:true,depthWrite:false,transparent:true,side:T.DoubleSide,forceSinglePass:true,
  uniforms:{viewport:{value:new T.Vector2()},tint:{value:new T.Color(0xffffff)},width:{value:width},dashed:{value:dashed}},
  vertexShader:`
   uniform vec2 viewport;
   uniform float width;
   attribute vec3 other;
   attribute vec2 corner;
   #ifdef ROUTE_DASH
    attribute float phase;
   #endif
   varying vec2 strokeUV;
   void main(){
    vec4 a=projectionMatrix*modelViewMatrix*vec4(position,1.);
    vec4 b=projectionMatrix*modelViewMatrix*vec4(other,1.);
    float da=a.z+a.w,db=b.z+b.w;
    if(da<=0.&&db<=0.){gl_Position=vec4(0.,0.,2.,1.);return;}
    if(da<0.)a=mix(a,b,da/(da-db));
    else if(db<0.)b=mix(b,a,db/(db-da));
    vec2 dir=(b.xy/b.w-a.xy/a.w)*viewport*.5;
    float len=length(dir);
    vec2 perp=vec2(-dir.y,dir.x)/max(.001,len);
    vec4 p=mix(a,b,corner.x);
    float side=corner.y*(width*.5+1.);
    p.xy+=2.*perp*side*p.w/viewport;
    strokeUV=vec2(corner.x*len,side)*p.w;
    #ifdef ROUTE_DASH
     strokeUV.x+=phase*p.w;
    #endif
    gl_Position=p;
   }`,
  fragmentShader:`
   uniform bool dashed;
   uniform float width;
   uniform vec3 tint;
   varying vec2 strokeUV;
   void main(){
    vec2 uv=strokeUV*gl_FragCoord.w;
    float a=abs(uv.y);
    float light=1.-smoothstep(width*.5-.5,width*.5+.5,a);
    if(dashed&&mod(uv.x,12.)>6.)light=0.;
    float alpha=1.-smoothstep(width*.5,width*.5+1.,a);
    gl_FragColor=vec4(mix(vec3(.007),tint,light),alpha);
    #include <colorspace_fragment>
   }`
 })
}

export function strokeGeometry(points,pairs=false){
 const geo=new T.BufferGeometry(),a=[],b=[],corners=[]
 for(let i=1;i<points.length;i+=pairs?2:1){
  for(const j of [0,1,2,2,1,3]){
   points[i-1].toArray(a,a.length)
   points[i].toArray(b,b.length)
   corners.push(j>>1,j%2?1:-1)
  }
 }
 geo.setAttribute('position',new T.Float32BufferAttribute(a,3))
 geo.setAttribute('other',new T.Float32BufferAttribute(b,3))
 geo.setAttribute('corner',new T.Float32BufferAttribute(corners,2))
 return geo
}

export function stroke(points,mat){
 const mesh=new T.Mesh(points.isBufferGeometry?points:strokeGeometry(points),mat)
 mesh.frustumCulled=false
 mesh.raycast=()=>{}
 mesh.onBeforeRender=()=>mat.uniforms.viewport.value.set(innerWidth,innerHeight)
 mesh.renderOrder=4
 return mesh
}