import {growthAt} from './growth.mjs'
import {paintField} from './paint.mjs'
import {continued,roadField} from './roads.mjs'
import * as T from './three.module.js'
import {terrainHeight,cliff,slope} from './terrain.mjs'
import {catalog} from './environment.mjs'

function contains(poly,p){
 let inside=false
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[i],b=poly[j]
  if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside
 }
 return inside
}
// Spatial bins restrict each candidate to nearby road spans and footprints.
function clearance(f){
 const [w,,d]=catalog.get(f.asset)?.physicalSizeFeetXYZ??[3,2,3]
 return Math.min(4,Math.hypot(w,d)*f.mount.scale/2)+.45
}
// A single pass over a level map replaces five slope/cliff lookups per
// candidate plus one interpolated height per blade. Never infer flatness from
// a sparse sample or retain it after an edit.
function flatHeight(t){
 if(!t.samples)return 0
 if(t.faces?.length||t.autoCliff!==false&&t.cliffLimit<=0)return null
 const y=t.samples[0]
 if(!Number.isFinite(y)||t.samples.length!==(t.w+1)*(t.h+1))return null
 for(let i=1;i<t.samples.length;i++)if(t.samples[i]!==y)return null
 return y
}
function plantingArea(m,flat,roads){
 const t=m.terrain,faces=new Map(t.faces?.map(f=>[f.cell,f]))
 const bins=new Map(),key=(x,z)=>x+','+z,cell=x=>Math.floor(x/10)
 function insert(x,z,X,Z,hit){
  for(let i=cell(Math.max(x,t.west));i<=cell(Math.min(X,t.west+t.w));i++)
   for(let j=cell(Math.max(z,t.south));j<=cell(Math.min(Z,t.south+t.h));j++){
    const k=key(i,j)
    if(!bins.has(k))bins.set(k,[])
    bins.get(k).push(hit)
   }
 }
 function line(a,b,r){
  const dx=b.x-a.x,dz=b.y-a.y,length=dx*dx+dz*dz||1
  insert(Math.min(a.x,b.x)-r,Math.min(a.y,b.y)-r,Math.max(a.x,b.x)+r,Math.max(a.y,b.y)+r,(x,z)=>{
   const u=x-a.x,v=z-a.y,s=Math.max(0,Math.min(1,(u*dx+v*dz)/length))
   return (u-dx*s)**2+(v-dz*s)**2<r*r
  })
 }
 function path(o,r){
  const pts=o.points
  if(!Array.isArray(pts)||!pts.length||!Number.isFinite(r)||pts.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y)))return
  if(o.closed){
   const xs=pts.map(p=>p.x),zs=pts.map(p=>p.y)
   insert(Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs),(x,z)=>contains(pts,{x,y:z}))
  }
  for(let i=o.closed?0:1;i<pts.length;i++)line(pts[(i+pts.length-1)%pts.length],pts[i],r)
 }
 let roadCount=0
 for(const l of Array.isArray(t.layers)?t.layers:[])if(l?.tool==='Road'){
  path(continued(t,l),l.radius*1.35+.7)
  roadCount++
 }
 // Rounded junctions can extend past both individual verge strips. Use
 // the same coverage as the ground shader. The second channel is tire wear.
 const mask=roadCount>1?(roads===undefined?roadField(t):roads):null
 for(const o of m.objects)path(o,o.stairs?(o.width??6)/2+1.5:1.6)
 for(const r of m.rooms??[])if(!r.orphan&&!r.openTop)path({...r,closed:true},1)
 for(const f of m.fixtures){
  if(!f.mount||f.asset==='Light')continue
  const {center:p}=f.mount
  const radius=clearance(f)
  insert(p.x-radius,p.z-radius,p.x+radius,p.z+radius,(x,z)=>(x-p.x)**2+(z-p.z)**2<radius**2)
 }
 return (x,z)=>{
  if(x<t.west+1.3||z<t.south+1.3||x>t.west+t.w-1.3||z>t.south+t.h-1.3)return
  for(const hit of bins.get(key(cell(x),cell(z)))??[])if(hit(x,z))return
  if(mask){
   const col=Math.floor((x-t.west)*mask.width/t.w),row=Math.floor((z-t.south)*mask.height/t.h)
   if(mask.data[2*(row*mask.width+col)]>=128)return
  }
  if(flat!=null)return flat
  const y=terrainHeight(t,{x,z},faces)
  if(!Number.isFinite(y))return
  for(const [dx,dz] of [[0,0],[.85,0],[-.85,0],[0,.85],[0,-.85]]){
   if(cliff(t,x+dx,z+dz,faces)||slope(t,x+dx,z+dz)>24)return
   if(Math.abs(terrainHeight(t,{x:x+dx,z:z+dz},faces)-y)>.32)return
  }
  return y
 }
}

// Low-frequency growth patches with a second, broken margin. Absolute world
// coordinates keep the field stable across camera, floor and object changes.
function patch(x,z,seed){
 const i=Math.floor(x),j=Math.floor(z)
 function noise(a,b){
  let n=Math.imul(a,1597334677)^Math.imul(b,3812015801)^seed
  n=Math.imul(n^(n>>>16),0x7feb352d)
  n=Math.imul(n^(n>>>15),0x846ca68b)
  return ((n^(n>>>16))>>>0)/4294967296
 }
 let u=x-i,v=z-j
 u*=u*(3-2*u);v*=v*(3-2*v)
 return (1-v)*((1-u)*noise(i,j)+u*noise(i+1,j))+v*((1-u)*noise(i,j+1)+u*noise(i+1,j+1))
}

export function meadowMesh(m,editing=false,field=m.terrain?paintField(m.terrain):null,cache,roads){
 const t=m.terrain
 if(!Number.isInteger(t?.meadowSeed)||!(t.w>0&&t.h>0&&t.w<=600&&t.h<=600)||(!field&&(t.surface??'grass')!=='grass'))return null
 const {pos,rgb,n,patches}=cache&&editing?paintedBlades(m,field,cache,roads):blades(m,editing,field,false,roads)
 if(!n)return null
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(pos.length===n?pos:pos.slice(0,n),3))
 g.setAttribute('color',new T.BufferAttribute(rgb.length===n?rgb:rgb.slice(0,n),3,true))
 const normals=new Int8Array(n)
 for(let i=1;i<n;i+=3)normals[i]=127
 g.setAttribute('normal',new T.BufferAttribute(normals,3,true))
 const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1})
 const mesh=new T.Mesh(g,mat)
 mesh.userData.meadow=mesh.userData.ground=true
 // Build retains the seed-derived vertices under furniture. Count overlapping
 // footprints so moving one chair never grows grass through its neighbor.
 if(patches){
  const bins=new Map(),key=(x,z)=>x+','+z,cell=x=>Math.floor(x/6)
  for(const p of patches){
   const k=key(cell(p.x),cell(p.z))
   if(!bins.has(k))bins.set(k,[])
   bins.get(k).push(p);p.count=0
  }
  const attr=g.attributes.position
  function cover(f,delta,initial){
   if(!f.mount||f.asset==='Light')return
   const {x,z}=f.mount.center,r=clearance(f)
   for(let i=cell(x-r);i<=cell(x+r);i++)for(let j=cell(z-r);j<=cell(z+r);j++)
    for(const p of bins.get(key(i,j))??[]){
     if((p.x-x)**2+(p.z-z)**2>=r*r)continue
     const before=p.count
     p.count+=delta
     if(!!before===!!p.count)continue
     if(p.count){
      p.saved=attr.array.slice(p.start,p.end)
      attr.array.fill(0,p.start,p.end)
     }else{
      attr.array.set(p.saved,p.start)
      p.saved=null
     }
     if(!initial){attr.addUpdateRange(p.start,p.end-p.start);attr.needsUpdate=true}
    }
  }
  g.computeBoundingSphere()
  for(const f of m.fixtures)cover(f,1,true)
  mesh.patchProps=(removed,added)=>{
   for(const f of removed)cover(f,-1,false)
   for(const f of added)cover(f,1,false)
  }
 }
 mesh.name='Meadow grass';mesh.receiveShadow=true
 mesh.raycast=()=>{}
 return mesh
}

function blades(m,editing,field,complete,roads){
 const t=m.terrain
 const flat=flatHeight(t)
 const seed=t.meadowSeed,base=plantingArea(editing?{...m,fixtures:[]}:m,flat,roads),faces=new Map(t.faces?.map(f=>[f.cell,f]))
 const step=Math.max(.72,Math.sqrt(t.w*t.h/22500))
 const winter=t.biome==='krezk'
 const densityScale=!winter&&[1.5,2,3].includes(t.meadowDensity)?t.meadowDensity:1
 const count=Math.ceil(t.w/step)*Math.ceil(t.h/step)*Math.ceil(densityScale)
 const pos=new Float32Array(count*13*9),rgb=new Uint8Array(pos.length)
 const colors=[0x929337,0x799741,0x698338,0xa19841,0x60823a].map(c=>new T.Color(c))
 const fresh=new T.Color(0xa9bf59),tip=new T.Color(0xc8bf63),bud=new T.Color(0xf5da91),mint=new T.Color(0x92af52)
 const summer=[0xb59141,0x999444,0x829340,0x6b893f,0x5e8242,0x497845].map(c=>new T.Color(c))
 const patches=complete||editing?[]:null
 let n=0
 function vertex(x,y,z,c,k){
  pos[n]=x;rgb[n++]=Math.min(255,c.r*k)
  pos[n]=y;rgb[n++]=Math.min(255,c.g*k)
  pos[n]=-z;rgb[n++]=Math.min(255,c.b*k)
 }
 let state=0
 function random(){
  state=(Math.imul(1664525,state)+1013904223)>>>0
  return state/4294967296
 }
 // Extra passes leave authored seed placements in place, including at 1.5x.
 for(let pass=0;pass<densityScale;pass++)
 for(let j=0;j<t.h/step;j++)for(let i=0;i<t.w/step;i++){
  state=seed^Math.imul(pass,0x4af113bd)^Math.imul(i+1,1597334677)^Math.imul(j+1,3812015801)
  const x=t.west+(i+random())*step,z=t.south+(j+random())*step
  const thin=pass+1>densityScale
  const value=.66*patch(x/13,z/13,seed)+.34*patch(x/4,z/4,seed^2345)
  const lush=winter?Math.min(1,Math.max(0,(value-.26)*1.87)):growthAt(x,z)
  const clump=Math.max(0,Math.min(1,(value-.26)*2))
  const roll=random(),density=winter?.33+.65*lush:Math.max(.05,Math.min(.99,.15+.84*lush+.78*(clump-.48)))
  if(roll>=density*(complete?1:(field?.grass(x,z)??1)))continue
  if(thin&&((state>>>8)&1))continue
  const y=base(x,z)
  if(y==null)continue
  const start=n
  const tone=winter?colors[Math.floor(random()*colors.length)]:summer[Math.floor(4*lush+random()*1.95)]
  const mass=winter?0:clump*(.3+.7*lush)
  const coverage=winter?0:Math.min(1,step*.46)*(.42+.58*mass)
  const h=(.23+.75*lush*lush)*(.75+.52*random())*(1+.50*coverage)
  const angle=random()*6.283
  const sun=.86+random()*.28
  const blades=4+Math.floor(random()*4)
  for(let b=0;b<blades;b++){
   const a=angle+b*2.4,dx=Math.cos(a),dz=Math.sin(a),spread=random()*(.21+.18*mass+.16*coverage)
   const X=x+dx*spread,Z=z+dz*spread
   const rise=h*(.48+.56*random()),lean=rise*(.15+.54*random()+.25*coverage)
   const width=(.036+rise*.032)*(1+.28*mass+1.32*coverage)
   const Y=(flat??terrainHeight(t,{x:X,z:Z},faces))-.04
   const k=sun*(.84+.36*random())
   const bx=X+dx*lean+.34*rise,bz=Z+dz*lean
   vertex(X-dz*width,Y,Z+dx*width,tone,k*(108-37*coverage))
   vertex(X+dz*width,Y,Z-dx*width,tone,k*(108-37*coverage))
   vertex(bx,Y+rise,bz,random()<(winter?.28:.12+.12*clump)?(lush>.64?fresh:tip):tone,k*(343+51*coverage))
  }
  if(random()<(winter?.075:.007+.29*clump*clump*(1-Math.abs(2*lush-1)))){
   // Broad, low leaves and occasional pale seed heads interrupt the thin grass.
   for(let k=0;k<4;k++){
    const dx=Math.cos(angle+k*1.57),dz=Math.sin(angle+k*1.57)
    vertex(x-dz*.09,y-.04,z+dx*.09,mint,150)
    vertex(x+dz*.09,y-.04,z-dx*.09,mint,150)
    vertex(x+dx*.4,y+.25,z+dz*.4,mint,370)
   }
   const Y=y+.35+.35*lush
   vertex(x-.025,y-.01,z,tone,130);vertex(x+.025,y-.01,z,tone,130);vertex(x+.08,Y,z,tone,320)
   vertex(x-.01,Y,z,bud,265);vertex(x+.12,Y+.08,z-.06,bud,360);vertex(x+.14,Y,z+.11,bud,300)
  }
  if(patches)patches.push({x,z,start,end:n,roll,density})
 }
 return {pos,rgb,n,patches}
}

// Only the editing mesh owns this cache. The seed resets per cell, so
// removing a whole tuft cannot affect the random sequence of another.
// Keep ordered, compact buffers for the same bounds and shadow behavior.
function paintedBlades(m,field,cache,roads){
 const key=JSON.stringify([m.objects,m.rooms,m.terrain.meadowSeed,m.terrain.meadowDensity,m.terrain.biome,
  roads===undefined?m.terrain.layers?.filter(l=>l?.tool==='Road'):null])
 if(cache.layout!==key||cache.roads!==roads){
  const all=blades(m,true,null,true,roads)
  cache.layout=key;cache.roads=roads
  cache.all={pos:all.pos.slice(0,all.n),rgb:all.rgb.slice(0,all.n),patches:all.patches}
 }
 const all=cache.all,patches=[]
 let n=0
 for(const p of all.patches){
  if(p.roll>=p.density*(field?.grass(p.x,p.z)??1))continue
  const start=n
  n+=p.end-p.start
  patches.push({x:p.x,z:p.z,start,end:n,offset:p.start})
 }
 const pos=new Float32Array(n),rgb=new Uint8Array(n)
 for(const p of patches){
  const end=p.offset+p.end-p.start
  pos.set(all.pos.subarray(p.offset,end),p.start)
  rgb.set(all.rgb.subarray(p.offset,end),p.start)
 }
 return {pos,rgb,patches,n}
}
