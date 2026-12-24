// A native level change can replace the Token placeable while TokenDocument
// survives. Never resubmit a move or infer completion from a partial animation.
export async function settleLanding(read,{now=()=>performance.now(),sleep=()=>new Promise(r=>setTimeout(r,30)),timeout=15000}={}){
 const deadline=now()+timeout
 let previous
 for(;;){
  const state=read()
  if(state.abort)return {reason:state.abort}
  if(state.ready&&state.token){
   if(previous===state.token)return {token:previous}
   previous=state.token
  }else previous=null
  if(now()>=deadline)return {reason:state.wait??'level did not settle'}
  await sleep()
 }
}

export function matchesWaypoint(saved,p){
 return saved.x===p.x&&saved.y===p.y&&Math.abs(saved.elevation-p.elevation)<.001&&saved.level===p.level
}