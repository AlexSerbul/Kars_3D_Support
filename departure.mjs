import {fogCurtain} from './fog-curtain.mjs'

// Foundry 14 serializes Canvas.draw. Its teardown hook is synchronous
// and fires after the old board is hidden. Delay entry into draw instead,
// with a single barrier for rapid requests and no extra native scene calls.
const wrapped=new WeakSet()
function shield(){
 const element=document.createElement('div')
 element.id='kars-closing'
 element.setAttribute('aria-hidden','true')
 element.style.cssText='position:fixed;inset:0;z-index:calc(var(--z-index-canvas, 0) + 3);overflow:hidden;pointer-events:auto'
 const events=new AbortController()
 for(const type of ['pointerdown','pointerup','click','dblclick','wheel','contextmenu','dragover','drop']){
  element.addEventListener(type,e=>{e.stopPropagation();e.preventDefault()},{passive:false,signal:events.signal})
 }
 document.body.append(element)
 let fog,timer,disposed=false,sealed=false
 const dispose=()=>{
  if(disposed)return
  disposed=true
  clearTimeout(timer)
  fog?.dispose()
  element.remove()
 }
 async function gather(){
  try{
   fog=fogCurtain(element)
   if(!fog)return
   const start=fog.motion.length
   fog.disperse()
   const banks=fog.motion.slice(start)
   for(const [i,bank] of banks.entries()){
    bank.effect.updateTiming({direction:'reverse',duration:960-85*i,delay:0})
    bank.currentTime=0
   }
   // Some background windows suspend the document animation timeline.
   await Promise.race([Promise.all(banks.map(a=>a.finished)),new Promise(resolve=>{timer=setTimeout(resolve,1400)})])
   clearTimeout(timer)
   // At full coverage remove the masks, including the subpixel center.
   element.style.background='black'
   for(const bank of banks){
    bank.effect.target.style.maskImage='none'
    bank.cancel()
   }
   sealed=true
  }catch{dispose()}
 }
 // A protected 3D destination can adopt the same moving banks. The
 // loading ticket now owns their disposal and all subsequent reveal gates.
 function take(){
  if(disposed||!sealed)return
  disposed=true
  events.abort()
  element.removeAttribute('aria-hidden')
  return {element,fog}
 }
 return {dispose,ready:gather(),take}
}
export function installDeparture(board,shouldClose,onIdle){
 if(typeof board?.draw!=='function'||wrapped.has(board))return
 const draw=board.draw
 let closing,latest=0
 board.draw=function(...args){
  if(!closing){
   try{
    const next=args[0]===undefined?game.scenes.current:args[0]
    if(shouldClose()&&next?.id!==board.scene?.id&&!document.hidden&&
       !matchMedia('(prefers-reduced-motion: reduce)').matches)closing=shield()
   }catch{/* Native navigation must always remain available. */}
  }
  const ticket=closing,serial=++latest
  const result=ticket?ticket.ready.then(()=>draw.apply(this,args)).finally(()=>{
   if(closing===ticket)closing=null
   ticket.dispose()
  }):draw.apply(this,args)
  // A blank draw and some failed draws have no canvasReady. Only the last
  // request may settle the shield. Preserve native promises and rejections.
  if(onIdle){
   const done=()=>{
    if(serial!==latest)return
    try{onIdle(board)}catch(e){console.warn('KARS scene recovery',e)}
   }
   Promise.resolve(result).then(done,done)
  }
  return result
 }
 wrapped.add(board)
 return ()=>closing?.take()
}
