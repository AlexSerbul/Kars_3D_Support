import * as T from './three.module.js'

// The front and rear contours share the exact through-cut used by sight.
// Build only the two remaining strips. A closed tip has no internal reveal.
export function breachMesh(op,base,section){
 const points=[],broken=[],rows=op.breach.profile
 let damage=null,skin=0
 const wrapped=[]
 function tri(a,b,c,reverse){
  const ab=b.map((x,i)=>x-a[i]),ac=c.map((x,i)=>x-a[i])
  if(!ab.some((x,i)=>Math.abs(x*ac[(i+1)%3]-ac[i]*ab[(i+1)%3])>1e-10))return
  if(damage!=null)broken.push([points.length/3,damage])
  if(skin)wrapped.push([points.length/3,skin])
  points.push(...a,...(reverse?c:b),...(reverse?b:c))
 }
 function quad(a,b,c,d,reverse){
  tri(a,b,c,reverse);tri(a,c,d,reverse)
 }
 for(const sign of [1,-1]){
  const end=-sign*op.width/2
  const x=p=>sign*Math.max(-op.width/2,Math.min(op.width/2,sign*(p[sign===1?'left':'right']-op.distance)))
  const open=p=>p.right>p.left
  // Sweep each exposed face from the exact jamb to the surviving wall.
  // First half foot stays square to the ray. Relief beyond that returns
  // into the wall, so a fragment can never bridge the through-cut.
  for(const face of [1,-1]){
   const material=face>0?section?.front:section?.back
   const log=material==='log',brick=material==='house'||!material&&!!section
   const kind=log?2:brick?0:1,pitch=log?1:brick?.625:1.25
   const random=(course,salt)=>{
    const n=Math.sin(course*41.37+face*23+sign*17+salt*83+(op.breach.seed??0)*.37)*43758.54
    return n-Math.floor(n)
   }
   const reverse=face===sign
   for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i],l=x(a),r=x(b)
    damage=null
    if(!open(a)&&!open(b)){
     quad([end,a.y,face*.5],[l,a.y,face*.5],[r,b.y,face*.5],[end,b.y,face*.5],!reverse)
     continue
    }
    const heights=[a.y,b.y]
    for(let c=Math.floor((base+a.y)/pitch);c*pitch<base+b.y;c++){
     for(const t of log?[.02,.22,.52,.78,.98,1]:brick?[.045,.39,.68,.94,1]:[.045,.94,1]){
      const y=(c+t)*pitch-base
      if(y>a.y+1e-5&&y<b.y-1e-5)heights.push(y)
     }
    }
    heights.sort((a,b)=>a-b)
    for(let j=1;j<heights.length;j++){
     const low=heights[j-1],high=heights[j],course=Math.floor((base+(low+high)/2)/pitch)
     const n=k=>random(course,k),value=.63+.34*n(1)
     const inset=brick?.51+.16*n(6):.53
     const span=log?1.35+.55*n(2):brick?.8+.7*n(2):1.05+1.12*n(2)
     const depth=(log?.13:brick?.09:.10)+n(3)*(brick?.16:.23)
     function sectionAt(y){
      const t=(y-a.y)/(b.y-a.y),edge=l+(r-l)*t
      const u=Math.max(0,Math.min(1,(base+y)/pitch-course))
      const seam=Math.min(1,u/.045,(1-u)/.06)
      const live=Math.min(1,(y-rows[0].y)*14,(rows.at(-1).y-y)*14,
       (open(a)?1:(y-a.y)*14),(open(b)?1:(b.y-y)*14))
      const w=Math.min(Math.abs(end-edge)*.99,span)
      const h=Math.min(w*.32,depth)*seam*live
      const split=log?(.12+.21*n(4)+.12*Math.sin(u*14+n(7)*4)):.08+.11*n(4)+.06*u
      const crown=log?Math.sqrt(Math.max(0,1-(2*u-1)**2)):1
      const point=(k,d)=>[edge-sign*w*k,y,face*(.5+d*h)]
      const neck=Math.max(split,h/(w||1))
      const row=[point(0,0),point(neck*.58,crown*.51),point(neck,crown)]
      if(brick){
       // A torn skim of lime plaster still covers the outer part of each
       // brick. Carry its edge over the course with an uneven undercut.
       const flake=Math.max(neck+.09,inset+.11*Math.sin(11*u+6*n(7))+.062*Math.cos(18*u+6*n(8)))
       row.push(point(flake-.049,.72),point(flake,1))
      }else row.push(point(inset,crown*.90))
      row.push(point(1,0),[end,y,face*.5])
      return row
     }
     const bot=sectionAt(low),top=sectionAt(high)
     // Project the existing wall finish all the way to the break. The
     // shoulder eases back under the same normal map, even on steep faces.
     // House walls lose the plaster only in the last fractured brick lip.
     const joint=brick&&(low+high+2*base)/pitch-2*course<.1
     for(let k=0;k<bot.length-1;k++){
      skin=k>=(brick?3:2)?face:0
      damage=skin?null:kind+value*(k===0?.68:joint&&k===2?.42:1)
      quad(bot[k],bot[k+1],top[k+1],top[k],reverse)
     }
     skin=0
    }
   }
  }
  for(let i=1;i<rows.length;i++){
   const a=rows[i-1],b=rows[i],l=x(a),r=x(b)
   if(!open(a)&&!open(b)||l===end&&r===end)continue
   for(const face of [1,-1]){
    const mat=face>0?section?.front:section?.back
    damage=(mat==='log'?2:mat==='house'?0:1)+.39
    quad([l,a.y,face*.5],[l,a.y,0],[r,b.y,0],[r,b.y,face*.5],face!==sign)
   }
  }
  damage=null
  for(const p of [rows[0],rows.at(-1)]){
   quad([end,p.y,.5],[x(p),p.y,.5],[x(p),p.y,-.5],[end,p.y,-.5],(sign<0)!==(p===rows[0]))
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(points,3))
 g.computeVertexNormals()
 // Match the undamaged face basis at every shared vertex. This also
 // selects the exact same UVs, coat, face paint and normal-map tangents.
 for(const [first,z] of wrapped)for(let k=first;k<first+3;k++)g.attributes.normal.setXYZ(k,0,0,z)
 g.userData.broken=broken
 return g
}
