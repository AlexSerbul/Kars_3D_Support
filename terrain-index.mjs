import * as T from './three.module.js'
const trees=new WeakMap()
// Bounds include the actual profiled cliff vertices.
// Keep the original mesh, draw count, triangle order and exact Three hits.
export function indexTerrain(mesh){
 const g=mesh.geometry,pos=g.attributes.position
 if(pos.count<3072)return
 const blocks=[],step=192,point=new T.Vector3()
 for(let start=0;start<pos.count;start+=step){
  const end=Math.min(start+step,pos.count),box=new T.Box3()
  for(let i=start;i<end;i++)box.expandByPoint(point.fromBufferAttribute(pos,i))
  blocks.push({box,start,count:end-start})
 }
 // Contiguous children preserve triangle order and draw-range semantics.
 // Rows are already spatially ordered. A small fan-out avoids sorting cells.
 let nodes=blocks
 while(nodes.length>8){
  const parents=[]
  for(let i=0;i<nodes.length;i+=8){
   const children=nodes.slice(i,i+8),box=new T.Box3()
   for(const child of children)box.union(child.box)
   parents.push({box,children})
  }
  nodes=parents
 }
 trees.set(mesh,nodes)
 const local=new T.Ray(),inverse=new T.Matrix4(),cast=mesh.raycast
 mesh.raycast=function(ray,hits){
  local.copy(ray.ray).applyMatrix4(inverse.copy(this.matrixWorld).invert())
  const {start,count}=g.drawRange
  function visit(group){
   for(const b of group)if(local.intersectsBox(b.box)){
    if(b.children){visit(b.children);continue}
    const first=Math.max(start,b.start),end=Math.min(start+count,b.start+b.count)
    if(first>=end)continue
    g.setDrawRange(first,end-first)
    cast.call(mesh,ray,hits)
   }
  }
  try{visit(nodes)}finally{g.setDrawRange(start,count)}
 }
}

// Copy only nearby rendered triangles, retaining the terrain diagonals,
// cliff profiles and cellar cuts. UVs follow map coordinates (world -Z).
// Each overlay owns its buffers and never mutates the terrain draw range.
export function terrainPatch(mesh,x,z,w,h){
 const p=mesh.geometry.attributes.position,positions=[],uv=[]
 const l=x-w/2,r=x+w/2,b=z-h/2,t=z+h/2
 function copy(start,count){
  for(let i=start;i<start+count;i+=3){
   const a=p.getX(i),c=p.getX(i+1),d=p.getX(i+2)
   if(Math.max(a,c,d)<=l||Math.min(a,c,d)>=r)continue
   const u=-p.getZ(i),v=-p.getZ(i+1),q=-p.getZ(i+2)
   if(Math.max(u,v,q)<=b||Math.min(u,v,q)>=t)continue
   for(let j=i;j<i+3;j++){
    positions.push(p.getX(j),p.getY(j),p.getZ(j))
    uv.push((p.getX(j)-l)/w,(-p.getZ(j)-b)/h)
   }
  }
 }
 function visit(nodes){
  for(const node of nodes){
   const {min,max}=node.box
   if(max.x<=l||min.x>=r||-min.z<=b||-max.z>=t)continue
   if(node.children)visit(node.children)
   else copy(node.start,node.count)
  }
 }
 const tree=trees.get(mesh)
 if(tree)visit(tree)
 else copy(0,p.count)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 return g
}
