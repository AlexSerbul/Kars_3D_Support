import * as T from './three.module.js'
// Build-only broad phase. Bounds include the actual profiled cliff vertices.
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
