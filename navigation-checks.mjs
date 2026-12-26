// node navigation-checks.mjs [local Tavern export]
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {geometry,nearby} from './navigation.mjs'
import {alliedTravel} from './walk.mjs'
import {catalog} from './core-index.mjs'
import {terrainHeight} from './terrain.mjs'
const p=(x,y=0,z=0)=>({x,y,z})
const ground={terrain:{west:-20,south:-10,w:40,h:20},objects:[],doors:[],fixtures:[]}
const body=q=>({...q,radius:1.5,height:5})
const token=(disposition,hasPlayerOwner=true)=>({document:{disposition},actor:{hasPlayerOwner}})
assert.ok(alliedTravel(token(1),token(1),null))
assert.ok(alliedTravel(token(0),token(0),null))
assert.ok(!alliedTravel(token(1),token(-1),null))
assert.ok(!alliedTravel(token(1),token(1),{}))
const corridor={...ground,terrain:{west:-10,south:-1,w:20,h:2}}
const ally={...body(p(0)),passThrough:true},foe={...ally,passThrough:false}
const hall=geometry(corridor),start=body(p(-6)),end=p(6)
assert.ok(hall.plan(start,end,1.5,5,[ally]))
assert.ok(hall.plan(body(p(-1)),end,1.5,5,[ally]))
assert.equal(hall.plan(start,end,1.5,5,[foe]),null)
assert.equal(hall.plan(start,p(0),1.5,5,[ally]),null)
assert.equal(nearby(hall,start,p(0),[ally],[],()=>true,()=>0).at(-1).x,-3)
let result
globalThis.self={postMessage:reply=>{result=reply.result}}
await import('./spatial-worker.mjs')
self.onmessage({data:{map:structuredClone(corridor)}})
for(const other of [ally,foe]){
 const route=[start,end,1.5,5,[other],'walk',[]]
 self.onmessage({data:{seq:1,input:{route:structuredClone(route)}}})
 assert.deepEqual(result.path,hall.plan(...route))
}
delete globalThis.self
console.log('PASS teammates in exploration, occupied destination, hostile and encounter blocks, worker parity')

let total=0
for(const [asset,spec] of catalog){
 if(spec.mount!=='ground')continue
 const pass=spec.tags.some(t=>['seat','bench','floor','floor-decor','grass','foliage'].includes(t))
 const f={asset,mount:{center:p(1),scale:1.3,heading:Math.PI*.37}}
 const g=geometry({...ground,fixtures:[f]})
 assert.equal(g.walk(p(1),p(1),1.5,5),pass,asset)
 assert.equal(g.walk(p(-12),p(12),1.5,5),pass,asset)
 total++
}
console.log('PASS',total,'ground props, rotated and scaled')

const t={...ground.terrain,samples:Array.from({length:41*21},(_,i)=>Math.max(0,10-Math.abs(i%41-20))*1.2)}
const hill=geometry({...ground,terrain:t})
for(const [a,b] of [[p(-13),p(13)],[p(-4,7.19),p(4,7.21)],[p(6,4.79),p(0,12)],[p(0,12),p(11)]]){
 const path=hill.plan(a,b,1.5,5)
 assert.ok(path?.some(q=>q.y>11.8))
 for(const q of path)assert.ok(Math.abs(q.y-terrainHeight(t,q))<.02)
}
assert.equal(geometry({...ground,terrain:{...t,walkLimit:35}}).plan(p(-13),p(13),1.5,5),null)
const cliffs={...t,faces:Array.from({length:20},(_,i)=>({cell:'20,'+i,mode:'Cliff'}))}
assert.equal(geometry({...ground,terrain:cliffs}).plan(p(-13),p(13),1.5,5),null)
console.log('PASS rounded starts, ridge crossing, uphill, downhill, steep and cliff refusals')

if(process.argv[2]){
 const input=JSON.parse(readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''))
 const scene=input.flags['kars-3d-support'].scene,g=geometry(scene)
 const units=input.tokens.map(t=>({
  ...body(p((t.x+t.width*50-3000)/20,t.elevation,(2600-t.y-t.height*50)/20)),
  radius:t.name==='Goblin Commando'?1:1.5,passThrough:t.disposition===1
 }))
 for(const u of units)assert.ok(g.walk(u,u,u.radius,u.height,units.filter(t=>t!==u)))
 const [ezren,,,valeros]=units,upper=p(-2.5,15,15),grade=p(-41,1.3,-8)
 const flights=scene.objects.filter(o=>o.stairs)
 for(const f of flights){
  const stops=f.stairs.stops,[a,b]=g.landings(stops,1.5)
  assert.ok(!g.walk({...stops[1],x:stops[1].x-8,y:f.y},{...stops[1],x:stops[1].x+8,y:f.y},1.5,5))
  for(const [u,v] of [[a,b],[b,a]])assert.ok(g.plan(u,v,1.5,5)?.length>=stops.length)
 }
 for(const [a,b] of [[ezren,upper],[valeros,grade],[valeros,upper]]){
  for(const [u,v] of [[a,b],[b,a]]){
   const route=g.plan(u,v,1.5,5,units.filter(t=>t!==a))
   assert.ok(route)
   assert.equal(route.at(-1),v)
   if(a===valeros&&b===upper)for(const f of flights)assert.ok(route.includes(f.stairs.stops[3]))
  }
 }
 console.log('PASS Tavern actors, furniture squeeze, slope and linked flights in both directions')
}
