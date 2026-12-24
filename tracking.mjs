// Only feed this accumulator coordinates from played movement. A planned
// path, cursor movement or camera change must never generate observations.
const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
export function tracking(p){
 return {last:p,point:p,feet:0,count:5,serial:0,trail:[]}
}
export function advance(state,p,{waypoint=false,end=false}={}){
 const a=state.last,d=length(a,p),start=state.serial
 const emit=(point,count)=>{
  state.point=point;state.count=count;state.serial++
  state.trail.push({point,count})
 }
 for(let step=5-state.feet;step<=d+.00001;step+=5){
  if((waypoint||end)&&Math.abs(step-d)<.00001)continue
  const t=Math.min(1,step/d)
  emit({...p,x:a.x+(p.x-a.x)*t,y:a.y+(p.y-a.y)*t,z:a.z+(p.z-a.z)*t},1)
 }
 state.feet=(state.feet+d)%5
 if(state.feet>4.99999)state.feet=0
 state.last=p
 if((waypoint||end)&&(state.count!==5||length(state.point,p)>.00001||d>0))emit(p,5)
 if(end)state.feet=0
 return state.serial-start
}
export function reached(state,p,finish=false){
 // Passed waypoints come from the native move operation. Wait for the
 // animated center to reach each point before sampling it.
 const path=state.path??[]
 while(path.length){
  const q=path[0],a=state.last
  const dx=q.x-a.x,dy=q.y-a.y,dz=q.z-a.z
  const passed=(p.x-q.x)*dx+(p.y-q.y)*dy+(p.z-q.z)*dz>=0
  if(length(q,p)>.06&&!passed)break
  path.shift();advance(state,q,{waypoint:q.explicit||!path.length})
 }
 advance(state,p,{end:finish})
}

// During another token's update the native document can briefly expose its
// destination. Read the active animation's current values, never its target.
export function playedCenter(t){
 const doc=t.document,name=t.movementAnimationName
 if(name&&t.animationContexts?.has(name)){
  const motion=foundry.canvas.animation.CanvasAnimation.getAnimation(name)
  const pose=motion?.context===t&&motion.attributes.find(a=>['x','y','elevation','rotation'].includes(a.attribute))?.parent
  if(pose&&[pose.x,pose.y,pose.elevation].every(Number.isFinite)){
   const {x,y,elevation}=pose
   return {...doc.getCenterPoint({x,y,elevation,width:doc.width,height:doc.height,shape:doc.shape}),elevation}
  }
 }
 const {x,y}=t.center
 return {x,y,elevation:doc.elevation}
}
