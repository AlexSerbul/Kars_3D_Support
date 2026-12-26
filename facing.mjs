// Persist only the visual angle. Never write native rotation, target IDs,
// movement history or coordinates of another token.
const id='kars-3d-support'
export function savedHeading(doc){
 const m=doc.flags?.[id]?.facing
 return m&&Number.isFinite(m.yaw)&&m.rotation===doc._source.rotation&&m.x===doc._source.x&&m.y===doc._source.y?m:null
}
export function lastLeg(origin,points){
 let yaw=null
 for(const p of points){
  const dx=p.x-origin.x,dy=p.y-origin.y
  if(Number.isFinite(dx)&&Number.isFinite(dy)&&(dx||dy))yaw=Math.atan2(dx,dy)
  origin=p
 }
 return yaw
}
export function installFacing(playing){
 const moves=new WeakMap()
 // Commit the last accepted segment in the same document operation. Pending
 // waypoints, interrupted destinations and interpolation ticks never write.
 Hooks.on('preMoveToken',(doc,move,options)=>{
  if(!playing()||doc.parent!==canvas.scene||!doc.isOwner)return
  if(!moves.has(options))moves.set(options,new Map())
  moves.get(options).set(doc,move)
 })
 Hooks.on('preUpdateToken',(doc,change,options)=>{
  if(!doc.parent||doc.isPrototype||!doc.isOwner)return
  const old=doc.flags?.[id]?.facing
  function set(value){
   change.flags??={}
   change.flags[id]??={}
   change.flags[id].facing=value
  }
  if(change.rotation!==undefined&&change.rotation!==doc._source.rotation){
   if(old)set(null)
   return
  }
  if(!('x' in change||'y' in change))return
  const move=moves.get(options)?.get(doc)
  const {x,y,rotation}=doc._source
  const end={x:change.x??x,y:change.y??y}
  const yaw=game.user.isGM&&Number.isFinite(options.karsPlacementYaw)?options.karsPlacementYaw:
   move?lastLeg(move.origin,[...move.passed.waypoints,end]):null
  if(yaw!==null)set({...end,rotation,yaw,attack:false})
  else if(old&&(x!==end.x||y!==end.y))set(null)
 })
}
export function saveAttack(doc,yaw){
 if(!doc.isOwner||!Number.isFinite(yaw)||!doc.canUserModify(game.user,'update'))return
 const gm=game.users.activeGM
 const writer=gm??game.users.find(u=>u.active&&doc.testUserPermission(u,'OWNER'))
 if(writer!==game.user)return
 const {x,y,rotation}=doc._source
 const old=savedHeading(doc)
 if(old&&Math.abs(old.yaw-yaw)<1e-7)return
 void doc.setFlag(id,'facing',{x,y,rotation,yaw,attack:true}).catch(e=>console.warn('Could not save miniature facing',e))
}
// Wheel events can arrive faster than a document round trip. Keep one write
// in flight per token and accumulate the remaining clicks against its goal.
const turns=new WeakMap()
export async function manualTurn(doc,visibleYaw,direction){
 if(!direction)return
 const pending=turns.get(doc)
 const yaw=Number.isFinite(visibleYaw)?visibleYaw:savedHeading(doc)?.yaw
 const start=pending?.goal??(Number.isFinite(yaw)?-yaw*180/Math.PI:doc.rotation)
 const goal=((Math.round((start+direction*15)*1e6)%360000000+360000000)%360000000)/1e6
 if(pending){pending.goal=goal;return}
 const turn={goal}
 turns.set(doc,turn)
 try{
  const {x,y}=doc._source
  while(true){
   const rotation=turn.goal,change={rotation}
   // The new angle can equal the old native rotation. Clear the movement
   // override even when Foundry strips that unchanged field from the diff.
   if(doc.flags?.[id]?.facing)change.flags={[id]:{facing:null}}
   await doc.update(change,{animate:false})
   if(turn.goal===rotation||doc._source.x!==x||doc._source.y!==y)break
  }
 }finally{turns.delete(doc)}
}
