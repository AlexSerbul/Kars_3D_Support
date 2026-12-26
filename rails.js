// Workshop Fixture.Guide and ObjectMesh.Rail. Distances follow the original guide,
// while the rendered edge is inset toward the supported side of each corner.
const length=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
function shift(a,b,t){return {x:a.x+t*b.x,z:a.z+t*b.z,y:a.y}}
function unit(a,b){const n=length(a,b)||1;return {x:(b.x-a.x)/n,z:(b.z-a.z)/n}}
function corner(points,i,offset,loop){
 const p=points[i],n=points.length
 const a=unit(points[(i+n-1)%n],p),b=unit(p,points[(i+1)%n])
 const u=!loop&&!i?b:a,v=!loop&&i===n-1?a:b
 return shift(p,{x:-u.z-v.z,z:u.x+v.x},offset/Math.max(.5,1+u.x*v.x+u.z*v.z))
}
function mix(a,b,t){return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,y:a.y+(b.y-a.y)*t}}
function stairEdge(stair,offset,start=0){
 const points=stair.stairs.path
 const edge=points.map((_,i)=>corner(points,i,offset,false))
 let d=0
 for(let i=1;i<points.length;i++){
   const span=length(points[i-1],points[i])
   if(d+span>start)return [mix(edge[i-1],edge[i],(start-d)/span),...edge.slice(i)]
   d+=span
 }
 return []
}
export function opening(stair,y){
 const path=stair.stairs.path
 const total=path.slice(1).reduce((sum,p,i)=>sum+length(path[i],p),0)
 let start=Math.max(0,total-stair.stairs.headRun)
 if(!stair.stairs.headRun){
   start=0
   for(let i=1;i<path.length;i++){
     const a=path[i-1],b=path[i]
     if(a.y>=y-6.5)break
     start+=length(a,b)*(b.y>y-6.5?(y-6.5-a.y)/(b.y-a.y):1)
   }
 }
 // Links.Opening preserves both half-foot samples and tread ends. They set
 // the spacing of the rim posts even where the edge itself stays straight.
 const stations=new Set([start,total])
 const samples=Math.max(2,Math.ceil((total-start)*2))
 for(let j=1;j<samples;j++)stations.add(start+(total-start)*j/samples)
 let at=0
 for(let i=1;i<path.length;i++){
   const d=length(path[i-1],path[i])
   const n=Math.max(1,Math.ceil(Math.max(d,1.5*(path[i].y-path[i-1].y))))
   if(path[i].y>path[i-1].y)for(let j=1;j<n;j++)if(at+d*j/n>start)stations.add(at+d*j/n)
   at+=d
   if(at>start)stations.add(at)
 }
 const sample=offset=>{
   const edge=stairEdge(stair,offset)
   return [...stations].sort((a,b)=>a-b).map(s=>{
     for(let i=1;i<path.length;i++){
       const d=length(path[i-1],path[i])
       if(s<=d)return mix(edge[i-1],edge[i],s/d)
       s-=d
     }
     return edge.at(-1)
   })
 }
 const rim=[...sample(-stair.width/2).reverse(),...sample(stair.width/2)]
 return rim.filter((p,i)=>!i||length(p,rim[i-1])>.001).map(p=>({...p,y}))
}
// Join the landing rail to a matching stair rail only if both runs reach
// their shared end. Follow the original eight-segment return around the rim.
function* join(objects,fixtures,f,p,side,base){
 const guide=f.rail.guide
 for(const rail of fixtures){
   if(!rail.rail||rail.rail.nodes.length<2||guide&&(rail.host!==guide||rail.rail.side!==side))continue
   const stair=objects.find(o=>o.id===rail.host&&o.stairs)
   if(!stair)continue
   const path=stair.stairs.path
   const total=path.slice(1).reduce((s,q,i)=>s+length(q,path[i]),0)
   const edge=stairEdge(stair,rail.rail.side*(stair.width/2-Math.min(.25,stair.width*.1)))
   const {nodes,gaps}=rail.rail
   for(const top of guide?[true]:[false,true]){
     if(Math.abs((top?nodes.at(-1)-total:nodes[0]))>.01||gaps.includes(top?nodes.length-2:0))continue
     const tip=top?edge.at(-1):edge[0],gap=length(tip,p)
     if(guide?gap>.65||Math.abs(tip.y-p.y)>.55:Math.hypot(gap,tip.y-p.y)>.65||Math.hypot(gap,tip.y-p.y)<.01)continue
     const axis=unit(tip,p)
     for(const lift of [3,1.26]){
       const start={...tip,y:tip.y+rail.scale*lift},end={...p,y:p.y+f.scale*lift}
       if(!guide){yield {p:start,q:end,base};continue}
       let prev=start
       for(let i=1;i<=8;i++){
         const angle=i*Math.PI/8
         const next=shift(mix(start,end,(1-Math.cos(angle))*.5),{x:-axis.z,z:axis.x},-side*.25*Math.sin(angle))
         yield {p:prev,q:next,base}
         prev=next
       }
     }
     if(guide)return
   }
 }
}
// Work in the terminal flight's frame. A rim may be inset from the
// actual landing, or cross a stair whose endpoint is inside the deck.
// Keep parallel guards and rails on other floors intact.
function passages(objects,base){
 const result=[]
 for(const stair of objects){
  const path=stair.stairs?.path
  if(!path?.length||!(stair.width>0))continue
  for(const [tip,prev] of [[path[0],path[1]],[path.at(-1),path.at(-2)]]){
   if(!prev||Math.abs(tip.y-base)>.01)continue
   const axis=unit(prev,tip)
   result.push({tip,axis,width:stair.width/2+.16,depth:Math.min(length(prev,tip),5)})
  }
 }
 return result
}
function spans(p,q,doors){
 let runs=[[0,1]]
 for(const {tip,axis,width,depth} of doors){
  const lateral=a=>(a.x-tip.x)*axis.z-(a.z-tip.z)*axis.x
  const start=lateral(p),delta=lateral(q)-start
  if(Math.abs(delta)<.001||Math.abs(delta)<length(p,q)*.25)continue
  const center=-start/delta,half=width/Math.abs(delta)
  const lo=Math.max(0,center-half),hi=Math.min(1,center+half)
  if(hi<=lo)continue
  const hit=mix(p,q,Math.max(lo,Math.min(hi,center)))
  const along=(hit.x-tip.x)*axis.x+(hit.z-tip.z)*axis.z
  if(along< -depth-.05||along>1.25)continue
  runs=runs.flatMap(([a,b])=>hi<=a||lo>=b?[[a,b]]:
   [[a,lo],[hi,b]].filter(([u,v])=>(v-u)*length(p,q)>.12))
 }
 return runs
}
export function* railRuns(objects,f,fixtures=[]){
 const host=objects.find(o=>o.id===f.host)
 if(!host)return
 const {nodes,gaps,side,guide}=f.rail
 const base=host.y,h=3*f.scale
 const cut=guide&&objects.find(o=>o.id===guide&&o.kind==='FloorCut'&&o.floorOwner===host.id)
 const loop=!guide||!!cut
 let source,path
 if(host.stairs){
   source=host.stairs.path
   path=stairEdge(host,side*(host.width/2-Math.min(.25,host.width*.1)))
 }else{
   const stair=guide&&objects.find(o=>o.id===guide&&o.stairs?.slab===host.id)
   if(guide&&!stair&&!cut)return
   source=stair?opening(stair,base):(cut||host).points.map(p=>({x:p.x,z:p.y,y:base}))
   const area=source.reduce((s,p,i)=>{const q=source[(i+1)%source.length];return s+p.x*q.z-p.z*q.x},0)
   path=source.map((p,i)=>corner(source,i,.25*Math.sign(area)*(guide?-1:1),loop))
   if(loop){source.push(source[0]);path.push(path[0])}
 }
 const doors=host.stairs||!loop?[]:passages(objects,base)
 const up=(p,n)=>({...p,y:p.y+n})
 for(let i=1;i<nodes.length;i++){
   if(gaps.includes(i-1))continue
   let at=0,since=0
   for(let pass=0;pass<(host.closed&&loop?2:1);pass++)for(let j=1;j<source.length;j++){
     const d=length(source[j-1],source[j]),a=Math.max(0,nodes[i-1]-at),b=Math.min(d,nodes[i]-at)
     at+=d
     if(b<=a)continue
     const start=mix(path[j-1],path[j],a/d),end=mix(path[j-1],path[j],b/d)
     for(const [lo,hi] of spans(start,end,doors)){
       const p=mix(start,end,lo),q=mix(start,end,hi)
       if(lo>0)since=0
       // Posts follow distance along the authored path, including through a turn.
       const count=Math.ceil((b-a)*(hi-lo)*2)
       for(let k=0;k<count;k++){
         const foot=mix(p,q,k/count)
         if(since++%7===0)yield {p:foot,q:up(foot,h),base,post:true}
       }
       if(hi<1||Math.abs(at-d+b-nodes[i])<.001||guide&&j===(loop?source.length-2:source.length-1)&&b===d)
         yield {p:q,q:up(q,h),base,post:true}
       if(!host.stairs&&!cut){
         if(!guide||j===1&&a===0)yield* join(objects,fixtures,f,p,-1,base)
         if(!guide||j===source.length-1&&b===d)yield* join(objects,fixtures,f,q,1,base)
       }
       for(const lift of [h,h*.42])yield {p:up(p,lift),q:up(q,lift),base}
     }
   }
 }
}
