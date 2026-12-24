import {length,mix} from './navigation.mjs'

// A presentation clock for native waypoint commits. Foundry can discard
// the old Token or finish a segment instantly on an unviewed level.
// Queue only the segments that actually passed, never a proposed path.
export function transit(start,speed){
 const queue=[]
 let last=start,at=0
 return {
  append(points,now){
   for(const point of points){
    const distance=length(last,point)
    if(distance<.0005)continue
    const begin=Math.max(at,now)
    at=begin+1000*distance/speed
    queue.push({begin,end:at,a:last,b:point})
    last=point
   }
  },
  sample(now){
   while(queue.length&&now>=queue[0].end)queue.shift()
   const s=queue[0]
   return s?mix(s.a,s.b,Math.max(0,(now-s.begin)/(s.end-s.begin))):last
  },
  done(now){return now>=at}
 }
}