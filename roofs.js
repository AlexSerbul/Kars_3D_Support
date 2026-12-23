import * as T from './three.module.js'

const point=p=>new T.Vector2(p.x,p.y)

// Match RoofOps.Faces. Saved patches have already been cut at roof intersections.
function faces(o){
 const {direction,overhang:h,gradient,intercept,eaves}=o.roof
 const p=o.points.map(point)
 if(o.kind==='Patch')return [{p,y:q=>o.y+intercept+q.dot(gradient),edges:eaves.map(point)}]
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

export function makeRoof(objects){
 const panels=[],walls=[]
 const vertex=(q,y)=>[q.x,y,-q.y]
 let count=0
 for(const o of objects)if(o.roof)for(const {p,y,edges} of faces(o)){
   const triangles=T.ShapeUtils.triangulateShape(p,[])
   if(!triangles.length)continue
   count++
   for(const tri of triangles)for(const i of tri)panels.push(...vertex(p[i],y(p[i])))
   for(let i=1;i<edges.length;i+=2)spans(edges[i-1],edges[i],p,triangles,(a,b)=>{
     if(Math.max(y(a),y(b))<=o.y+.001)return
     const offset=b.clone().sub(a).normalize().rotateAround(new T.Vector2(),Math.PI/2).multiplyScalar(.5)
     const edge=(p,sign)=>{
       const q=p.clone().addScaledVector(offset,sign)
       return [vertex(q,o.y),vertex(q,Math.min(y(p),Math.max(o.y,y(q)-.015)))]
     }
     const [A,E]=edge(a,1),[B,F]=edge(b,1),[C,G]=edge(b,-1),[D,H]=edge(a,-1)
     const quad=(p,q,r,s)=>walls.push(...p,...q,...r,...p,...r,...s)
     quad(A,B,F,E);quad(C,D,H,G);quad(E,F,G,H);quad(A,D,C,B)
     quad(A,E,H,D);quad(B,C,G,F)
   })
 }
 if(!count)return null
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute([...panels,...walls],3))
 geometry.computeVertexNormals()
 geometry.addGroup(0,panels.length/3,0)
 geometry.addGroup(panels.length/3,walls.length/3,1)
 const mesh=new T.Mesh(geometry,[0x88412e,0xd6bb90].map(color=>new T.MeshStandardMaterial({color,side:T.DoubleSide})))
 mesh.userData.roofFaces=count
 mesh.castShadow=mesh.receiveShadow=true
 return mesh
}
