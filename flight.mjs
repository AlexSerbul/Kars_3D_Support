import {breachHit} from './breach.mjs'
import {makeRoof} from './roofs.js'

// Clip the sweep to the interval in which the moving body overlaps a blocker.
function interval(a,b,min,max){
 if(Math.max(a.y,b.y)<=min||Math.min(a.y,b.y)>=max)return null
 if(a.y===b.y)return [0,1]
 const lo=(min-a.y)/(b.y-a.y),hi=(max-a.y)/(b.y-a.y)
 return [Math.max(0,Math.min(lo,hi)),Math.min(1,Math.max(lo,hi))]
}

export function airspace(map,edges,floors,terrain,{inside,mix,gap,length}){
 const solids=[],triangles=[]
 const bounds=poly=>({
  left:Math.min(...poly.map(p=>p.x)),right:Math.max(...poly.map(p=>p.x)),
  front:Math.min(...poly.map(p=>p.z)),back:Math.max(...poly.map(p=>p.z))
 })
 for(const f of floors)solids.push({...bounds(f.poly),...f})
 for(const o of map.objects)for(const t of o.stairs?.steps??[]){
  const c=Math.cos(t.angle??0),s=Math.sin(t.angle??0)
  const poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>({
   x:t.x+(c*i*t.width-s*j*t.depth)/2,z:t.z+(s*i*t.width+c*j*t.depth)/2
  }))
  solids.push({...bounds(poly),poly,cuts:[],y:t.y,base:o.stairs.filled?o.y:t.y-1})
 }
 const mesh=makeRoof(map.objects,true)
 for(let i=0;i<mesh.length;i+=9){
  const poly=[i,i+3,i+6].map(k=>({x:mesh[k],y:mesh[k+1],z:-mesh[k+2]}))
  triangles.push({...bounds(poly),poly,base:Math.min(...poly.map(p=>p.y)),top:Math.max(...poly.map(p=>p.y))})
 }
 const close=(a,b,poly,r)=>poly.some((p,i)=>gap(a,b,p,poly[(i+1)%poly.length])<r)
 // In the moving frame the triangle sweeps a prism. Its projection within
 // the token's vertical span is the convex hull of the clipped prism edges.
 function roofHit(a,b,poly,r,h){
  const pts=[]
  const relative=(p,q)=>({x:p.x-q.x,z:p.z-q.z,y:p.y-q.y})
  const start=poly.map(p=>relative(p,a)),end=poly.map(p=>relative(p,b))
  function clip(p,q){
   const range=interval(p,q,.0005,h-.0005)
   if(range)for(const t of range)pts.push(mix(p,q,t))
  }
  for(let i=0;i<3;i++){
   clip(start[i],end[i]);clip(start[i],start[(i+1)%3]);clip(end[i],end[(i+1)%3])
  }
  if(!pts.length)return false
  pts.sort((p,q)=>p.x-q.x||p.z-q.z)
  function half(list){
   const side=[]
   for(const p of list){
    while(side.length>1){
     const u=side.at(-2),v=side.at(-1)
     if((v.x-u.x)*(p.z-u.z)>(v.z-u.z)*(p.x-u.x))break
     side.pop()
    }
    side.push(p)
   }
   side.pop();return side
  }
  const hull=half(pts).concat(half(pts.reverse())),zero={x:0,y:0,z:0}
  return inside(zero,hull)||close(zero,zero,hull,r)
 }
 function free(a,b,r,h,others,skip){
  r-=.0005
  const x=Math.min(a.x,b.x)-r,X=Math.max(a.x,b.x)+r,z=Math.min(a.z,b.z)-r,Z=Math.max(a.z,b.z)+r
  const far=e=>x>e.right||X<e.left||z>e.back||Z<e.front
  function hits(e,p,q){
   const range=interval(a,b,e.base-h+.0005,e.top-.0005)
   return range&&gap(mix(a,b,range[0]),mix(a,b,range[1]),p,q)<r+e.r
  }
  for(const e of edges)if(e.type!=='seat'&&e.type!=='void'&&!far(e)&&!skip?.has(e.box??e)&&(e.cut?breachHit(e,a,b,Math.max(0,r),h):hits(e,e.a,e.b)))return false
  for(const o of others)if(hits({base:o.y,top:o.y+o.height,r:o.radius},o,o))return false
  for(const f of solids){
   if(far(f))continue
   const range=interval(a,b,f.base-h+.0005,f.y-.0005)
   if(!range)continue
   const p=mix(a,b,range[0]),q=mix(a,b,range[1])
   if((inside(p,f.poly)||close(p,q,f.poly,r))&&!f.cuts.some(c=>inside(p,c)&&!close(p,q,c,r)))return false
  }
  for(const t of triangles)if(!far(t)&&interval(a,b,t.base-h,t.top)&&roofHit(a,b,t.poly,r,h))return false
  const n=Math.max(1,Math.ceil(length(a,b)))
  for(let i=0;i<=n;i++){
   const p=mix(a,b,i/n),y=terrain(p)
   if(y!=null&&p.y<y-.0005)return false
  }
  return true
 }
 function plan(a,b,r,h,others,legal=()=>true,skip){
  const valid=(p,q)=>legal(p,q)&&free(p,q,r,h,others,skip)
  if(!valid(a,a)||!valid(b,b))return null
  if(valid(a,b))return [a,b]
  // A deck lip often blocks a diagonal even with an open vertical shaft.
  // Test the two orthogonal alternatives before expanding the search.
  if(Math.abs(a.y-b.y)>.0005){
   for(const corner of [{x:a.x,z:a.z,y:b.y},{x:b.x,z:b.z,y:a.y}]){
    if(valid(a,corner)&&valid(corner,b))return [a,corner,b]
   }
  }
  // Bounded best-first search on one-foot voxels, then sweep each shortcut.
  const open=[],best=new Map()
  function add(p,parent){
   const key=p.x+':'+p.y+':'+p.z,g=parent?parent.g+length(parent.p,p):0
   if(g>=(best.get(key)??Infinity)||parent&&!valid(parent.p,p))return
   best.set(key,g)
   const node={p,parent,key,g,f:g+1.25*length(p,b)}
   let l=0,u=open.length
   while(l<u){const m=(l+u)>>1;if(open[m].f>node.f)l=m+1;else u=m}
   open.splice(l,0,node)
  }
  add(a,null)
  for(let count=0;open.length&&count<1800;count++){
   const node=open.pop(),p=node.p
   if(node.g>best.get(node.key))continue
   if(valid(p,b)){
    const chain=[b]
    for(let n=node;n;n=n.parent)chain.push(n.p)
    const route=[a]
    for(let i=chain.length-1;i>0;){
     let j=0
     while(j<i-1&&!valid(chain[i],chain[j]))j++
     route.push(chain[j]);i=j
    }
    return route
   }
   for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
    if(x||y||z)add({x:Math.round(p.x)+x,y:Math.round(p.y)+y,z:Math.round(p.z)+z},node)
   }
  }
  return null
 }
 return {free,plan}
}