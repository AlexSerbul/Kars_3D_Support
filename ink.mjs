// Pixel-width strokes anchored to projected world positions.
export function overlay(root,view){
 const layer=document.createElementNS('http://www.w3.org/2000/svg','svg')
 layer.setAttribute('class','kars-ink')
 layer.setAttribute('aria-hidden','true')
 root.append(layer)
 const path=(cls)=>{
  const el=document.createElementNS(layer.namespaceURI,'path')
  el.setAttribute('class',cls);layer.append(el)
  return el
 }
 const line=(cls,casing=true)=>{
  const shadow=casing?path('under'):null,el=path(cls)
  return d=>{shadow?.setAttribute('d',d);el.setAttribute('d',d)}
 }
 const label=cls=>{
  const el=document.createElement('span')
  el.className='kars-stop '+cls
  el.hidden=true;root.append(el)
  return el
 }
 const pixel=p=>view.project(p.x,p.y,p.z)
 return {layer,path,line,label,pixel}
}
export function hull(points){
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 const half=pts=>{
  const h=[]
  for(const p of pts){
   while(h.length>=2){
    const a=h.at(-2),b=h.at(-1)
    if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break
    h.pop()
   }
   h.push(p)
  }
  h.pop();return h
 }
 return 'M'+half(points).concat(half(points.reverse())).join('L')+'Z'
}
export function badge(el,x,y,used,side=1){
 const w=el.offsetWidth,h=el.offsetHeight
 const right=innerWidth-(innerWidth>=1150?340:12)
 const choices=[]
 for(const dy of [0,1,2,3,4]){
  for(const sign of [side,-side]){
   for(const up of [1,-1]){
    const left=Math.max(6,Math.min(right-w,x+(sign>0?14:-14-w)))
    const top=Math.max(6,Math.min(innerHeight-h-12,y+(up>0?10:-h-10)+up*dy*(h+5)))
    const collision=used.some(r=>left+w+4>r.left&&r.left+r.w+4>left&&top+h+4>r.top&&r.top+r.h+4>top)
    choices.push({left,top,w,h,cost:(collision?10000:0)+Math.hypot(left+w/2-x,top+h/2-y)+(sign===side?0:12)})
   }
  }
 }
 const box=choices.sort((a,b)=>a.cost-b.cost)[0]
 used.push(box)
 el.style.left=box.left+'px';el.style.top=box.top+'px'
 const endX=Math.max(box.left,Math.min(x,box.left+w)),endY=Math.max(box.top,Math.min(y,box.top+h))
 return Math.hypot(endX-x,endY-y)>22?'M'+x+','+y+'L'+endX+','+endY:''
}

export function reserved(root,v){
 const boxes=[]
 for(const p of v.pawns.values()){
  if(!p.visible)continue
  const {x,y,z}=p.position
  const [cx,bottom]=v.project(x,y,-z)
  const [tx,top]=v.project(x,y+p.userData.figureHeight,-z)
  const radius=v.miniDiameter(p.userData)/2
  const r=Math.hypot(v.project(x+radius,y,-z)[0]-cx,v.project(x,y,radius-z)[0]-cx)
  boxes.push({left:Math.min(cx,tx)-r,top:Math.min(top,bottom)-r*.65,w:2*r+Math.abs(tx-cx),h:Math.abs(bottom-top)+1.3*r})
 }
 for(const el of root.querySelectorAll('.pawn-label:not([hidden]) > *, .kars-path:not([hidden]), .reaction-path')){
  const {left,top,width:w,height:h}=el.getBoundingClientRect()
  if(w&&h)boxes.push({left,top,w,h})
 }
 return boxes
}
