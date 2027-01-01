import * as T from './three.module.js'
import {terrainPatch} from './terrain-index.mjs'
import {center,distance,flankGeometry,reachBoundary} from './spatial.mjs'

// Aiming guide only. Each cone points away from a partner. At maximum
// reach the two tangents to the foe's footprint give the narrowest legal
// half-angle. Keep that angle all the way in, so the sides stay straight.
function cones(foe,partners,outer){
 const turn=2*Math.PI,edges=[0,turn]
 const tangent=d=>Math.asin(Math.min(1,foe.radius/d))
 const spans=partners.map(ally=>{
  const x=foe.x-ally.x,z=foe.z-ally.z,d=Math.hypot(x,z)
  // A directly overhead partner has no horizontal bearing.
  if(!d)return {ally,axis:0,limit:-1}
  const axis=Math.atan2(z,x),half=Math.min(Math.PI/3,tangent(d)+tangent(outer))
  for(const edge of [axis-half,axis+half])edges.push((edge+turn)%turn)
  return {ally,axis,limit:Math.cos(half)}
 })
 edges.sort((a,b)=>a-b)
 const rays=[]
 for(let k=1;k<edges.length;k++){
  const a=edges[k-1],b=edges[k]
  if(b-a<1e-9)continue
  const allies=spans.filter(s=>Math.cos((a+b)/2-s.axis)>=s.limit).map(s=>s.ally)
  if(!allies.length)continue
  const n=Math.ceil((b-a)*180/Math.PI)
  for(let i=0;i<n;i++)rays.push({a:a+(b-a)*i/n,b:a+(b-a)*(i+1)/n,allies})
 }
 return rays
}

// A sector paints the approach to a legal center, never a new collision radius.
// Test the centers first. Extend only the innermost contact strip to the mini.
export function sectors(foe,mover,partners,others,reach,base,geo,terrain=null){
 const contact=foe.radius+mover.radius,outer=contact+reachBoundary(reach)-1e-6-5
 const paths=[]
 if(outer<contact||!Number.isFinite(outer))return paths
 const steps=Math.max(1,Math.min(96,Math.ceil((outer-contact)/.2)))
 const target=center(foe)
 for(const {a,b,allies} of cones(foe,partners,outer)){
  const angle=(a+b)/2,dx=Math.cos(angle),dz=Math.sin(angle)
  let start=null,end=null,y,land
  function finish(){
   if(start===null)return
   const near=start===contact?base:Math.max(base,start-.1)
   paths.push({x:foe.x,z:foe.z,y,land,near,far:Math.min(outer,end+.1),a,b})
   start=null
  }
  for(let j=0;j<=steps;j++){
   const d=contact+(outer-contact)*j/steps
   const p={...mover,x:foe.x+dx*d,z:foe.z+dz*d,y:foe.y}
   p.y=geo.surface(p)
   if(p.y==null||distance(p,foe)>reach+1e-6||!allies.some(ally=>flankGeometry(p,ally,foe))||
      !geo.walk(p,p,p.radius,p.height,others)||!geo.clear(center(p),target)){
    finish();continue
   }
   const grounded=!!terrain&&geo.guideOnTerrain(p)
   if(start!==null&&(land!==grounded||!land&&Math.abs(y-p.y)>.15))finish()
   if(start===null){start=d;y=p.y;land=grounded}
   end=d
  }
  finish()
 }
 return paths
}

// Union the radial strips before drawing an edge. No bright internal seams.
export function surfaceZones(paths,layer,terrain=null){
 const groups=[]
 for(const path of paths){
  const {x,z,y,land,far:r}=path
  const matches=groups.filter(g=>g.land===land&&(land||Math.abs(g.y-y)<.15)&&x+r>=g.l&&x-r<=g.r&&z+r>=g.b&&z-r<=g.t)
  const g=matches.shift()??{y,land,l:x-r,r:x+r,b:z-r,t:z+r,paths:[]}
  if(!g.paths.length)groups.push(g)
  for(const other of matches){
   g.paths.push(...other.paths);groups.splice(groups.indexOf(other),1)
   g.l=Math.min(g.l,other.l);g.b=Math.min(g.b,other.b);g.r=Math.max(g.r,other.r);g.t=Math.max(g.t,other.t)
  }
  g.paths.push(path)
  g.l=Math.min(g.l,x-r);g.r=Math.max(g.r,x+r);g.b=Math.min(g.b,z-r);g.t=Math.max(g.t,z+r)
 }
 for(const g of groups){
  const w=g.r-g.l+.5,h=g.t-g.b+.5,s=Math.min(48,1536/Math.max(w,h))
  const c=document.createElement('canvas')
  c.width=Math.ceil(w*s);c.height=Math.ceil(h*s)
  const ctx=c.getContext('2d')
  ctx.scale(c.width/w,c.height/h)
  ctx.translate(.25-g.l,.25-g.b)
  ctx.beginPath()
  for(const {x,z,near,far,a,b} of g.paths){
   ctx.moveTo(x+near*Math.cos(a),z+near*Math.sin(a))
   ctx.lineTo(x+far*Math.cos(a),z+far*Math.sin(a))
   ctx.lineTo(x+far*Math.cos(b),z+far*Math.sin(b))
   ctx.lineTo(x+near*Math.cos(b),z+near*Math.sin(b))
   ctx.closePath()
  }
  ctx.fillStyle='white';ctx.fill()
  const texture=new T.CanvasTexture(c)
  texture.flipY=false
  const mat=new T.ShaderMaterial({
   transparent:true,depthWrite:false,side:T.DoubleSide,
   uniforms:{mask:{value:texture},texel:{value:new T.Vector2(1/c.width,1/c.height)}},
   vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:`varying vec2 st;
    uniform sampler2D mask;
    uniform vec2 texel;
    void main(){
     vec2 d=max(fwidth(st)*.95,texel);
     float a=texture2D(mask,st).a;
     float low=min(min(texture2D(mask,st+vec2(d.x,0.)).a,texture2D(mask,st-vec2(d.x,0.)).a),
                   min(texture2D(mask,st+vec2(0.,d.y)).a,texture2D(mask,st-vec2(0.,d.y)).a));
     gl_FragColor=mix(vec4(.09,.93,.78,.39),vec4(.52,1.,.93,.98),1.-low);
     gl_FragColor.a*=a;
    }`
  })
  const x=(g.l+g.r)/2,z=(g.b+g.t)/2
  const surface=new T.Mesh(g.land?terrainPatch(terrain,x,z,w,h):new T.PlaneGeometry(w,h).rotateX(-Math.PI/2),mat)
  if(g.land)surface.position.y=.085
  else surface.position.set(x,g.y+.085,-z)
  surface.userData.disposeZone=()=>{mat.dispose();texture.dispose()}
  surface.renderOrder=2
  layer.add(surface)
 }
}
