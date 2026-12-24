import * as T from './three.module.js'
import {reserved,overlay,hull,badge} from './ink.mjs'

const vector=p=>new T.Vector3(p.x,p.y,-p.z)
const ft=n=>String(Math.round(n*10)/10)
export function aiming(root,v,hits,allowed){
 const {layer,line,label,pixel}=overlay(root,v)
 const ray=line('trace'),dot=line('aim-dot'),halo=line('area-rim',false)
 const silhouette=line('affected'),leader=line('leader',false)
 const size=label('measure size'),distance=label('measure distance')
 let data
 function clear(){
  data=null
  layer.style.display='none'
  size.hidden=distance.hidden=true
 }
 clear()
 function paint(){
  if(!data)return
  const {area,start,end,reason,measurement,caption}=data
  const [x,y]=pixel(start),[u,w]=pixel(end)
  const used=reserved(root,v)
  const text=reason?reason+' · '+measurement:measurement
  const separated=Math.hypot(u-x,w-y)>90
  distance.textContent=text
  distance.hidden=!separated
  size.textContent=caption+(separated?'':' · '+text)
  size.hidden=false
  let leads=badge(size,u,w,used,1)
  if(separated)leads+=badge(distance,(x+u)/2,(y+w)/2,used,-1)
  leader(leads)
  ray('M'+x+','+y+'L'+u+','+w)
  dot('M'+(u-5)+','+w+'a5,5 0 1,0 10,0a5,5 0 1,0 -10,0')
  let outline=''
  for(const id of hits){
   const p=v.pawns.get(id)
   if(!p?.visible||!allowed(canvas.tokens.get(id)))continue
   const pts=[],r=v.miniDiameter(p.userData)/2
   for(let i=0;i<48;i++){
    const a=i*Math.PI/24
    for(const h of [0,p.userData.height])pts.push(v.project(p.position.x+r*Math.cos(a),p.position.y+h,-p.position.z+r*Math.sin(a)))
   }
   outline+=hull(pts)
  }
  silhouette(outline)
  const o=vector(area.origin),d=area.length
  function circle(c,n,r){
   const a=new T.Vector3(0,1,0)
   if(Math.abs(n.y)>.97)a.set(1,0,0)
   a.cross(n).normalize()
   const b=n.clone().cross(a)
   const pts=[]
   for(let j=0;j<96;j++){
    const t=j*Math.PI/48
    const p=c.clone().addScaledVector(a,r*Math.cos(t)).addScaledVector(b,r*Math.sin(t))
    pts.push(v.project(p.x,p.y,-p.z))
   }
   return 'M'+pts.join('L')+'Z'
  }
  if(['burst','emanation'].includes(area.kind)){
   const n=v.camera.position.clone().sub(o),dist=n.length()
   n.normalize()
   const edge=dist>d?circle(o.clone().addScaledVector(n,d*d/dist),n,d*Math.sqrt(1-(d/dist)**2)):''
   halo(edge+circle(o,new T.Vector3(0,1,0),d))
  }else{
   const n=vector(area.aim).sub(o).normalize()
   const cone=area.kind==='cone',radius=cone?d*Math.SQRT1_2:2.5
   halo(circle(o.clone().addScaledVector(n,cone?radius:d),n,radius))
  }
 }
 v.onOverlay(paint)
 return {clear,show(next){
  data=next
  layer.style.display=''
  for(const el of [size,distance,layer])el.classList.toggle('invalid',!!next.reason)
  paint()
 }}
}
