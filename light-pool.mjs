// Stable GPU slots. A hidden source is cut immediately. A visible source
// yielding its place to a closer one dims before that slot is reassigned.
export const lampCapacity=18
export function pool(sources,capacity=lampCapacity){
 const slots=Array.from({length:Math.min(capacity,sources.length)},()=>({source:null,gain:0}))
 let last
 function tick(now,focus,eligible){
  const first=last==null
  const step=first?1:Math.min(50,Math.max(0,now-last))/180
  last=now
  const active=new Set()
  for(const slot of slots){
   if(!slot.source)continue
   if(!eligible(slot.source)){slot.source=null;slot.gain=0}
   else active.add(slot.source)
  }
  // Keep incumbents within two feet of the cutoff. Three's light count
  // and the slot ordering stay fixed through tiny camera movements.
  const rank=sources.filter(eligible).map(source=>({source,
   score:source.position.distanceTo(focus)-(active.has(source)?2:0)}))
  const next=new Set(rank.sort((a,b)=>a.score-b.score).slice(0,slots.length).map(r=>r.source))
  for(const slot of slots){
   if(!slot.source)continue
   if(next.delete(slot.source))slot.gain=Math.min(1,slot.gain+step)
   else{
    slot.gain=Math.max(0,slot.gain-step)
    if(!slot.gain)slot.source=null
   }
  }
  const queue=next.values()
  for(const slot of slots)if(!slot.source){
   slot.source=queue.next().value??null
   if(slot.source){slot.gain=first?1:0;next.delete(slot.source)}
  }
  return slots.some(s=>s.source&&s.gain<1)||next.size>0
 }
 return {slots,tick}
}
// Build holds a stable set of lights, including two dedicated shadow
// slots. Match Play's first two blazes only while all sources fit.
export function draftCasters(sources,casters){
 let count=0,refresh=false
 for(const source of sources){
  const fixed=sources.length<=lampCapacity&&source.blaze&&count<casters.length
  source.fixedLamp=fixed?casters[count++]:null
  if(fixed&&source.fixedLamp.userData.idle)refresh=true
 }
 for(const [i,lamp] of casters.entries()){
  lamp.userData.idle=i>=count
  if(lamp.userData.idle)lamp.shadow.needsUpdate=false
 }
 return refresh
}
