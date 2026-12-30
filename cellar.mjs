import * as T from './three.module.js'

// Subtract each deck triangle in horizontal coordinates. Intersections
// interpolate the original terrain plane including height and vertex tint.
// Both the renderer and the indexed pointer ray see the resulting opening.
export function excavate(geometry,decks){
 const cuts=[]
 for(const deck of decks){
  const points=deck.points.map(p=>new T.Vector2(p.x,p.y))
  for(const indices of T.ShapeUtils.triangulateShape(points,[])){
   const tri=indices.map(i=>points[i])
   if(T.ShapeUtils.isClockWise(tri))tri.reverse()
   cuts.push({tri,box:new T.Box2().setFromPoints(tri)})
  }
 }
 const {position:p,color:c,karsSoil:soil}=geometry.attributes
 const pos=[],colors=[],layers=[]
 const vertex=i=>[p.getX(i),-p.getZ(i),p.getY(i),c.getX(i),c.getY(i),c.getZ(i)]
 function subtract(poly,{tri},result){
  for(let k=0;k<3&&poly.length>=3;k++){
   const a=tri[k],b=tri[(k+1)%3],inside=[],outside=[]
   const side=v=>(b.x-a.x)*(v[1]-a.y)-(b.y-a.y)*(v[0]-a.x)
   let u=poly.at(-1),d=side(u)
   for(const v of poly){
    const e=side(v)
    if(d*e<0){
     const q=u.map((x,i)=>x+(v[i]-x)*d/(d-e))
     inside.push(q);outside.push(q)
    }
    if(e<=0)outside.push(v)
    if(e>=0)inside.push(v)
    u=v;d=e
   }
   if(outside.length>=3)result.push(outside)
   poly=inside
  }
 }
 for(let i=0;i<p.count;i+=3){
  const west=Math.min(p.getX(i),p.getX(i+1),p.getX(i+2)),east=Math.max(p.getX(i),p.getX(i+1),p.getX(i+2))
  const south=-Math.max(p.getZ(i),p.getZ(i+1),p.getZ(i+2)),north=-Math.min(p.getZ(i),p.getZ(i+1),p.getZ(i+2))
  let parts
  for(const cut of cuts){
   const {min,max}=cut.box
   if(west>=max.x||east<=min.x||south>=max.y||north<=min.y)continue
   const next=[]
   for(const poly of parts??[[vertex(i),vertex(i+1),vertex(i+2)]])subtract(poly,cut,next)
   parts=next
   if(!parts.length)break
  }
  if(!parts){
   for(let k=i;k<i+3;k++){
    pos.push(p.getX(k),p.getY(k),p.getZ(k));colors.push(c.getX(k),c.getY(k),c.getZ(k))
    if(soil)layers.push(soil.getX(k))
   }
   continue
  }
  for(const poly of parts)for(let k=2;k<poly.length;k++){
   const a=poly[0],b=poly[k-1],v=poly[k]
   if(Math.abs((b[0]-a[0])*(v[1]-a[1])-(v[0]-a[0])*(b[1]-a[1]))<1e-10)continue
   for(const q of [a,b,v]){
    pos.push(q[0],q[2],-q[1]);colors.push(q[3],q[4],q[5])
    if(soil)layers.push(soil.getX(i))
   }
  }
 }
 geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 if(soil)geometry.setAttribute('karsSoil',new T.Uint8BufferAttribute(layers,1))
}
