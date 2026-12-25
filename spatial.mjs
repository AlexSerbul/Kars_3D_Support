const gap=(a,b)=>Math.max(0,Math.hypot(a.x-b.x,a.z-b.z)-a.radius-b.radius)
function rawDistance(a,b){
 const vertical=Math.max(0,a.y-b.y-b.height,b.y-a.y-a.height)
 return Math.hypot(gap(a,b),vertical)+5
}
// Round once, after combining horizontal and vertical body gaps.
export function wholeFeet(ft){return Math.round(ft+1e-9)}
export function distance(a,b){return wholeFeet(rawDistance(a,b))}
export function pathLength(path){
 return path.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-path[i].x,p.y-path[i].y,p.z-path[i].z),0)
}
export function pointDistance(body,p){
 return rawDistance(body,{...p,radius:0,height:0})-5
}
// Exclusive upper boundary of rounded token range, for guides only.
export function reachBoundary(feet){return Math.floor(feet+1e-6)+.5}
export function reaches(a,b,reach,tolerance=0){
 return distance(a,b)<=reach+tolerance+1e-6
}
export function center(p){return {x:p.x,y:p.y+p.height/2,z:p.z}}
export function intersects(a,b,body){
 const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z
 let lo=0,hi=1
 if(Math.abs(dy)<1e-9){
  if(a.y<body.y||a.y>body.y+body.height)return false
 }else{
  const t=(body.y-a.y)/dy,u=t+body.height/dy
  lo=Math.max(0,Math.min(t,u))
  hi=Math.min(1,Math.max(t,u))
  if(lo>hi)return false
 }
 const length=dx*dx+dz*dz
 const t=length?Math.min(hi,Math.max(lo,((body.x-a.x)*dx+(body.z-a.z)*dz)/length)):lo
 return Math.hypot(a.x+t*dx-body.x,a.z+t*dz-body.z)<=body.radius+1e-6
}
export function flankGeometry(a,b,foe,angle=120){
 const p=center(a),q=center(b),f=center(foe)
 const u=[p.x-f.x,p.y-f.y,p.z-f.z],v=[q.x-f.x,q.y-f.y,q.z-f.z]
 const product=Math.hypot(...u)*Math.hypot(...v)
 return product>0&&u.reduce((n,x,i)=>n+x*v[i],0)/product<=Math.cos(angle*Math.PI/180)+1e-9&&intersects(p,q,foe)
}

export function samples(body){
 const count=Math.max(1,Math.ceil(25*(2*body.radius)**2*body.height/125))
 const points=[]
 for(let i=0;i<count;i++){
  const angle=i*Math.PI*(3-Math.sqrt(5))
  const radius=body.radius*Math.sqrt((i+.5)/count)
  const y=body.y+body.height*((i*Math.SQRT2+.5)%1)
  points.push({x:body.x+radius*Math.cos(angle),y,z:body.z+radius*Math.sin(angle)})
 }
 return points
}
export function inArea({kind,origin,aim,length,width=5,height,innerRadius},point){
 const x=point.x-origin.x,y=point.y-origin.y,z=point.z-origin.z
 const distance2=x*x+y*y+z*z
 if(kind==='burst'||kind==='emanation')return distance2<=length*length
 if(kind==='cube'||kind==='square')return y>=0&&y<=(kind==='cube'?length:height)&&Math.max(Math.abs(x),Math.abs(z))<=length/2
 if(kind==='ring'||kind==='cylinder'){
  const r=x*x+z*z
  return y>=0&&y<=height&&r<=length*length&&(kind==='cylinder'||r>=innerRadius*innerRadius)
 }
 const u=aim.x-origin.x,v=aim.y-origin.y,w=aim.z-origin.z
 const magnitude=Math.hypot(u,v,w)
 if(!magnitude)return false
 const axial=(x*u+y*v+z*w)/magnitude
 if(axial<0||axial>length)return false
 if(kind==='cone')return distance2<=length*length&&distance2<=2*axial*axial+1e-8
 return kind==='line'&&distance2-axial*axial<=width*width/4+1e-8
}
export function affected(area,points,clear,threshold=.25){
 let required=Math.ceil(points.length*threshold)
 for(let i=0;i<points.length&&required<=points.length-i;i++){
  const p=points[i]
  if(inArea(area,p)&&clear(area.origin,p)&&--required<=0)return true
 }
 return false
}
export function placement(caster,origin,range,clear){
 const distance=pointDistance(caster,origin)
 const blocked=!samples(caster).some(p=>clear(p,origin))
 return {distance,blocked,valid:distance<=range&&!blocked}
}

export function eyes(a){
 const r=a.radius*.8
 return [[0,0],[r,0],[-r,0],[0,r],[0,-r]].map(([x,z])=>({x:a.x+x,y:a.y+.85*a.height,z:a.z+z}))
}
export function grade(n,total,creature=false){
 if(n*10<total)return 'Blocked'
 if(n*5<=total)return 'Greater'
 if(n*5<=total*3)return 'Standard'
 return n*5<=total*4||creature?'Lesser':''
}
export function sight(a,b,clear,count=5,points=samples(b)){
 const total=points.length
 let visible=-1,eye
 for(const origin of eyes(a).slice(0,count)){
  let n=0
  for(let i=0;i<total&&n+total-i>visible;i++)if(clear(origin,points[i],true))n++
  if(n>visible){visible=n;eye=origin}
  if(n===total)break
 }
 return {sees:visible*10>=total,visible,total,eye}
}
export function evaluateSight({visible,total,eye,sees},points,clear,others){
 // A single creature must obstruct at least half. Never add silhouettes.
 const creature=others.some(o=>{
  let hits=0
  for(let i=0;i<total&&(hits+total-i)*2>=total;i++)if(intersects(eye,points[i],o)&&++hits*2>=total)return true
  return false
 })
 const effect=clear.glass===false?visible:points.reduce((n,p)=>n+Number(clear(eye,p,false)),0)
 return {sees,cover:grade(visible,total,creature),visible,total,creature,effect,eye}
}

export function observe(a,b,clear,others=[],count=5){
 const points=samples(b)
 return evaluateSight(sight(a,b,clear,count,points),points,clear,others)
}
