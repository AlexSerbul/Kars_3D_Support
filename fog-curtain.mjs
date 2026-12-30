// Cloud bands are generated once at low resolution. Only transforms
// move while the renderer loads. No WebGL context or artwork download.
let banks
function cloudMaps(){
 if(banks)return banks
 const n=320,canvas=document.createElement('canvas')
 canvas.width=canvas.height=n
 const ctx=canvas.getContext('2d')
 let seed=371
 const grid=Float32Array.from({length:65536},()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296-.5)
 const ease=x=>x*x*(3-2*x)
 function noise(x,y){
  const ix=Math.floor(x),iy=Math.floor(y)
  const u=ease(x-ix),v=ease(y-iy)
  const a=(iy&255)*256,b=((iy+1)&255)*256,l=ix&255,r=(ix+1)&255
  return (grid[a+l]*(1-u)+grid[a+r]*u)*(1-v)+(grid[b+l]*(1-u)+grid[b+r]*u)*v
 }
 const cloud=ctx.createImageData(n,n),cut=ctx.createImageData(n,n)
 for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k+=4){
  const x=(i+.5)/n-.5,y=(j+.5)/n-.5
  const d=Math.sqrt(x*x+y*y)
  const bend=3.6*d+1.27*noise(5*x+35,5*y)
  let a=5.7*(x*Math.cos(bend)+y*Math.sin(bend)),b=7.1*(y*Math.cos(bend)-x*Math.sin(bend))
  a+=1.25*noise(a+12,b);b+=1.35*noise(b+28,a)
  let sum=0,weight=1
  for(let m=0;m<6;m++){
   sum+=noise(a,b)*weight
   const t=1.66*a+1.2*b+13
   b=1.66*b-1.2*a+2;a=t;weight*=.56
  }
  cloud.data[k]=179+sum*62;cloud.data[k+1]=206+sum*47
  cloud.data[k+2]=236+sum*30
  // Feather the rotated sheet itself so no hard corners cross the screen.
  const rim=.5-Math.max(Math.abs(x),Math.abs(y))
  cloud.data[k+3]=Math.min(255,128+sum*238)*ease(Math.min(1,rim*6.25))
  const distance=d*(1+.48*sum+.21*noise(9*x,9*y))
  cut.data[k+3]=255*ease(Math.min(1,Math.max(0,(.47-distance)/.34)))*ease(Math.min(1,Math.max(0,(.5-d)*14)))
 }
 ctx.putImageData(cloud,0,0)
 const texture=canvas.toDataURL()
 ctx.putImageData(cut,0,0)
 banks={texture,hole:canvas.toDataURL()}
 return banks
}

export function fogCurtain(element){
 if(!globalThis.CSS?.supports?.('mask-composite','exclude')||typeof element.animate!=='function')return null
 const {texture,hole}=cloudMaps()
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches
 const parts=[],motion=[]
 // Solid outer element remains fully opaque even if a texture isn't ready.
 for(const [index,period] of [27000,19000,35000].entries()){
  const wrap=document.createElement('div'),cloud=document.createElement('div')
  wrap.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none'
  wrap.setAttribute('aria-hidden','true')
  if(!index)wrap.style.background='radial-gradient(ellipse at 47% 45%,#7391b0,#364d6d 68%,#192a43)'
  cloud.style.cssText='position:absolute;inset:-34%;background-size:100% 100%;background-image:url('+texture+');opacity:'+ [.84,.59,.37][index]
  wrap.append(cloud);element.append(wrap);parts.push(wrap)
  const dir=index===1?-1:1,base=[0,119,226][index]
  const turn=(a,s,x,y)=>'translate('+x+'%,'+y+'%) scale('+s+') rotate('+(base+dir*a)+'deg)'
  cloud.style.transform=turn(0,1,0,0)
  if(!still)motion.push(cloud.animate([{transform:turn(0,1,0,0)},{transform:turn(64,1.19,5,-4)},{transform:turn(130,1.04,-5,2)}],{duration:period,iterations:Infinity,direction:'alternate',easing:'ease-in-out',iterationStart:[.31,.71,.53][index]}))
 }
 return {
  motion,
  disperse(){
   const duration=1750
   const effects=parts.map((wrap,i)=>{
    const layer=wrap.style
    layer.maskImage='linear-gradient(black,black),url('+hole+')'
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
