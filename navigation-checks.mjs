// node navigation-checks.mjs [local Tavern export]
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {geometry,nearby,contactPath,blocksMovement} from './navigation.mjs'
import {alliedTravel,freeStop,mayRedirect} from './walk.mjs'
import {catalog} from './core-index.mjs'
import {terrainHeight} from './terrain.mjs'
const p=(x,y=0,z=0)=>({x,y,z})
const ground={terrain:{west:-20,south:-10,w:40,h:20},objects:[],doors:[],fixtures:[]}
const body=q=>({...q,radius:1.5,height:5})
const token=(disposition,hasPlayerOwner=true)=>({document:{disposition},actor:{hasPlayerOwner}})
assert.ok(alliedTravel(token(1),token(1),null))
assert.ok(alliedTravel(token(0),token(0),null))
assert.ok(!alliedTravel(token(1),token(-1),null))
assert.ok(alliedTravel(token(1),token(1),{}))
assert.ok(alliedTravel(token(-1,false),token(-1,false)))
assert.ok(!alliedTravel(token(0,false),token(0,false)))
const mover={controlled:true,isOwner:true}
assert.ok(mayRedirect(mover,mover))
assert.ok(!mayRedirect(mover,{...mover})&&!mayRedirect(mover,null))
mover.controlled=false
assert.ok(!mayRedirect(mover,mover))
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
const fixture=(asset,x=0)=>({asset,mount:{center:p(x),scale:1,heading:.57}})
const trapped={...corridor,fixtures:[fixture('Table')]}
const table=geometry(trapped)
for(const mode of ['walk','fly']){
 const route=[body(p(0)),end,1.5,5,[foe],mode,[]]
 assert.deepEqual(table.plan(...route),[route[0],end])
 assert.ok(hall.plan(body(p(-1)),end,1.5,5,[foe],mode))
 assert.equal(table.plan(p(0),p(.5),1.5,5,[],mode),null)
 assert.equal(hall.plan(p(0),p(1),1.5,5,[foe],mode),null)
 self.onmessage({data:{map:structuredClone(trapped)}})
 self.onmessage({data:{seq:2,input:{route:structuredClone(route)}}})
 assert.deepEqual(result.path,table.plan(...route))
}
assert.equal(table.plan(start,end,1.5,5),null)
assert.equal(table.plan(end,p(0),1.5,5),null)
assert.equal(table.plan(p(0),p(9),1.5,5,[body(p(5))]),null)
assert.equal(geometry({...trapped,fixtures:[fixture('Table'),fixture('Table',6)]}).plan(p(0),p(9.9),1.5,5),null)
assert.equal(hall.plan(p(-3),end,1.5,5,[foe]),null)
const wall={kind:'Wall',rise:10,y:0,points:[{x:0,y:-4},{x:0,y:4}],openings:[]}
const walled=geometry({...corridor,objects:[wall]})
assert.ok(walled.plan(p(0),end,1.5,5))
assert.equal(walled.plan(start,end,1.5,5),null)
assert.equal(walled.plan(p(-1),end,1.5,5),null)
const door={hinge:p(4,0,-4),closed:p(4,0,4),height:10}
assert.equal(geometry({...trapped,doors:[door]}).plan(p(0),end,1.5,5),null)
assert.deepEqual(contactPath(body(p(0)),[end],[foe]),[end])
assert.ok(contactPath(body(p(0)),[end],[foe,body(p(5))]).at(-1).x<2)
for(const tag of ['bush','thicket','undergrowth','bedroll']){
 const id='kars-strahd-environments:object-test'
 const props=[{id,mount:'ground',tags:[tag],physicalSizeFeetXYZ:[4,3,4]}]
 self.onmessage({data:{map:{...corridor,fixtures:[fixture(id)]},props}})
 self.onmessage({data:{seq:3,input:{route:[start,end,1.5,5,[],'walk',[]]}}})
 assert.deepEqual(result.path,[start,end])
}
// A placement override must not change the asset default or the sight mesh.
const {propGeometry,workerProps}=await import('./environment.mjs')
const {validate,landing}=await import('./scene.mjs')
const deco='kars-strahd-environments:object-decor'
workerProps([{id:deco,mount:'ground',collision:'none',tags:[],physicalSizeFeetXYZ:[4,2,4]}])
for(const [asset,defaultBlock] of [['Table',true],['Chair',false],['Hazel bush',false],['Open bedroll',false],['Hearth rug',false],[deco,false]]){
 const f=fixture(asset),a=p(-8,.02),b=p(8,.02)
 const map={...corridor,fixtures:[f]},before=geometry(map)
 assert.equal(blocksMovement(f),defaultBlock,asset)
 for(const block of [true,false]){
  f.blocksMovement=block
  const g=geometry(map),route=[start,end,1.5,5,[],'walk',[]]
  assert.equal(blocksMovement(f),block,asset)
  assert.equal(Boolean(g.plan(...route)),!block,asset)
  assert.equal(g.flight().free(start,end,1.5,5,[]),!block,asset)
  for(const sight of [true,false]){
   assert.equal(g.clear(a,b,sight),before.clear(a,b,sight),asset)
   assert.equal(g.clear.bundle(body(a),body(b))(a,b,sight),before.clear(a,b,sight),asset)
  }
  if(asset===deco){
   const props=propGeometry(map)
   self.onmessage({data:{map:structuredClone(map),props}})
   self.onmessage({data:{seq:4,input:{route:structuredClone(route)}}})
   assert.deepEqual(result.path,g.plan(...route))
  }
 }
 assert.equal(blocksMovement(fixture('Table')),true)
}
workerProps([])
const deck={id:'deck',kind:'Floor',y:0,closed:true,points:[{x:0,y:-5},{x:0,y:5},{x:9,y:5},{x:9,y:-5}]}
const rail={host:'deck',asset:'Railing',scale:1,rail:{side:1,gaps:[],nodes:[0,10]}}
const railing=()=>geometry({...ground,objects:[deck],fixtures:[rail]})
assert.equal(railing().walk(start,end,1.5,5),false)
rail.blocksMovement=false
assert.ok(railing().walk(start,end,1.5,5))
assert.equal(blocksMovement(fixture('Light')),null)
const invalid=landing()
invalid.fixtures.push({...fixture('Table'),blocksMovement:'false'})
assert.ok(validate(invalid).includes('Invalid fixtures'))
console.log('PASS per-placement movement overrides, railings, unchanged sight, environment worker and validation')
delete globalThis.self
console.log('PASS escape initial overlaps, distinct obstacles, occupied stops, flight and worker parity')
assert.ok(!freeStop(p(0),start,[ally])&&freeStop(p(3),start,[ally]))
assert.ok(hall.plan(start,end,1.5,5,[ally],'fly'))
assert.equal(hall.plan(start,p(0),1.5,5,[ally],'fly'),null)
console.log('PASS teammate transit, occupied stops, opponents, redirect selection and worker parity')

let total=0
for(const [asset,spec] of catalog){
 if(spec.mount!=='ground')continue
 const pass=['Open bedroll','Hazel bush','Low juniper','Wild rose bush','Amber sumac','Boxwood hedge','Berry thicket','Scattered bones','Scree fan','Scarlet caps','Mooncap colony','Shelf fungus','Autumn litter','Stacked leather hides','Hemp coil'].includes(asset)||spec.tags.some(t=>['seat','bench','floor','floor-decor','grass','foliage'].includes(t))
 const f={asset,mount:{center:p(1),scale:1.3,heading:Math.PI*.37}}
 const g=geometry({...ground,fixtures:[f]})
 assert.equal(g.walk(p(1),p(1),1.5,5),pass,asset)
 assert.equal(g.walk(p(-12),p(12),1.5,5),pass,asset)
 if(pass){
  assert.ok(g.plan(p(-12),p(1),1.5,5),asset)
  assert.ok(g.flight().free(p(-12),p(12),1.5,5,[]),asset)
 }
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
 for(const [a,b] of [[ezren,grade],[ezren,upper],[valeros,grade],[valeros,upper]]){
  for(const [u,v] of [[a,b],[b,a]]){
   const route=g.plan(u,v,1.5,5,units.filter(t=>t!==a))
   assert.ok(route)
   assert.equal(route.at(-1),v)
   if(a===valeros&&b===upper)for(const f of flights)assert.ok(route.includes(f.stairs.stops[3]))
  }
 }
 const entry=flights.find(o=>o.entry),steps=entry.stairs.stops
 const [foot,head]=g.landings(steps,1.5)
 for(const t of steps){
  const left={...t,x:t.x-3.5},right={...t,x:t.x+3.5}
  for(const side of [left,right]){
   for(const landing of [foot,head]){
    assert.equal(g.plan(landing,side,1.5,5)?.at(-1),side)
    assert.equal(g.plan(side,landing,1.5,5)?.at(-1),landing)
   }
  }
  assert.deepEqual(g.plan(left,right,1.5,5),[left,right])
  const edge={...t,x:t.x-4.5}
  const alt=nearby(g,{...foot,radius:1.5,height:5},edge,[],[],()=>true,()=>0)?.at(-1)
  assert.ok(alt&&alt.x<t.x&&alt.z===t.z&&alt.y===t.y)
 }
 const wide={...steps[4],x:steps[4].x+4.5}
 assert.equal(g.plan(foot,wide,1.5,5)?.at(-1),wide)
 assert.equal(g.plan(foot,{...wide,x:wide.x+.12},1.5,5),null)
 assert.equal(g.plan(foot,wide,1.5,5,[{...wide,radius:1.5,height:5,passThrough:true}]),null)
 const outer=steps.map(t=>({...t,x:t.x+3.5}))
 assert.ok(g.plan(outer[1],outer[6],1.5,5).every(p=>p.x===outer[1].x))
 console.log('PASS full entry width, side stops, lateral travel, edge bounds and occupied stops')
 const {openSky}=await import('./rooms.mjs')
 assert.ok(openSky(scene,p(-43,22,-12),15))
 assert.ok(!openSky(scene,p(4,16,12),15))
 assert.ok(g.clear(p(-43,6,-12),p(-43,22,-12),true))
 assert.ok(!g.clear(p(4,9,12),p(4,17,12),true))
 const corner=p(19,3.3,43),inside=p(-20,5,-3)
 for(const [a,b] of [[corner,inside],[inside,corner]]){
  const route=g.plan(a,b,1.5,5,units)
  assert.ok(route?.includes(flights.find(f=>f.y===0).stairs.stops[2]))
 }
 console.log('PASS Tavern actors, furniture squeeze, slope and linked flights in both directions')
}
