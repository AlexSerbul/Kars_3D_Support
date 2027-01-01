// Baked from the original seeded 320px clouds. Keep both decoded image
// sources alive across scene changes, without creating a hidden overlay.
let banks
function available(){
 return globalThis.CSS?.supports?.('mask-composite','exclude')&&typeof Image==='function'
}
export function preloadFog(){
 if(!available())return
 if(banks)return banks.ready
 const load=async file=>{
  const response=await fetch(new URL(file,import.meta.url))
  if(!response.ok)throw Error('Fog image unavailable')
  // CSS masks may refetch a decoded URL even on the same page. Keep a
  // local source for both directions, including when HTTP caching is off.
  const blob=await response.blob()
  const image=new Image()
  image.decoding='async'
  image.src=URL.createObjectURL(blob)
  try{await image.decode();return image}
  catch(error){URL.revokeObjectURL(image.src);throw error}
 }
 const pair=banks={}
 pair.ready=Promise.allSettled([load('./fog-texture.png'),load('./fog-hole.png')]).then(results=>{
  if(results.every(r=>r.status==='fulfilled')){
   pair.texture=results[0].value
   pair.hole=results[1].value
   return true
  }
  for(const r of results)if(r.value)URL.revokeObjectURL(r.value.src)
  if(banks===pair)banks=null
  return false
 })
 return pair.ready
}

export function fogCurtain(element){
 if(!available()||typeof element.animate!=='function')return null
 preloadFog()
 const pair=banks
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches
 const parts=[],motion=[]
 // Solid outer element remains fully opaque even if a texture isn't ready.
 for(const [index,period] of [27000,19000,35000].entries()){
  const wrap=document.createElement('div'),cloud=document.createElement('div')
  wrap.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none'
  wrap.setAttribute('aria-hidden','true')
  if(!index)wrap.style.background='radial-gradient(ellipse at 47% 45%,#7391b0,#364d6d 68%,#192a43)'
  cloud.style.cssText='position:absolute;inset:-34%;background-size:100% 100%;opacity:'+ [.84,.59,.37][index]
  const paint=()=>{cloud.style.backgroundImage='url('+pair.texture.src+')'}
  if(pair.texture)paint()
  else pair.ready.then(ok=>{if(ok&&wrap.parentNode)paint()})
  wrap.append(cloud);element.append(wrap);parts.push(wrap)
  const dir=index===1?-1:1,base=[0,119,226][index]
  const turn=(a,s,x,y)=>'translate('+x+'%,'+y+'%) scale('+s+') rotate('+(base+dir*a)+'deg)'
  cloud.style.transform=turn(0,1,0,0)
  if(!still)cloud.style.willChange='transform'
  if(!still)motion.push(cloud.animate([{transform:turn(0,1,0,0)},{transform:turn(64,1.19,5,-4)},{transform:turn(130,1.04,-5,2)}],{duration:period,iterations:Infinity,direction:'alternate',easing:'ease-in-out',iterationStart:[.31,.71,.53][index]}))
 }
 return {
  motion,
  disperse(){
   const duration=1750
   const effects=parts.map((wrap,i)=>{
    const layer=wrap.style
    if(pair.hole)layer.maskImage='linear-gradient(black,black),url('+pair.hole.src+')'
    layer.maskRepeat='no-repeat'
    layer.maskPosition=['50% 50%','44% 56%','56% 47%'][i]
    layer.maskComposite='exclude'
    const size=n=>'100% 100%, '+n+'% '+n+'%'
    return wrap.animate([{maskSize:size(.01),opacity:1},{maskSize:size(106),opacity:.94,offset:.48},{maskSize:size(223),opacity:.5,offset:.78},{maskSize:size(330),opacity:0}],{duration:duration-i*145,delay:i*145,easing:'cubic-bezier(.3,.05,.61,.98)',fill:'both'})
   })
   element.style.background='transparent'
   motion.push(...effects)
   return effects[2]
  },
  dispose(){
   for(const animation of motion)animation.cancel()
   for(const part of parts)part.remove()
  }
 }
}
