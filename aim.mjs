import {clipArea} from './area-light.mjs'
import * as T from './three.module.js'
import {stroke,strokeMaterial} from './stroke.mjs'
import {reserved,overlay,badge} from './ink.mjs'

const vector=p=>new T.Vector3(p.x,p.y,-p.z)
export function aiming(root,v,slot){
 const {layer,line,label,pixel}=overlay(root,v)
 const leader=line('leader',false)
 const rayMat=strokeMaterial(),rimMat=strokeMaterial(1.8,false)
 clipArea(rimMat,slot,true)
 const circle=Array.from({length:97},(_,i)=>new T.Vector3(Math.cos(i*Math.PI/48),0,Math.sin(i*Math.PI/48)))
 const rim=stroke(circle,rimMat),horizon=stroke(circle,rimMat)
 const up=new T.Vector3(0,1,0)
 const dot=new T.Mesh(new T.SphereGeometry(.16,16,8),new T.MeshBasicMaterial({depthWrite:false,transparent:true}))
 const guides=new T.Group()
 guides.add(rim,horizon,dot);v.space.add(guides)
 let ray
 function draw({start,end,area,reason}){
  const color=reason?0xff5249:0xffffff
  for(const m of [rayMat,rimMat])m.uniforms.tint.value.setHex(color)
  dot.material.color.setHex(color);dot.position.copy(vector(end))
  ray=stroke([vector(start),vector(end)],rayMat)
  guides.add(ray);guides.visible=true
  const center=vector(area.origin),radius=area.length
  rim.position.copy(center);rim.quaternion.identity()
  rim.visible=['burst','emanation','line','cone'].includes(area.kind)
  horizon.visible=['burst','emanation'].includes(area.kind)
  if(horizon.visible){
   rim.scale.setScalar(radius)
   // The outer ring is tangent to the sphere from the current camera.
   horizon.onBeforeRender=()=>{
    rimMat.uniforms.viewport.value.set(innerWidth,innerHeight)
    const n=v.camera.position.clone().sub(center),dist=n.length()
    n.normalize()
    horizon.position.copy(center).addScaledVector(n,radius*radius/Math.max(dist,radius))
    horizon.quaternion.setFromUnitVectors(up,n)
    horizon.scale.setScalar(dist>radius?radius*Math.sqrt(1-(radius/dist)**2):0)
    horizon.updateMatrixWorld()
   }
  }else if(rim.visible){
   const n=vector(area.aim).sub(center).normalize(),cone=area.kind==='cone'
   const r=cone?radius*Math.SQRT1_2:(area.width??5)/2
   rim.position.addScaledVector(n,cone?r:radius)
   rim.quaternion.setFromUnitVectors(up,n);rim.scale.setScalar(r)
  }
 }
 const size=label('measure size'),distance=label('measure distance')
 let data
 function clear(){
  if(ray){ray.removeFromParent();ray.geometry.dispose();ray=null}
  guides.visible=false
  data=null
  layer.style.display='none'
  size.hidden=distance.hidden=true
 }
 clear()
 function paint(){
  if(!data)return
  const {start,end,reason,measurement,caption}=data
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
 }
 v.onOverlay(paint)
 return {clear,show(next){
  data=next;draw(next)
  layer.style.display=''
  for(const el of [size,distance,layer])el.classList.toggle('invalid',!!next.reason)
  paint()
 }}
}
