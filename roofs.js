import * as T from './three.module.js'

const point=p=>new T.Vector2(p.x,p.y)

// Match RoofOps.Faces. Saved patches have already been cut at roof intersections.
function faces(o){
 const {direction,overhang:h,gradient,intercept,eaves}=o.roof
 const p=o.points.map(point)
 if(o.kind==='Patch')return [{p,y:q=>o.y+intercept+q.dot(gradient),edges:eaves.map(point)}]
 if(o.roof.cone){
  const center=p.reduce((q,x)=>q.add(x),new T.Vector2()).multiplyScalar(1/p.length)
  const radius=p[0].distanceTo(center)+h
  const ring=p.map(q=>q.clone().sub(center).setLength(radius).add(center))
  return ring.map((a,i)=>{
   const b=ring[(i+1)%ring.length],normal=a.clone().lerp(b,.5).sub(center)
   return {p:[a,b,center],edges:[],y:q=>o.y+o.rise*(1-q.clone().sub(center).dot(normal)/normal.lengthSq())}
  })
 }
 if(p.length!==4)return []
 let u=p[1].clone().sub(p[0]),v=p[3].clone().sub(p[0])
 if(direction%2)[u,v]=[v,u]
 const w=u.length()+2*h,d=v.length()+2*h
 u.normalize();v.normalize()
 const at=(x,z)=>p[0].clone().addScaledVector(u,x-h).addScaledVector(v,z-h)
 function face(a,b,low,high){
   const left=Math.max(a,h),right=Math.min(b,w-h)
   const edges=[at(left,h),at(right,h),at(left,d-h),at(right,d-h)]
   if(a===0)edges.push(at(h,h),at(h,d-h))
   if(b===w)edges.push(at(w-h,h),at(w-h,d-h))
   return {p:[at(a,0),at(b,0),at(b,d),at(a,d)],edges,
     y:q=>o.y+low+(q.dot(u)-p[0].dot(u)+h-a)*(high-low)/(b-a)}
 }
 const rise=o.kind==='Flat'?0:o.rise
 if(o.kind==='Gable'&&rise>0)return [face(0,w/2,0,rise),face(w/2,w,rise,0)]
 return [direction<2?face(0,w,0,rise):face(0,w,rise,0)]
}

// Clip each original eave to the surviving face before filling the gap above the wall.
function inTriangle(q,a,b,c){
 const side=(u,v)=>v.clone().sub(u).cross(q.clone().sub(u))
 const signs=[side(a,b),side(b,c),side(c,a)]
 return Math.min(...signs)>=-1e-5||Math.max(...signs)<=1e-5
}
function spans(a,b,p,triangles,emit){
 const axis=b.clone().sub(a),cuts=[0,1]
 for(let j=0;j<p.length;j++){
   const edge=p[(j+1)%p.length].clone().sub(p[j]),delta=p[j].clone().sub(a)
   const det=axis.cross(edge)
   if(Math.abs(det)<1e-7)continue
   const t=delta.cross(edge)/det,k=delta.cross(axis)/det
   if(t>0&&t<1&&k>=0&&k<=1)cuts.push(t)
 }
 cuts.sort((a,b)=>a-b)
 for(let i=1;i<cuts.length;i++){
   const l=a.clone().lerp(b,cuts[i-1]),r=a.clone().lerp(b,cuts[i])
   if(l.distanceToSquared(r)<1e-8)continue
   const q=l.clone().lerp(r,.5)
   if(triangles.some(([a,b,c])=>inTriangle(q,p[a],p[b],p[c])))emit(l,r)
 }
}

function edgeKey(a,b){
 const key=p=>p.map(n=>Math.round(n*1e5)).join('/')
 return [key(a),key(b)].sort().join(':')
}
// A saved joined roof can consist of separate, abutting patches. A
// shared line inside the skin must never get two sets of fascia.
export function roofSeams(objects){
 const owner=new Map(),skip=new Set()
 for(const o of objects)if(o.roof)for(const {p,y} of faces(o)){
  const vertex=q=>[q.x,y(q),-q.y]
  for(const [i,a] of p.entries()){
   const id=edgeKey(vertex(a),vertex(p[(i+1)%p.length]))
   if(owner.has(id)&&owner.get(id)!==o)skip.add(id)
   else owner.set(id,o)
  }
 }
 return skip
}
export function makeRoof(objects,collision=false,seams){
 const panels=[],walls=[],glass=[],edges3D=new Map()
 // Boundary edges are collected once, before triangulation. A shared
 // slope break takes a ridge instead of two overlapping verge boards.
 function boundary(a,b,o){
  const id=edgeKey(a,b)
  if(seams?.has(id))return
  if(edges3D.has(id))edges3D.get(id).shared=true
  else edges3D.set(id,{a,b,o})
 }
 const vertex=(q,y)=>[q.x,y,-q.y]
 let count=0
 for(const o of objects)if(o.roof)for(const {p,y,edges} of faces(o)){
   const holes=(o.roof.holes??[]).map(r=>r.map(point))
   const triangles=T.ShapeUtils.triangulateShape(p,holes)
   if(!collision&&triangles.length)for(const ring of [p,...holes]){
    for(const [i,l] of ring.entries()){
     const r=ring[(i+1)%ring.length]
     if(l.distanceToSquared(r)>1e-9)boundary(vertex(l,y(l)),vertex(r,y(r)),o)
    }
   }
   p.push(...holes.flat())
   if(!triangles.length)continue
   count++
   for(const tri of triangles)for(const i of tri)panels.push(...vertex(p[i],y(p[i])))
   if(o.openings?.length)continue
   for(let i=1;i<edges.length;i+=2)spans(edges[i-1],edges[i],p,triangles,(a,b)=>{
     if(Math.max(y(a),y(b))<=o.y+.001)return
     const offset=b.clone().sub(a).normalize().rotateAround(new T.Vector2(),Math.PI/2).multiplyScalar(collision ? .5 : .48)
     const edge=(p,sign)=>{
       const q=p.clone().addScaledVector(offset,sign)
       return [vertex(q,o.y),vertex(q,Math.min(y(p),Math.max(o.y,y(q)-.015)))]
     }
     const [A,E]=edge(a,1),[B,F]=edge(b,1),[C,G]=edge(b,-1),[D,H]=edge(a,-1)
     const quad=(p,q,r,s)=>walls.push(...p,...q,...r,...p,...r,...s)
     quad(A,B,F,E);quad(C,D,H,G);quad(E,F,G,H);if(collision)quad(A,D,C,B)
     quad(A,E,H,D);quad(B,C,G,F)
   })
 }
 for(const o of objects)if(o.roof&&o.openings?.length)for(const strip of infill(o).strips){
  const {u,v,offset,lo,hi,A,B}=strip
  const out=strip.glass?glass:walls
  const side=strip.glass?.25:1
  const edge=(p,a,b,k)=>[vertex(p.clone().addScaledVector(offset,k*side),a),vertex(p.clone().addScaledVector(offset,k*side),b)]
  const [a,e]=edge(u,lo,A,1),[b,f]=edge(v,hi,B,1),[c,g]=edge(v,hi,B,-1),[d,h]=edge(u,lo,A,-1)
  const quad=(p,q,r,s)=>out.push(...p,...q,...r,...p,...r,...s)
  quad(a,b,f,e);quad(c,d,h,g);quad(e,f,g,h);quad(a,d,c,b);quad(a,e,h,d);quad(b,c,g,f)
 }
 if(collision==='opaque')return panels.concat(walls)
 if(collision)return [...panels,...walls,...glass]
 if(!count)return null
 const geometry=new T.BufferGeometry()
 const trim=[],uv=[]
 // Timber only on intact rectangular gables. Build in the existing fascia
 // batch after the collision return so the roof keeps its original hull.
 for(const o of objects){
  if(o.kind!=='Gable'||o.points.length!==4||o.openings?.length||o.roof?.holes?.length||!o.roof||o.roof.cone||o.rise<3||o.roof.overhang<.6)continue
  const p=o.points.map(point),i=o.roof.direction%2?3:1
  const u=p[i].clone().sub(p[0]),v=p[4-i].clone().sub(p[0])
  const half=u.length()/2,depth=v.length(),slope=o.rise/(half+o.roof.overhang)
  u.normalize();v.normalize()
  if(half<4||depth<3||slope<.28||slope>2||Math.abs(u.dot(v))>.001)continue
  for(const sign of [-1,1]){
   if(seams?.size&&faces(o).some(f=>f.p.some((q,j)=>{
    const next=f.p[(j+1)%f.p.length]
    return seams.has(edgeKey(vertex(q,f.y(q)),vertex(next,f.y(next))))
   })))continue
   const origin=p[0].clone().addScaledVector(u,half).addScaledVector(v,sign>0?depth:0)
   function board(a,b,c,d,w,extension){
    const len=Math.hypot(c-a,d-b),dx=-(d-b)*w/(2*len),dy=(c-a)*w/(2*len)
    const quad=[[a-dx,b-dy],[c-dx,d-dy],[c+dx,d+dy],[a+dx,b+dy]]
    const coords=[[0,0],[len,0],[len,w],[0,w]]
    function push(k,t){
     const [x,h]=quad[k]
     trim.push(...vertex(origin.clone().addScaledVector(u,x).addScaledVector(v,sign*t),o.y+h))
     uv.push(...coords[k])
    }
    for(const k of [0,1,2,0,2,3])push(k,extension)
    for(let k=0;k<4;k++){
     const j=(k+1)%4
     push(k,.47);push(j,.47);push(j,extension)
     push(k,.47);push(j,extension);push(k,extension)
    }
   }
   const r=half-.28,high=o.rise-.2*slope
   board(-half,.16,half,.16,.32,.57)
   board(0,0,0,high,.39,.56)
   for(const side of [-1,1]){
    const x=r*side
    board(x,.17,0,o.rise*.62,.28,.523)
    const n=Math.min(5,Math.max(1,Math.round(r/3)-1))
    for(let k=1;k<=n;k++){
     const a=x*k/(n+1)
     board(a,0,a,o.rise-(Math.abs(a)+.13)*slope,.26,.504)
    }
   }
   const span=(o.rise*.38-.14)/slope
   if(span>.7&&span<half)board(-span,o.rise*.62,span,o.rise*.62,.28,.54)
  }
 }
 for(const {a,b,o,shared} of edges3D.values()){
  const len=Math.hypot(b[0]-a[0],b[2]-a[2])
  const x=(b[2]-a[2])/len,z=(a[0]-b[0])/len
  const offset=(p,h,d)=>[p[0]+d*x,p[1]+h,p[2]+d*z]
  function strip(h,d,k,e,t,v){
   const A=offset(a,h,d),B=offset(b,h,d),C=offset(b,k,e),D=offset(a,k,e)
   trim.push(...A,...B,...C,...A,...C,...D)
   uv.push(0,t,len,t,len,v,0,t,len,v,0,v)
  }
  if(!shared){
   // Continuous vertical fascia shares both endpoints with the panel.
   // A folded lower lip gives the verge a visible underside.
   strip(0,0,-.33,0,0,.33)
   if(!o.roof.cone&&o.kind!=='Patch'&&o.roof.overhang>.1){
    const center=o.points.reduce((s,p)=>s+(p.x-a[0])*x+(-p.y-a[2])*z,0)
    // Return the lip diagonally into the corner so even flat eaves
    // have no coincident underside triangles.
    const lip=Math.min(.079,len*.2),inset=lip*Math.sign(center)
    const A=offset(a,-.33,0),B=offset(b,-.33,0)
    const C=offset(b,-.33,inset),D=offset(a,-.33,inset)
    C[0]+=z*lip;C[2]-=x*lip;D[0]-=z*lip;D[2]+=x*lip
    trim.push(...A,...B,...C,...A,...C,...D)
    uv.push(0,.33,len,.33,len-lip,.41,0,.33,len-lip,.41,lip,.41)
   }
  }else if(o.kind==='Gable'){
   const cap=Math.min(.245,len*.07,o.rise*.12)
   const slope=o.rise/((o.roof.direction%2?point(o.points[3]):point(o.points[1])).distanceTo(point(o.points[0]))*.5+o.roof.overhang)
   for(const sign of [1,-1]){
    strip(0,sign*cap,.117,0,1,1.25)
    strip(-cap*slope,sign*cap,0,sign*cap,.75,1)
   }
   for(const p of [a,b]){
    for(const sign of [-1,1]){
     trim.push(...p,...offset(p,-cap*slope,sign*cap),...offset(p,0,sign*cap))
     uv.push(0,1,.245,.75,.245,1)
    }
    trim.push(...offset(p,0,-cap),...offset(p,0,cap),...offset(p,.117,0))
    uv.push(0,1,.49,1,.245,1.25)
   }
  }
 }
 const base=[...panels,...walls,...glass]
 geometry.setAttribute('position',new T.Float32BufferAttribute([...base,...trim],3))
 if(trim.length){
  const data=new Float32Array((base.length+trim.length)/3*2)
  data.set(uv,base.length/3*2)
  geometry.setAttribute('uv',new T.BufferAttribute(data,2))
 }
 geometry.computeVertexNormals()
 geometry.addGroup(0,panels.length/3,0)
 geometry.addGroup(panels.length/3,walls.length/3,1)
 const mesh=new T.Mesh(geometry,[0x88412e,0xd6bb90].map(color=>new T.MeshStandardMaterial({color,side:T.DoubleSide})))
 const roof=objects.find(o=>o.roof).roof,surface=roof.surface
 Object.assign(mesh.material[0].userData,{detail:'roof',frost:surface==='frost',paint:roof.surfaceColor,trim:roof.trimColor,layer:surface==='frost'?1:Math.max(0,['pantile','slate','cedar','thatch','copper'].indexOf(surface))})
 Object.assign(mesh.material[1].userData,{detail:'gable',paint:roof.gableColor,trim:roof.trimColor})
 if(glass.length){
  geometry.addGroup((panels.length+walls.length)/3,glass.length/3,2)
  mesh.material.push(new T.MeshStandardMaterial({color:Number.isInteger(roof.glassColor)?roof.glassColor:0x8cbfc1,transparent:true,opacity:.29,depthWrite:false,side:T.DoubleSide}))
 }
 if(glass.length)mesh.material[2].userData.glazing=true
 if(trim.length){
  geometry.addGroup(base.length/3,trim.length/3,mesh.material.length)
  const fascia=new T.MeshStandardMaterial({color:0x63452e,side:T.DoubleSide})
  Object.assign(fascia.userData,{detail:'fascia',paint:roof.trimColor})
  mesh.material.push(fascia)
 }
 mesh.userData.roofFaces=count
 mesh.castShadow=mesh.receiveShadow=true
 return mesh
}
export function describe(o){
 const plain=({x,y})=>({x,y})
 return faces(o).map(({p,edges,y})=>{
  const intercept=y(new T.Vector2())-o.y
  return {points:p.map(plain),roof:{eaves:edges.map(plain),intercept,
   gradient:{x:y(new T.Vector2(1,0))-o.y-intercept,y:y(new T.Vector2(0,1))-o.y-intercept}}}
 })
}
// Treat each sloping infill as a set of vertical strips. Shared by the
// roof mesh, navigation and authoring validation, including ridge crossings.
export function infill(o){
 const strips=[],coverage=new Map()
 for(const {p,y,edges} of faces(o)){
  const holes=(o.roof.holes??[]).map(r=>r.map(point))
  const triangles=T.ShapeUtils.triangulateShape(p,holes)
  p.push(...holes.flat())
  for(let i=1;i<edges.length;i+=2)spans(edges[i-1],edges[i],p,triangles,(a,b)=>{
   const n=a.distanceTo(b)
   if(n<1e-6||Math.max(y(a),y(b))<=o.y+.001)return
   const offset=b.clone().sub(a).normalize().rotateAround(new T.Vector2(),Math.PI/2).multiplyScalar(.5)
   const path=o.roof.openingPath??o.points
   let start=null,dir=1,at=0
   for(let j=0;j<path.length;j++){
    const u=point(path[j]),v=point(path[(j+1)%path.length]),l=u.distanceTo(v)
    if(Math.abs(a.distanceTo(u)+a.distanceTo(v)-l)<.001&&Math.abs(b.distanceTo(u)+b.distanceTo(v)-l)<.001){
     start=at+a.distanceTo(u);dir=a.distanceTo(u)<b.distanceTo(u)?1:-1;break
    }
    at+=l
   }
   const cuts=new Set([0,n]),holes=[]
   for(const op of o.openings??[]){
    if(start===null)continue
    const c=(op.distance-start)*dir,left=c-op.width/2,right=c+op.width/2
    if(right<=0||left>=n)continue
    holes.push({op,c})
    for(let k=0;k<=24;k++)if(!k||k===24||op.arch)cuts.add(Math.max(0,Math.min(n,c-op.width/2*Math.cos(k*Math.PI/24))))
   }
   const list=[...cuts].sort((u,v)=>u-v)
   for(let k=1;k<list.length;k++){
    const l=list[k-1],r=list[k],mid=(l+r)/2
    if(r-l<.00001)continue
    const u=a.clone().lerp(b,l/n),v=a.clone().lerp(b,r/n)
    const top=q=>Math.max(o.y,Math.min(y(q),y(q.clone().add(offset)),y(q.clone().sub(offset)))-.015)
    const hit=holes.find(({op,c})=>Math.abs(mid-c)<op.width/2)
    const add=(lo,hi,A,B,glass=false)=>strips.push({u,v,offset,lo,hi,A,B,glass})
    if(!hit){add(o.y,o.y,top(u),top(v));continue}
    const {op,c}=hit,sill=o.y+(op.window?3:0)
    const head=x=>sill+op.height-(op.arch?Math.min(op.width/2,op.height*.4)*(1-Math.sqrt(Math.max(0,1-((x-c)*2/op.width)**2))):0)
    const L=head(l),R=head(r)
    if(L<=top(u)+.001&&R<=top(v)+.001){
     const interval=[start+dir*l,start+dir*r].sort((a,b)=>a-b)
     if(!coverage.has(op.id))coverage.set(op.id,[])
     coverage.get(op.id).push(interval)
    }
    if(op.window){
     add(o.y,o.y,sill,sill);add(sill,sill,L,R,true)
    }
    add(L,R,top(u),top(v))
   }
  })
 }
 return {strips,coverage,valid:(o.openings??[]).every(op=>covered(op,coverage.get(op.id)))}
}
function covered(op,intervals=[]){
 let end=op.distance-op.width/2
 for(const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])){
  if(lo>end+.001)return false
  end=Math.max(end,hi)
 }
 return end>=op.distance+op.width/2-.001
}
export function roofClear(input){
 const objects=Array.isArray(input)?input:[input]
 const spans=new Map()
 for(const o of objects){
  for(const [key,list] of infill(o).coverage){
   if(!spans.has(key))spans.set(key,[])
   spans.get(key).push(...list)
  }
 }
 return objects.every(o=>(o.openings??[]).every(op=>covered(op,spans.get(op.id))))
}

// Rays use the same saved triangles as Play, including cuts, slopes and
// infill. The camera's roof toggle never enters this index.
export function roofBlocker(objects){
 const roofs=[]
 for(const o of objects)if(o.roof){
  const raw=makeRoof([o],'opaque'),vertices=[]
  for(let i=0;i<raw.length;i+=3)vertices.push(new T.Vector3(raw[i],raw[i+1],-raw[i+2]))
  // Close roundoff cracks exactly on a shared diagonal or ridge.
  const center=new T.Vector3()
  for(let i=0;i<vertices.length;i+=3){
   center.copy(vertices[i]).add(vertices[i+1]).add(vertices[i+2]).divideScalar(3)
   for(let j=i;j<i+3;j++)vertices[j].lerp(center,-1e-9)
  }
  if(vertices.length)roofs.push({box:new T.Box3().setFromPoints(vertices),vertices})
 }
 if(!roofs.length)return null
 const low=Math.min(...roofs.map(r=>r.box.min.y)),high=Math.max(...roofs.map(r=>r.box.max.y))
 const ray=new T.Ray(),hit=new T.Vector3(),bounds=new T.Box3(),end=new T.Vector3()
 return (a,b)=>{
  if(Math.max(a.y,b.y)<low||Math.min(a.y,b.y)>high)return false
  ray.origin.copy(a);end.copy(b)
  bounds.makeEmpty().expandByPoint(ray.origin).expandByPoint(end)
  const size=ray.direction.subVectors(end,ray.origin).length()
  if(size<1e-7)return false
  ray.direction.divideScalar(size)
  for(const {box,vertices:v} of roofs){
   if(!bounds.intersectsBox(box)||!ray.intersectsBox(box))continue
   for(let i=0;i<v.length;i+=3){
    if(!ray.intersectTriangle(v[i],v[i+1],v[i+2],false,hit))continue
    const d=ray.origin.distanceTo(hit)
    if(d>1e-6&&d<size-1e-6)return true
   }
  }
  return false
 }
}
