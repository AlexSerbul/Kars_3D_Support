import * as T from './three.module.js'

// The front and rear contours share the exact through-cut used by sight.
// Build only the two remaining strips. A closed tip has no internal reveal.
export function breachMesh(op,base){
 const points=[],broken=[],rows=op.breach.profile
 let damage=false
 function tri(a,b,c,reverse){
  const ab=b.map((x,i)=>x-a[i]),ac=c.map((x,i)=>x-a[i])
  if(!ab.some((x,i)=>Math.abs(x*ac[(i+1)%3]-ac[i]*ab[(i+1)%3])>1e-10))return
  if(damage)broken.push(points.length/3)
  points.push(...a,...(reverse?c:b),...(reverse?b:c))
 }
 function quad(a,b,c,d,reverse){
  tri(a,b,c,reverse);tri(a,c,d,reverse)
 }
 for(const sign of [1,-1]){
  const end=-sign*op.width/2
  const x=p=>sign*Math.max(-op.width/2,Math.min(op.width/2,sign*(p[sign===1?'left':'right']-op.distance)))
  const open=p=>p.right>p.left
  for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i],l=x(a),r=x(b)
   for(const face of [1,-1]){
    const z=face*.5
    damage=false
    quad([end,a.y,z],[l,a.y,z],[r,b.y,z],[end,b.y,z],face!==sign)
    // Shallow fractured plates seated in the surviving courses. Their
    // projection stays on solid material even for very narrow slivers.
    if((open(a)||open(b))&&b.y-a.y>.12){
     damage=true
     const noise=Math.sin((op.breach.seed??0)*.31+(base+a.y)*73+face*13+sign*3)
     function corner(t,k,d){
      const edge=l+(r-l)*t,w=Math.min(Math.abs(edge-end)*.97,.92+.37*noise)
      return [edge-sign*w*k,a.y+(b.y-a.y)*t,z+face*d*w]
     }
     const rim=[corner(.02,0,0),corner(.97,0,0),corner(.85,1,0),corner(.11,.89,0)]
     const d=.21+.08*noise
     const ridge=[corner(.13,.03,d),corner(.84,.07,d*.82),corner(.69,.68,d*.5),corner(.21,.55,d*.73)]
     for(let j=0;j<4;j++){
      const k=(j+1)%4
      quad(rim[j],rim[k],ridge[k],ridge[j],face!==sign)
     }
     quad(...ridge,face!==sign)
    }
   }
   damage=true
   if((open(a)||open(b))&&(l!==end||r!==end))
    quad([l,a.y,.5],[l,a.y,-.5],[r,b.y,-.5],[r,b.y,.5],sign<0)
  }
  damage=false
  for(const p of [rows[0],rows.at(-1)]){
   quad([end,p.y,.5],[x(p),p.y,.5],[x(p),p.y,-.5],[end,p.y,-.5],(sign<0)!==(p===rows[0]))
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(points,3))
 g.computeVertexNormals()
 g.userData.broken=broken
 return g
}
