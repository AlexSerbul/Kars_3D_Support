import {rules} from './rules.mjs'
import {id} from './scene.mjs'
import {center,distance,flankGeometry,reachBoundary} from './spatial.mjs'

export const tolerance=()=>game.settings.get(id,'tolerance')
export const reachOf=t=>rules?.reach(t)??0
// Foundry may return an inactive encounter merely viewed in the sidebar.
export function activeEncounter(){
 const c=game.combat,s=canvas.scene
 if(!canvas.ready||!s||!c?.started||!c.active||c.isActive===false)return null
 const sceneId=c.scene?.id??c._source?.scene
 if(sceneId)return sceneId===s.id?c:null
 return c.turns?.some(t=>(t.sceneId??t.token?.parent?.id)===s.id)?c:null
}
export function melee({body,allowed,clear}){
 const originals=new Map()
 function attach(t){
  if(!rules||originals.has(t)||!rules.creature(t))return
  const cleanup=rules.attach(t,{body,allowed,clear,center,distance,flankGeometry,tolerance,id})
  if(typeof cleanup==='function')originals.set(t,cleanup)
 }
 function update(tokens){
  for(const [t,restore] of originals)if(!tokens.includes(t)){restore();originals.delete(t)}
  for(const t of tokens)attach(t)
 }
 return {update}
}

import {sectors,surfaceZones} from './sectors.mjs'
import {terrainPatch} from './terrain-index.mjs'
import * as T from './three.module.js'
// Test horizontal radius on the rendered surface. A disk stretched over
// a slope must keep the same map footprint as its flat counterpart.
function reachPatch(terrain,a,r,color,planning){
 const mat=new T.ShaderMaterial({
  transparent:true,depthWrite:false,
  uniforms:{tint:{value:new T.Color(color)},radius:{value:r},fillAlpha:{value:planning ? .095 : 0}},
  vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec2 st;
   uniform vec3 tint;
   uniform float radius,fillAlpha;
   void main(){
    float d=(1.-length(2.*st-1.))*radius;
    float w=max(fwidth(d),.0001);
    float outer=clamp(.5+d/w,0.,1.);
    float inner=clamp(.5+(d-.063)/w,0.,1.);
    float alpha=.88*(outer-inner)+fillAlpha*inner;
    if(alpha<=0.)discard;
    gl_FragColor=vec4(tint,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 })
 const m=new T.Mesh(terrainPatch(terrain,a.x,a.z,2*r,2*r),mat)
 m.position.y=.058
 m.userData.disposeZone=()=>mat.dispose()
 return m
}
export function guides({v,body,allowed}){
 const layer=new T.Group()
 v.space.add(layer)
 let key=''
 const paints=new Map()
 function paint(color,opacity){
  const key=color+':'+opacity
  if(!paints.has(key))paints.set(key,new T.MeshBasicMaterial({color,transparent:true,opacity,side:T.DoubleSide,depthWrite:false}))
  return paints.get(key)
 }
 function clear(){
  for(const m of layer.children){m.userData.disposeZone?.();m.geometry.dispose()}
  layer.clear();key=''
 }
 function mark(t,planning,selected,geo,terrain){
  const a=body(t)
  const r=a.radius+Math.max(0,reachBoundary(reachOf(t)+tolerance())-5)
  const draw=(inner,mat)=>{
   const m=new T.Mesh(new T.RingGeometry(inner,r,96).rotateX(-Math.PI/2),mat)
   m.position.set(a.x,a.y+.058,-a.z);layer.add(m)
  }
  const color=t===selected?0xffdf98:rules.enemy(t,selected??t)?0xff8974:0x79ffd5
  if(terrain&&geo.guideOnTerrain(a)){
   layer.add(reachPatch(terrain,a,r,color,planning))
   return
  }
  draw(r-.063,paint(color,.88))
  if(planning)draw(0,paint(color,.095))
 }
 function zones(t,tokens,geo,terrain){
  if(!rules.creature(t))return
  const mover=body(t),reach=reachOf(t)+tolerance()
  const units=tokens.filter(o=>o!==t)
  const others=units.map(body),parts=[]
  for(const foe of units){
   if(!rules.canFlank(t,foe,{reach:Infinity}))continue
   const allies=units.filter(u=>rules.ally(u,t)&&rules.canFlank(u,foe)).map(body)
   if(!allies.length)continue
   const f=body(foe)
   const base=v.miniDiameter({diameter:f.radius*2})/2
   parts.push(...sectors(f,mover,allies,others,reach,base,geo,terrain))
  }
  surfaceZones(parts,layer,terrain)
 }
 return {clear,update(selected,hover,planning,geo){
  const combat=activeEncounter()
  if(!rules||!combat){
   if(key){clear();v.invalidate()}
   return
  }
  // Outside planning only the selected, hovered and targeted rings exist.
  const source=planning?canvas.tokens.placeables:[...new Set([selected,hover,...game.user.targets])].filter(t=>t&&canvas.tokens.get(t.id)===t)
  const tokens=source.filter(t=>allowed(t)&&v.pawns.get(t.id)?.visible&&rules.creature(t))
  const shown=tokens.filter(t=>reachOf(t)>0)
  const next=JSON.stringify([combat.id,planning,selected?.id,planning?null:shown.map(t=>t.id),tolerance(),tokens.map(t=>[t.id,body(t),reachOf(t),rules.canAttack(t),rules.alliance(t)])])
  if(key===next)return
  clear();key=next
  const terrain=v.guideTerrain?.()
  for(const t of shown)mark(t,planning,selected,geo,terrain)
  if(planning&&shown.includes(selected))zones(selected,tokens,geo,terrain)
  v.invalidate()
 }}
}
