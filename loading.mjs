// Use the same local notification API as Foundry's texture loader.
// Report completed scene work, never asset names, source URLs or actor counts.
export function sceneProgress(notifications=globalThis.ui?.notifications){
 let bar,last=-1,phase,closed=false,timer
 function show(message,pct){
  if(closed)return
  pct=Math.max(last,Math.round(pct*100)/100)
  if(last===pct&&phase===message)return
  try{
   notifications??=globalThis.ui?.notifications
   if(!bar)bar=notifications?.info?.(message,{progress:true,console:false})
   bar?.update?.({message,pct})
   last=pct;phase=message
  }catch{cancel()}
 }
 function cancel(){
  if(closed)return
  closed=true;clearInterval(timer)
  try{if(bar)notifications?.remove?.(bar)}catch{}
 }
 show('Preparing 3D scene',0)
 return {
  watch(read){
   if(closed||timer!=null)return
   function tick(){
    try{
     const {total,pending}=read()
     if(pending)show('Loading 3D models and textures',.1+.78*(total-pending)/Math.max(1,total))
     else show('Rendering 3D scene',.92)
    }catch{cancel()}
   }
   timer=setInterval(tick,120);tick()
  },
  finish(){
   if(closed)return
   show('3D scene ready',1)
   closed=true;clearInterval(timer)
  },cancel
 }
}
