import assert from 'node:assert/strict'
import * as math from './spatial.mjs'
import {coordinates,validate,landing} from './scene.mjs'
const p=(x=0,y=0,z=0)=>({x,y,z})
const cylinder=(x,y,z,size=5)=>({...p(x,y,z),radius:size/2,height:size})
const a=cylinder(0)
assert.equal(math.distance(a,cylinder(8,9)),10)
assert.equal(math.distance(a,cylinder(7.5,0,0,10)),5)
for(const [x,feet] of [[13.2,13],[13.5,14],[13.7,14],[5.499,5],[5.5,6]]){
 assert.equal(math.distance(a,cylinder(x)),feet)
 assert.equal(math.distance(cylinder(x),a),feet)
 assert.equal(math.distance(a,cylinder(0,x)),feet)
 assert.equal(math.reaches(a,cylinder(x),feet-1),false)
 assert.equal(math.reaches(a,cylinder(x),feet),true)
 assert.equal(math.pathLength([a,p(x)]),x)
 assert.equal(math.pointDistance(a,p(x)),x-2.5)
}
assert.equal(math.distance(a,cylinder(8.4,8.4)),10)
for(let i=0;i<360;i++){
 const theta=i*Math.PI/180
 for(const [d,expected] of [[13.499999,13],[13.5,14],[13.500001,14]]){
  const q=cylinder(d*Math.cos(theta),0,d*Math.sin(theta))
  assert.equal(math.distance(a,q),expected)
 }
}
assert.equal(math.pathLength([a,p(30)]),30)
assert.equal(math.pointDistance(a,p(14.5,10)),13)
assert.equal(math.reaches(a,cylinder(5.25),5,.25),true)
for(const angle of [119,120,180]){
 const phi=angle*Math.PI/180
 assert.equal(math.flankGeometry(cylinder(5),cylinder(5*Math.cos(phi),0,5*Math.sin(phi)),a),angle>=120)
}
assert.ok(math.flankGeometry(cylinder(0,5),cylinder(0,-5),a))
const samples=math.samples(a)
assert.equal(samples.length,25)
assert.equal(math.samples(cylinder(0,0,0,10)).length,200)
const area={origin:p(),aim:p(10),length:10,kind:'burst'}
for(const n of [6,7])assert.equal(math.affected(area,samples,(_,b)=>samples.indexOf(b)<n),n===7)
assert.ok(math.inArea({...area,kind:'cone'},p(5,5)))
assert.ok(!math.inArea({...area,kind:'cone'},p(8,8)))
assert.ok(math.inArea({...area,kind:'line'},p(5,2.5)))
assert.ok(!math.inArea({...area,kind:'line'},p(5,2.6)))
assert.ok(!math.placement(a,p(32.5),30,()=>false).valid)
assert.ok(math.placement(a,p(32.5),30,()=>true).valid)
assert.deepEqual(validate(landing()),[])
assert.ok(validate({...landing(),version:2}).length)
const basis=coordinates({x:200,y:200,width:5000,height:4200},{size:100,distance:5},{x:75,z:55})
const pt=p(92.5,6,77)
const {x,y,elevation}=basis.toBoard(pt)
assert.deepEqual(basis.fromBoard(x,y,elevation),pt)
console.log('PASS coordinate round trip, schema, 3D gaps, 120 degrees, vertical flank, shapes, sample thresholds, blocked origin')

import {actions,geometry} from './navigation.mjs'
const route=[{mode:'walk',path:[p(),p(55)]}]
assert.deepEqual(actions(route,1),route)
{
 const mount={center:p(),heading:0,scale:1}
 for(const asset of ['Chair','Spindle chair','Long bench','High throne','Bar stool','Log seat','Table']){
  const f={asset,mount}
  if(asset==='Spindle chair')f.legacyAsset='Chair'
  const g=geometry({...landing(),fixtures:[f]})
  assert.equal(g.walk(p(-6),p(6),2.5,5),asset!=='Table',asset)
  if(asset==='Chair'){
   assert.ok(g.plan(p(-6),p(),2.5,5))
   assert.equal(g.clear(p(-6,1),p(6,1),true),false)
   assert.equal(g.walk(p(-6),p(),2.5,5,[{...p(),height:5,radius:2.5}]),false)
  }
 }
 console.log('PASS passable seats, solid tables, occupied spaces and sight')
}
const floor=geometry(landing())
assert.ok(floor.plan(p(),p(10)))
assert.equal(floor.plan(p(),p(50)),null)
console.log('PASS terrain-free movement, bounds, uncosted manual travel')

import {trigger,atDistance} from './navigation.mjs'
assert.equal(trigger(route[0],()=>true),null)
assert.deepEqual(atDistance([p(-1),p(2),p(6)],6),p(5))
console.log('PASS distance sampling without combat triggers')

import {contactPath} from './navigation.mjs'
const path=[p(2),p(20)]
const stopped=contactPath(a,path,[cylinder(16,0,0),cylinder(10,0,0)])
assert.equal(stopped.length,2)
assert.ok(stopped[1].x<5&&stopped[1].x>4.95)
assert.equal(contactPath(a,path,[cylinder(10,5,0)]),path)
assert.equal(contactPath(a,path,[cylinder(10,0,5)]),path)
assert.equal(contactPath(a,path,[]),path)
assert.deepEqual(contactPath(a,path,[cylinder(5,0,0)]),[])
console.log('PASS first contact, vertical separation, tangent, empty path and immediate contact')

import {describe,roofClear,infill} from './roofs.js'
import {terrainHeight} from './terrain.mjs'
const roof={id:'ridge',kind:'Gable',y:0,rise:12,roof:{direction:0,overhang:0},
 points:[{x:0,y:0},{x:20,y:0},{x:20,y:15},{x:0,y:15}],
 openings:[{id:'opening',distance:10,width:6,height:7,arch:true}]}
const patches=describe(roof).map((face,i)=>({...roof,...face,id:'patch'+i,kind:'Patch',roof:{...face.roof,openingPath:roof.points}}))
assert.equal(roofClear(roof),true)
assert.equal(roofClear(patches),true)
assert.equal(roofClear([patches[0],patches[0]]),false)
assert.ok(patches.every(o=>!infill(o).valid))
const trimmed=geometry({...landing(),objects:patches})
assert.equal(trimmed.clear(p(10,4,-1),p(10,4,1)),true)
assert.equal(trimmed.clear(p(5,4,-1),p(5,4,1)),false)
assert.equal(trimmed.clear(p(10,9,-1),p(10,9,1)),false)
const terrain={w:2,h:1,west:0,south:0,samples:[0,4,4,0,4,4],faces:[{cell:'0,0',mode:'Cliff',profile:.36}]}
const cliffMap=geometry({...landing(),objects:[],terrain})
const q=p(.375,0,.375);q.y=terrainHeight(terrain,q)
assert.notEqual(q.y,1.5)
assert.equal(q.y,cliffMap.surface(q))
assert.equal(cliffMap.walk(q,q,.1,1),false)
assert.equal(terrainHeight(terrain,p(1,0,.4)),4)
assert.equal(terrainHeight(terrain,p(.375,0,0)),1.5)
console.log('PASS shared trimmed roof aperture, obstruction, duplicate coverage and profiled cliff samples')

import {discover,knowledge} from './exploration.mjs'
for(const [n,value] of [[2,'Blocked'],[3,'Greater'],[5,'Greater'],[6,'Standard'],[15,'Standard'],[16,'Lesser'],[20,'Lesser'],[21,'']])assert.equal(math.grade(n,25),value)
const glass=math.observe(a,cylinder(20),(u,v,sight)=>sight,[cylinder(10)])
assert.deepEqual([glass.visible,glass.effect,glass.cover,glass.creature],[25,0,'Lesser',true])
const volume=(id,x)=>({id,group:id,y:0,top:10,points:[{x,y:-10},{x:x+10,y:-10},{x:x+10,y:10},{x,y:10}]})
const aperture=(from,to,x,offset=0)=>({id:from+to,opening:from+to,from,to,y:0,height:8,points:[{x,y:offset-2},{x,y:offset+2}]})
const hall={rooms:[volume('a',0),volume('b',10),volume('c',20)],doors:[],portals:[aperture('a','b',10),aperture('b','c',20)]}
const visible=()=>true,observer=cylinder(4)
assert.deepEqual([...discover(hall,observer,visible)],['a','b','c'])
assert.deepEqual([...discover(hall,observer,()=>false)],['a'])
const memory=knowledge(hall,[['pawn',observer]],visible).memory
hall.portals[1]=aperture('b','c',20,16)
assert.deepEqual([...discover(hall,observer,visible)],['a','b'])
hall.portals[1]={...aperture('b','c',20),window:true}
assert.deepEqual([...discover(hall,observer,visible)],['a','b'])
assert.equal(discover(hall,cylinder(8),visible).has('c'),true)
hall.doors=[{opening:'ab',open:false}]
assert.deepEqual([...knowledge(hall,[['pawn',observer]],visible,memory).states.values()],[2,1,1])
assert.deepEqual([...knowledge(hall,[['pawn',observer]],visible).states.values()],[2,0,0])
assert.deepEqual([...knowledge(hall,[['pawn',observer]],visible,memory,{b:'hide'}).states.values()],[2,0,1])
console.log('PASS sight, cover thresholds, glass, rooms, continuous portals, windows and memory')

import {measure} from './tools.mjs'
assert.deepEqual(measure(a,cylinder(8,9)),{horizontal:8,vertical:9,direct:12,range:10})
assert.equal(measure(a,p(14.5,10)).range,13)
assert.equal(measure(a,p(8,9)).direct,Math.hypot(8,9))
assert.equal(measure(a,cylinder(13.5)).range,14)
assert.equal(measure(p(),p(3,4)).range,5)
console.log('PASS separate point, token and elevation range')

hall.doors.push({opening:'ab',open:true})
assert.equal(discover(hall,observer,visible).has('b'),true)
assert.equal(discover(hall,observer,()=>false).has('b'),false)
console.log('PASS half-open double leaf permits only clear rays')

import {queries,scheduler} from './queries.mjs'
const query=queries(hall,visible)
const input={bodies:new Map([['a',a],['b',cylinder(5)],['c',cylinder(35)]]),own:['a'],pairs:[['a','b'],['a','c']]}
assert.equal(query(input).computed,3)
input.bodies.set('c',cylinder(40))
assert.equal(query(input).reused,2)
const packets=[],fake={postMessage(m){packets.push(m)},terminate(){}}
let calls=0
const queue=scheduler(()=>calls++,()=>fake)
for(const key of ['one','two','three'])queue.request(hall,visible,key,input)
assert.equal(packets.length,2)
fake.onmessage({data:{seq:packets[1].seq,result:{}}})
assert.equal(calls,0);assert.equal(queue.stats.stale,1);assert.equal(packets.length,3)
fake.onmessage({data:{seq:packets[2].seq,result:query(input)}})
assert.equal(calls,1)
assert.equal(queue.request(hall,visible,'three',input).reused,3)
queue.reset()
fake.onmessage({data:{seq:packets[2].seq,result:{}}})
assert.equal(calls,1)
console.log('PASS selective pair reuse, latest-only updates and stale reply rejection')

import {tracking,advance,reached} from './tracking.mjs'
const stepper=tracking(cylinder(0))
advance(stepper,cylinder(3),{waypoint:true})
advance(stepper,cylinder(3,0,7),{waypoint:true})
advance(stepper,cylinder(4,0,7),{end:true})
assert.deepEqual(stepper.trail.map(s=>[s.point.x,s.point.z,s.count]),[[3,0,5],[3,2,1],[3,7,5],[4,7,5]])
assert.equal(advance(stepper,cylinder(4,0,7),{end:true}),0)
const halted=tracking(cylinder(0))
halted.path=[{...cylinder(9),explicit:true}]
reached(halted,cylinder(6));reached(halted,cylinder(6),true)
assert.deepEqual(halted.trail.map(v=>[v.point.x,v.count]),[[5,1],[6,5]])
const modes=queries(hall,visible)({...input,own:['a','c'],counts:new Map([['a',1],['c',5]]),trail:new Map([['a',[{point:cylinder(24),count:5}]]])})
assert.deepEqual(modes.eyeCounts,{one:1,five:1})
assert.ok(modes.history.get('a').has('c'))
console.log('PASS independent moving eyes, carry through turns, short stop, coalesced pin, reached-only memory')

const atFive=tracking(cylinder(0))
atFive.path=[cylinder(5)]
reached(atFive,cylinder(5),true)
assert.deepEqual(atFive.trail.map(x=>x.count),[5])
console.log('PASS final native endpoint coincident with interval')

const {stroke,strokeMaterial,strokeGeometry}=await import('./stroke.mjs')
const {Vector3}=await import('./three.module.js')
const corners=[0,1,2,3].map(i=>new Vector3(i,1,-i))
const ribbon=stroke(corners,strokeMaterial())
assert.equal(ribbon.material.depthTest,true)
assert.equal(ribbon.material.depthWrite,false)
assert.equal(ribbon.geometry.attributes.position.count,18)
assert.equal(ribbon.geometry.attributes.other.getZ(17),-3)
const segments=strokeGeometry(corners,true)
assert.equal(segments.attributes.position.count,12)
assert.equal(segments.attributes.position.getX(6),2)
assert.equal(segments.attributes.other.getX(6),3)
ribbon.geometry.dispose();ribbon.material.dispose();segments.dispose()
console.log('PASS depth-tested connected paths and independent outline segments')

const {wallSections,covered,envelope}=await import('./partitions.mjs')
{
 const pt=(x,y)=>({x,y})
 const rect=(group,l,t,r,b,y=0)=>({group,y,top:y+10,points:[pt(l,t),pt(r,t),pt(r,b),pt(l,b)]})
 const floor=(l,t,r,b)=>({kind:'Floor',y:10,points:rect('',l,t,r,b).points})
 const decks=[floor(0,0,20,10),floor(0,10,8,20)]
 const facade=(objects,x=0,end=20)=>wallSections({},pt(x,10),pt(end,10),15,envelope(objects,10,10)).map(s=>[s.to,!!s.outer])
 assert.deepEqual(facade(decks),[[8,false],[20,true]])
 assert.deepEqual(facade(decks,20,0),[[12,true],[20,false]])
 const roof={roof:{},y:20,points:rect('',0,0,20,20).points}
 assert.deepEqual(facade([...decks,roof]),[[20,false]])
 assert.deepEqual(facade([...decks,{...roof,y:30}]),[[8,false],[20,true]])
 assert.equal(wallSections({},pt(0,0),pt(20,0),15,envelope([roof],10,10))[0].outer,true)
 const annex={...roof,id:'annex',points:rect('',20,0,30,20).points}
 const twin=envelope([{...roof,id:'inn'},annex],10,10)
 assert.deepEqual(wallSections({},pt(0,0),pt(30,0),15,twin).map(s=>s.outer),['inn','annex'])
 assert.equal(wallSections({},pt(20,0),pt(20,20),15,twin)[0].outer,undefined)
 assert.deepEqual(facade([]),[[20,false]])
 const {ceilingGroups}=await import('./partitions.mjs')
 const pair=[{...decks[0],id:'main'},{...decks[1],id:'return'}]
 const joins=ceilingGroups([...pair,
  {...floor(0,20,8,30),id:'tip'},
  {...floor(8,30,12,35),id:'corner'},
  {...floor(20,0,30,10),id:'raised',y:11},
  {...floor(21,2,30,9),id:'separate'}])
 assert.equal(joins.get('tip'),joins.get('return'))
 assert.equal(joins.get('main'),joins.get('tip'))
 for(const id of ['corner','raised','separate'])assert.equal(joins.get(id),id)
 const triangle=(id,p)=>({id,kind:'Floor',y:10,points:p})
 const tilted=ceilingGroups([triangle('A',[pt(0,0),pt(4,4),pt(4,0)]),
  triangle('B',[pt(3,3),pt(2,2),pt(0,4)]),triangle('C',[pt(0,2),pt(0,3),pt(.25,2)])])
 assert.equal(tilted.get('A'),tilted.get('B'))
 assert.notEqual(tilted.get('A'),tilted.get('C'))
 assert.equal(wallSections({},pt(0,10),pt(20,10),15,envelope(pair,10,10))[1].outer,'main')
 const connected=wallSections({},pt(0,0),pt(0,20),15,envelope(pair,10,10,joins))
 assert.deepEqual(connected.map(s=>[s.to,s.outer]),[[20,joins.get('main')]])
 console.log('PASS upper facade follows deck union, reversed runs and double-height roof')
 const house={rooms:[rect('hall',0,0,20,10),rect('left',0,10,8,20),rect('right',8,10,20,20),rect('upper',0,0,20,20,10)]}
 const spans=wallSections(house,pt(0,10),pt(20,10),5)
 assert.deepEqual(spans.map(s=>[s.from,s.to]),[[0,8],[8,20]])
 const state=new Map([['hall',0],['left',0],['right',2],['upper',0]])
 assert.equal(covered(spans[0].sides,state),true)
 assert.equal(covered(spans[1].sides,state),false)
 assert.equal(covered(spans[0].sides,null),false)
 assert.equal(covered(wallSections(house,pt(0,0),pt(20,0),5)[0].sides,state),false)
 state.set('hall',1)
 assert.equal(covered(spans[0].sides,state),false)
 assert.equal(covered(wallSections(house,pt(0,10),pt(20,10),15)[0].sides,state),true)
 state.set('hall',0)
 const rotated={rooms:house.rooms.map(r=>({...r,points:r.points.map(({x,y})=>pt(x-y,x+y))}))}
 const diagonal=wallSections(rotated,pt(10,30),pt(-10,10),5)
 assert.deepEqual(diagonal.map(s=>covered(s.sides,state)),[false,true])
}
console.log('PASS shared, exterior, remembered, stacked and diagonal wall sections')


const hangar=landing()
hangar.objects.push({...hangar.objects[0],id:'deck',depth:1,y:12})
const air=geometry(hangar),free=(a,b,others=[])=>air.flight().free(a,b,2.5,5,others)
assert.ok(free(p(),p(0,6)))
assert.ok(!free(p(),p(0,6.1)))
assert.ok(!free(p(),p(0,15)))
assert.ok(free(p(0,12),p(5,12)))
assert.ok(!free(p(),p(10),[cylinder(5,4,0)]))
assert.equal(air.plan(p(0,1),p(3)),null)
assert.equal(air.plan(p(),p(0,7),2.5,5,[],'fly'),null)
const obstacle=landing()
obstacle.objects.push({kind:'Wall',y:0,rise:3,points:[{x:0,y:-20},{x:0,y:20}],openings:[]})
const detour=geometry(obstacle),over=detour.plan(p(-6,1),p(6,1),2.5,5,[],'fly')
assert.ok(over?.some(q=>q.y>=3))
assert.ok(over.slice(1).every((q,i)=>detour.flight().free(over[i],q,2.5,5,[])))
const roofMap=landing()
roofMap.objects.push({...roofMap.objects[0],kind:'Gable',id:'roof',roof:{direction:0,overhang:0},y:9,rise:4})
assert.ok(!geometry(roofMap).flight().free(p(),p(0,15),2.5,5,[]))
console.log('PASS Free flight, ascent, descent, pin carry, ground contact, slab, roof, token, 3D detour')

const tower=landing()
for(const y of [11,21])tower.objects.push({kind:'Floor',id:'deck-'+y,y,depth:.5,points:[{x:6,y:-7},{x:18,y:-7},{x:18,y:7},{x:6,y:7}]})
const ascent=geometry(tower)
const terrace=p(10,21)
assert.ok(!ascent.flight().free(p(),terrace,2.5,5,[]))
const directFly=ascent.plan(p(),terrace,2.5,5,[],'fly')
assert.deepEqual(directFly,[p(),p(0,21),terrace])

assert.deepEqual(ascent.plan(terrace,p(),2.5,5,[],'fly'),directFly.slice().reverse())
console.log('PASS single Fly over two deck edges, reverse descent and exact terrace landing')

import {matchesWaypoint,settleLanding} from './handoff.mjs'
const saved={x:1930,y:2600,elevation:11,level:'balcony'}
assert.ok(matchesWaypoint(saved,{...saved}))
for(const key of Object.keys(saved))assert.ok(!matchesWaypoint(saved,{...saved,[key]:0}))
const previousToken={},replacement={}
let ticks=0
const clock={now:()=>ticks,sleep:async()=>{ticks++},timeout:12}
const ready=token=>({token,ready:true})
const bridged=await settleLanding(()=>[
 ready(previousToken),{wait:'loading'},null,null,null,{ready:false,token:replacement},ready(replacement),ready(replacement)
][ticks]??{wait:'drawing'},clock)
assert.equal(ticks,7)
assert.equal(bridged.token,replacement)
ticks=0
assert.equal((await settleLanding(()=>ticks?{abort:'interrupted'}:ready(previousToken),clock)).reason,'interrupted')
ticks=0
assert.equal((await settleLanding(()=>({wait:'no token'}),clock)).reason,'no token')
assert.equal(ticks,12)
console.log('PASS delayed native redraw, replaced token, saved endpoint, interrupted handoff, timeout')

import {transit} from './transit.mjs'
const animation=transit(p(),7.5)
assert.deepEqual(animation.sample(100),p())
animation.append([p(0,6)],100)
assert.deepEqual(animation.sample(500),p(0,3))
animation.append([p(0,21)],850)
assert.deepEqual(animation.sample(900),p(0,6))
animation.append([p(10,21)],2840)
assert.deepEqual(animation.sample(2900),p(0,21))
assert.ok(Math.abs(animation.sample(3300).x-3)<1e-8)
assert.ok(!animation.done(4000))
assert.deepEqual(animation.sample(4300),p(10,21))
assert.ok(animation.done(4300))
console.log('PASS committed flight interpolation with early native completion and delayed replacement')

import {linked,emanation,resolveArea} from './emanation.mjs'
const pilot=cylinder(39,0,14),big=cylinder(41.5,0,11.5,10),edgeBody=cylinder(49,0,24)
const fixedSphere={area:emanation(pilot,10)}
const aura={...fixedSphere,reach:10,linked:true}
assert.equal(resolveArea(fixedSphere,big),fixedSphere.area)
assert.ok(!linked({...aura,area:{...aura.area,kind:'burst'}}))
assert.ok(!linked({...aura,reach:Infinity}))
assert.ok(!linked({...aura,linked:'true'}))
assert.equal(resolveArea(aura,pilot).length,12.5)
assert.equal(resolveArea(aura,big).length,15)
assert.deepEqual(resolveArea(aura,big).origin,{x:41.5,y:5,z:11.5})
const includes=(caster,clear=()=>true)=>math.affected(resolveArea(aura,caster),math.samples(edgeBody),clear,.25)
assert.ok(!includes(pilot))
assert.ok(includes(cylinder(39,0,14,10)))
assert.ok(includes(big))
assert.ok(!includes(big,()=>false))
assert.equal(fixedSphere.area.length,12.5)
console.log('PASS linked reach, edge inclusion, stationary and shifted growth, obstruction, fixed legacy area')

const stackBlast={kind:'burst',origin:p(12,4),aim:p(12,4),length:15}
const aboveDeck=math.samples(cylinder(12,11))
assert.ok(math.affected(stackBlast,aboveDeck,()=>true,.25))
assert.ok(!math.affected(stackBlast,aboveDeck,ascent.clear,.25))
assert.ok(math.affected(stackBlast,math.samples(cylinder(12,0)),ascent.clear,.25))
console.log('PASS upper slab blocks underlying burst')

{
 const stops=Array.from({length:12},(_,i)=>p(i-5.5,(i+1)/2))
 const wall=(x,y,X,Y)=>({kind:'Wall',points:[{x,y},{x:X,y:Y}],openings:[],y:0,rise:12})
 const run={kind:'Stairs',width:5,stairs:{stops}},top={kind:'Floor',id:'top',y:6,points:[{x:6,y:-10},{x:20,y:-10},{x:20,y:10},{x:6,y:10}]}
 const scene=landing()
 scene.objects.push(run,top,wall(-7,-2.5,6,-2.5),wall(-7,2.5,6,2.5))
 const g=geometry(scene),from=p(-12),to=p(12,6)
 for(const step of [...stops,to]){
  assert.ok(g.plan(from,step))
  assert.ok(g.plan(step,from))
 }
 assert.equal(g.walk(p(),p(),2.5,5),false)
 assert.equal(g.plan(from,to,5),null)
 assert.equal(g.plan(from,to,2.5,5,[cylinder(0,3,0)]),null)
 g.doors([{hinge:p(0,0,-3),closed:p(0,0,3),height:10}])
 assert.equal(g.plan(from,to),null)
 g.doors([])
 assert.ok(g.plan(from,to))
 for(const barrier of [wall(0,-3,0,3),wall(-5,2.4,5,2.4),{...top,y:5,points:scene.objects[0].points}]){
  assert.equal(geometry({...scene,objects:[...scene.objects,barrier]}).plan(from,to),null)
 }
 run.width=4.9
 assert.equal(geometry(scene).plan(from,to),null)
 console.log('PASS one-square stair clearance, treads, return, doors, blockers, overhead and narrow flights')
}

{
 const points=[{x:-8,y:-8},{x:8,y:-8},{x:8,y:8},{x:-8,y:8}]
 const hall={objects:[{id:'deck',kind:'Floor',y:8,points},{stairs:{slab:'deck',cuts:[{west:-2,east:2,north:2,south:-2}],stops:[p(0,5),p(0,6,1)]}}],
 rooms:[{group:'low',y:0,top:8,points},{group:'high',y:8,top:16,points}],doors:[],fixtures:[],underground:true}
 const sees=(at,clear=geometry(hall).clear)=>[...discover(hall,at,clear,1)]
 assert.deepEqual(sees(cylinder(0,0,0)),['low'])
 assert.deepEqual(sees(cylinder(0,5,0)),['low','high'])
 assert.deepEqual(sees(cylinder(0,8,0)),['high','low'])
 assert.deepEqual(sees(cylinder(0,5,0),()=>false),['low'])
 hall.objects[1].stairs.cuts=[]
 assert.deepEqual(sees(cylinder(0,5,0)),['low'])
 console.log('PASS stairwell discovery requires physical opening, elevation and clear sight')
}

import {undergroundAt,hasUnderground,roomState} from './rooms.mjs'
{
 const levels=[{y:-10,underground:true},{y:0,underground:false}]
 const map={...landing(),underground:true,undergroundFloors:levels,rooms:[],portals:[]}
 assert.deepEqual(validate(map),[])
 for(const values of [[levels[0],levels[0]],levels.slice().reverse(),[{y:0,underground:1}],[null]])
  assert.ok(validate({...map,undergroundFloors:values}).length)
 assert.equal(undergroundAt(landing(),-20),false)
 assert.equal(undergroundAt({...map,undergroundFloors:null},10),true)
 assert.equal(undergroundAt({...map,undergroundFloors:[]},0),true)
 assert.equal(hasUnderground(map),true)
 assert.deepEqual([-100,-10,-.001,0,100].map(y=>undergroundAt(map,y)),[true,true,true,false,false])
 assert.deepEqual([-10,0].map(y=>roomState(map,new Map(),p(0,y))),[0,2])
 const points=map.objects[0].points
 map.rooms=[{group:'below',y:-10,top:0,points},{group:'above',y:0,top:10,points}]
 map.objects=[]
 assert.equal(geometry(map).clear(p(0,-1),p(0,1),true),false)
 assert.equal(geometry(map).clear(p(0,9),p(0,11),true),true)
 const slab={kind:'Floor',id:'cover',points,y:0}
 const shaft={kind:'FloorCut',floorOwner:'cover',points:[{x:-2,y:-2},{x:2,y:-2},{x:2,y:2},{x:-2,y:2}]}
 map.objects=[slab,shaft]
 assert.equal(geometry(map).clear(p(0,-1),p(0,1),true),true)
 assert.equal(geometry(map).clear(p(3,-1),p(3,1),true),false)
 map.rooms.pop()
 map.objects.push({kind:'Stairs',stairs:{slab:'cover',cuts:[{west:-2,east:2,north:2,south:-2}],stops:[p(0,-1),p(0,0,1)]}})
 const look=geometry(map).clear,watcher=cylinder(0,0,0)
 assert.ok(discover(map,watcher,look).has('below'))
 assert.ok(!discover(map,watcher,()=>false).has('below'))
 assert.equal(knowledge(map,[['eye',watcher]],look,{}, {below:'hide'}).states.get('below'),0)
 assert.equal(knowledge(map,[],look,{rooms:['below']}).states.get('below'),1)
 assert.equal(knowledge(map,[],look).states.get('below'),0)
 const span=y=>wallSections(map,{x:25,y:0},{x:27,y:0},y)[0].sides
 assert.deepEqual(span(-5),[null,null])
 assert.equal(span(5),null)
 console.log('PASS mixed Underground floors, legacy, roomless fallback, lids, shafts, stair openings, memory and forced fog')
}

import {playElevations} from './rooms.mjs'
{
 const map={...landing(),undergroundFloors:[{y:0,underground:false},{y:10,underground:true}]}
 assert.deepEqual(playElevations(map),[0])
 assert.equal(undergroundAt(map,15),true)
 assert.deepEqual(playElevations(map,[10]),[0])
 map.objects.push({...map.objects[0],id:'upper',y:10})
 assert.deepEqual(playElevations(map),[0,10])
 map.objects.pop()
 assert.deepEqual(playElevations(map),[0])
 console.log('PASS deleted slab retains privacy interval without a phantom flight cutaway')
}


{
 const {defaultMini,miniaturePath,registerAssets}=await import('./scene.mjs')
 const {readFile}=await import('node:fs/promises')
 assert.equal(miniaturePath(''),defaultMini)
 for(const name of ['Knight','Mage','Rogue','Barbarian']){
  for(const key of [name,name+'.glb','kars-3d-support:'+name.toLowerCase(),'modules/kars-3d-support/minis/'+name+'.glb'])assert.equal(miniaturePath(key),defaultMini)
  const custom='worlds/test/'+name+'.glb'
  assert.equal(miniaturePath(custom),custom)
 }
 registerAssets('sample',{knight:'knight.glb'})
 assert.equal(miniaturePath('sample:knight'),'modules/sample/knight.glb')
 const glb=await readFile(new URL('./minis/Humanoid.glb',import.meta.url))
 assert.equal(glb.readUInt32LE(0),0x46546c67)
 const data=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)))
 assert.ok(data.meshes.length&&!data.images?.length&&!data.animations?.length&&!data.buffers[0].uri)
 console.log('PASS static default miniature, retired paths and separate custom assets')
}
{
 const {attachFire}=await import('./fire.mjs')
 const T=await import('./three.module.js')
 const root=new T.Group()
 const fire=[0,1].map(x=>({position:[x,0,0],height:1,kind:'wick'}))
 const fx=attachFire(T,root,{fire})
 assert.equal(attachFire(T,root,{fire}),fx)
 const flags=fx.mesh.geometry.attributes.burning.array
 assert.ok(flags.length>8)
 fx.setEnabled(0,false)
 assert.ok(flags.every((x,i)=>x===Number(i>=flags.length/2)))
 fx.setEnabled(1,false)
 assert.equal(fx.mesh.visible,false)
 fx.setEnabled(0,true)
 assert.equal(fx.mesh.visible,true)
 assert.equal(fx.mesh.castShadow,false)
 fx.dispose()
 assert.equal(root.children.length,0)
 console.log('PASS batched flame sources switch independently and dispose')
}

{
 const T=await import('./three.module.js')
 const {attachFire}=await import('./fire.mjs')
 const root=new T.Group()
 const fx=attachFire(T,root,{fire:[{kind:'blaze',height:1.12,position:[0,1.37,-.58]}]})
 fx.update(1)
 assert.ok(fx.mesh.geometry.attributes.position.count>4)
 fx.dispose()
 console.log('PASS standalone torch particle initialization')
}

{
 const {chooseModel,modelFolder}=await import('./wildcard.mjs')
 const {defaultMini,miniaturePath}=await import('./scene.mjs')
 const folder='worlds/demo/figures/'
 const user={can:key=>key==='FILES_BROWSE'}
 let calls=0
 const picker={async browse(source,target){
  calls++
  assert.equal(source,'data')
  assert.equal(target,'worlds/demo/figures')
  return {files:[folder+'model.GLB',folder+'no.png',folder+'nested/other.glb','assets/sibling.glb']}
 }}
 assert.equal(modelFolder('worlds/demo/../'),null)
 assert.equal(modelFolder('worlds/demo/file.glb'),null)
 assert.equal(miniaturePath(folder),defaultMini)
 assert.equal(await chooseModel(folder,{can:()=>false},picker),defaultMini)
 assert.equal(calls,0)
 assert.equal(await chooseModel(folder,user,picker),folder+'model.GLB')
 assert.equal(calls,1)
 assert.equal(await chooseModel(folder,user,{browse:async()=>({files:[]})}),defaultMini)
 assert.equal(await chooseModel(folder,user,{browse:async()=>{throw Error('missing')}}),defaultMini)
 const only=folder+'model.GLB'
 assert.equal(await chooseModel(folder,user,picker,only),only)
 const pair={browse:async()=>({files:[only,folder+'other.glb',only]})}
 for(let i=0;i<12;i++){
  const first=i%2?only:folder+'other.glb'
  assert.notEqual(await chooseModel(folder,user,pair,first),first)
 }
 assert.equal(await chooseModel(folder,user,pair,folder+'other.glb'),only)
 console.log('PASS wildcard miniature folder, direct GLB children, permissions and fallback')
}

{
 const {smallFigure}=await import('./scene.mjs')
 const {miniatureFit}=await import('./models.mjs')
 const actor=value=>({system:{traits:{size:{value}}}})
 const t={actor:actor('med'),document:{actor:actor('sm')}}
 assert.equal(smallFigure(t,'pf2e'),true)
 assert.equal(smallFigure(t,'other'),false)
 assert.equal(smallFigure({actor:{size:'sm'}},'pf2e'),true)
 for(const value of ['tiny','med','lg','huge','grg',undefined]){
  t.document.actor=actor(value)
  assert.equal(smallFigure(t,'pf2e'),false)
 }
 const b={min:{x:-.4,y:0,z:-.3},max:{x:.6,y:.9,z:.5}}
 const meta={version:1,nominalHeight:1.2,center:[-.1,.12]}
 assert.deepEqual(miniatureFit(meta,b),{height:1.2,x:-.1,z:.12})
 const shared={...meta,referenceHeight:1.76}
 assert.deepEqual(miniatureFit(shared,b),{height:1.76,x:-.1,z:.12})
 for(const referenceHeight of [undefined,null,'1.76',NaN,Infinity,-1,0,.001,120]){
  assert.deepEqual(miniatureFit({...meta,referenceHeight},b),miniatureFit(meta,b))
 }
 const fit=(nominalHeight,top)=>miniatureFit({...shared,nominalHeight},{min:b.min,max:{...b.max,y:top}}).height
 assert.equal(fit(1.76,1.824),fit(2.07,2.07))
 assert.equal(fit(2.07,2.07),fit(2.07,2.241))
 assert.equal(miniatureFit({...shared,version:2},b).height,.9)
 console.log('PASS shared height across characters and equipment, invalid reference retains nominal fit')
 const legacy=miniatureFit(null,b)
 for(const patch of [{version:2},{center:[1,2]},{center:[.1]},{center:[NaN,0]},{nominalHeight:0},{nominalHeight:Infinity}]){
  assert.deepEqual(miniatureFit({...meta,...patch},b),legacy)
 }
 console.log('PASS actor size isolation and optional GLB nominal height and foot center')
}

{
 const T=await import('./three.module.js')
 const {attachCrown,loganCrown}=await import('./logan.mjs')
 assert.ok(loganCrown({scenes:[{extras:{karsEffect:'logan-crown-v1'}}]},new ArrayBuffer(0)))
 assert.equal(loganCrown({nodes:[{name:'Logan'}]},new ArrayBuffer(4711940)),false)
 const rig=new T.Group(),fire=attachCrown(rig)
 assert.equal(fire.fx.geometry.instanceCount,74)
 assert.equal(fire.fx.castShadow,false)
 assert.equal(fire.fx.material.depthWrite,false)
 assert.equal(fire.fx.userData.tokenEffect,true)
 assert.equal(fire.uniforms.fade.value,1)
 assert.deepEqual(new T.Raycaster().intersectObject(rig),[])
 let disposed=0
 for(const r of [fire.fx.geometry,fire.fx.material])r.addEventListener('dispose',()=>disposed++)
 fire.dispose()
 assert.equal(disposed,2)
 assert.equal(rig.children.length,0)
 console.log('PASS Logan crown identity, instance budget, picking and cleanup')
 const {attachWraith}=await import('./wraith.mjs')
 const layer=new T.Group()
 const smoke=new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial({name:'Smoke',transparent:true,depthWrite:false}))
 const shell=new T.Mesh(new T.PlaneGeometry(),new T.MeshStandardMaterial({name:'Penumbra'}))
 smoke.castShadow=shell.castShadow=true
 layer.add(smoke,shell)
 const veil=attachWraith(layer,'fade')
 assert.equal(smoke.castShadow,false)
 assert.equal(shell.castShadow,true)
 assert.ok(smoke.renderOrder<veil.fx.renderOrder)
 veil.dispose()
 for(const o of [smoke,shell]){o.geometry.dispose();o.material.dispose()}
 const root=new T.Group()
 const a=attachWraith(root,'first'),b=attachWraith(root,'second')
 assert.equal(a.fx.geometry.instanceCount*2,384)
 assert.notDeepEqual(a.fx.geometry.attributes.seed.array,b.fx.geometry.attributes.seed.array)
 assert.equal(a.fx.material.depthWrite,false)
 assert.equal(a.fx.castShadow,false)
 assert.equal(new T.Box3().setFromObject(root,true).min.y,0)
 let freed=0
 for(const item of [a.fx.geometry,a.fx.material])item.addEventListener('dispose',()=>freed++)
 a.dispose()
 assert.equal(freed,2)
 assert.deepEqual(root.children,[b.fx])
 b.dispose()
 assert.equal(root.children.length,0)
 console.log('PASS shadow wake budget, independent phases, grounding and cleanup')
}

{
 const {deckIndex,landIndex,rgb}=await import('./relief.mjs')
 assert.equal(deckIndex({tint:0}),-1)
 assert.equal(deckIndex({surface:'flagstone'}),1)
 assert.equal(landIndex({surface:'grass'}),0)
 assert.equal(rgb(0),0)
 for(const invalid of [-1,null,'#aa0000',1.5,16777216])assert.equal(rgb(invalid),null)
 const {makeRoof,roofSeams}=await import('./roofs.js')
 const slab=x=>({kind:'Flat',points:[{x,y:0},{x:x+8,y:0},{x:x+8,y:8},{x,y:8}],y:10,rise:0,roof:{direction:0,overhang:0}})
 const roofs=[slab(0),slab(8)],seams=roofSeams(roofs)
 assert.equal(seams.size,1)
 for(const o of roofs){
  const before=makeRoof([o],true)
  o.roof.trimColor=0;o.roof.surface='slate'
  const m=makeRoof([o],false,seams)
  assert.deepEqual(makeRoof([o],true),before)
  assert.equal(m.material[0].userData.layer,1)
  assert.equal(m.material.at(-1).userData.paint,0)
  assert.equal(m.geometry.groups.at(-1).count,18)
  m.geometry.dispose();m.material.forEach(x=>x.dispose())
 }
 const {surround,fittings}=await import('./joinery.mjs')
 for(const arch of [true,false])for(const window of [true,false]){
  const frame=surround({width:4,window,arch},{front:'stone',back:'log'},window?3:0,8,10,.73)
  assert.deepEqual(new Set(frame.attributes.karsJoin.array),new Set([-1,1,2]))
  assert(frame.attributes.position.array.every(Number.isFinite))
  frame.dispose()
  const band=fittings(2,8,arch,true,0)
  assert(band.attributes.color.array.every(n=>n===0))
  band.dispose()
 }
 console.log('PASS independent finishes, arch and lintel geometry, shared roof boundaries and collision isolation')
}

{
 const T=await import('./three.module.js')
 const {chimney}=await import('./chimney.mjs')
 const {makeRoof}=await import('./roofs.js')
 const root=new T.Group(),f={asset:'Open hearth',chimney:{height:1,color:0}}
 root.position.set(3,4,5)
 root.rotation.y=.8
 root.scale.setScalar(1.25/.3048)
 for(const height of [1,12,100]){
  f.chimney.height=height
  const stack=chimney(f,root,false)
  root.updateMatrixWorld(true)
  const p=stack.mesh.getWorldPosition(new T.Vector3())
  assert(Math.abs(p.y-4-(3.68+height)*1.25)<1e-5)
  assert(Math.abs(p.x-3+.15*1.25*Math.sin(.8))<1e-5)
  assert.equal(stack.body.material.userData.paint,0)
  assert.equal(stack.mesh.visible,false)
  assert.equal(stack.mesh.castShadow,false)
  stack.dispose();assert.equal(root.children.length,0)
 }
 const ghost=chimney(f,root,true)
 assert.equal(ghost.mesh,null)
 ghost.dispose()
 for(const height of [null,0,101,Infinity])assert.equal(chimney({...f,chimney:{height}},root,false),undefined)
 for(const [layer,surface] of ['pantile','slate','cedar','thatch','copper','frost'].entries()){
  const m=makeRoof([{kind:'Gable',points:[{x:0,y:0},{x:20,y:0},{x:20,y:10},{x:0,y:10}],y:10,rise:7,roof:{direction:1,overhang:1,surface}}])
  assert.equal(m.material[0].userData.layer,surface==='frost'?1:layer)
  assert.equal(m.material[0].userData.frost,surface==='frost')
  assert(m.geometry.attributes.position.array.every(Number.isFinite))
  m.geometry.dispose();m.material.forEach(x=>x.dispose())
 }
 console.log('PASS five roof finishes plus optional frost with slate fallback, independent chimney transforms, preview and disposal')
}

{
 const {geometry}=await import('./navigation.mjs')
 for(const rise of [1,2,4,5]){
  const deck={kind:'Foundation',id:'porch',y:rise,depth:rise,points:[{x:-16,y:-13.5},{x:16,y:-13.5},{x:16,y:13.5},{x:-16,y:13.5}]}
  const stops=Array.from({length:8},(_,i)=>({x:0,y:(i+1)*rise/8,z:-21+i}))
  const stair={kind:'Stairs',id:'front',y:0,width:6,entry:{foundationId:'porch'},stairs:{filled:true,slab:'porch',cuts:[],stops,steps:stops.map(s=>({...s,depth:6,width:1,angle:Math.PI/2}))}}
  const map={objects:[deck,stair],fixtures:[],doors:[],terrain:{west:-60,south:-60,w:120,h:120}}
  const lower={x:0,y:0,z:-25},upper={x:0,y:rise,z:0},g=geometry(map)
  assert.ok(g.plan(lower,upper,2.5,5),'up '+rise)
  assert.ok(g.plan(upper,lower,2.5,5),'down '+rise)
  assert.ok(!g.walk(lower,{...upper,y:0},2.5,5))
  assert.ok(!geometry({...map,objects:[deck]}).plan(lower,upper,2.5,5))
  assert.ok(!geometry({...map,objects:[deck,{...stair,width:4}]}).plan(lower,upper,2.5,5))
 }
 console.log('PASS foundation approach, top and solid sides, both directions and width checks')
}

{
 const {sources,plan}=await import('./prop-light.mjs')
 const {skyLight,fireLamp,fireCurve,fireShelter}=await import('./daylight.mjs')
 const T=await import('./three.module.js')
 fireCurve();fireCurve()
 const lights=T.ShaderChunk.lights_fragment_begin
 assert.equal(lights.split('pointLights[karsIndex]').length,2)
 assert.ok(lights.includes('int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++'))
 const pooled=lights.slice(lights.indexOf('pointLights[karsIndex]'),lights.indexOf('#if ( NUM_SPOT_LIGHTS'))
 assert.ok(!pooled.includes('pointShadowMap'))
 for(const part of [pooled,lights.slice(0,lights.indexOf('pointLights[karsIndex]'))]){
  assert.ok(part.includes('dot(karsDelta,karsDelta)'))
  assert.ok(part.includes('pointLight.distance==0.'))
  assert.ok(part.includes('getPointLightInfo( pointLight,'))
  assert.ok(part.includes('RE_Direct('))
 }
 const shadow=T.ShaderChunk.shadowmap_pars_fragment
 assert.equal(shadow.split('float reach = smoothstep(4., 32., lightToPositionLength)').length,2)
 assert.equal(shadow.split('*spread,texelSize.y)').length,2)
 assert.ok(shadow.includes('tap<12;tap++'))
 assert.equal(T.ShaderChunk.lights_pars_begin.split('float karsBright').length,2)
 const f={id:'pit',asset:'Burning firepit',mount:{center:{x:0,y:0,z:0},heading:0,scale:1}}
 for(const asset of ['Torch','Torch bracket','Open hearth','Burning firepit','Beacon brazier']){
  const [s]=sources({...f,asset})
  assert.equal(s.bright,20)
  assert.equal(s.range,40)
 }
 assert.equal(sources({...f,asset:'Storm lantern'})[0].range,9)
 const scene={lights:[]},publish=()=>plan(scene,{fixtures:[f]},()=>({x:1,y:2,elevation:0}))
 const [doc]=publish().add
 assert.equal(doc.config.bright,20);assert.equal(doc.config.dim,40)
 scene.lights.push(doc)
 assert.equal(publish().edit.length,0)
 doc.flags['kars-3d-support'].propLight.range=26
 doc.config.bright=26*.38;doc.config.dim=26
 assert.equal(publish().edit[0]['config.bright'],20)
 doc.config.bright=7;doc.config.dim=23
 assert.ok(!('config.bright' in publish().edit[0])&&!('config.dim' in publish().edit[0]))
 const day=new T.HemisphereLight(),sun=new T.DirectionalLight(),lamp=new T.PointLight()
 let before=0
 for(let i=0;i<=10;i++){
  const n=skyLight(day,sun,i/10)
  fireLamp(lamp,sources(f)[0],n,1)
  assert.ok(lamp.intensity>before)
  before=lamp.intensity
 }
 assert.equal(lamp.shadow.radius,40)
 assert.equal(lamp.shadow.normalBias,.025)
 fireLamp(lamp,sources({...f,asset:'Open hearth'})[0],1,1)
 assert.equal(lamp.shadow.radius,5.5)
 assert.equal(lamp.shadow.normalBias,.12)
 assert.equal(lamp.shadow.bias,-.003)
 const hearth={...sources(f)[0],distance:40,position:new T.Vector3(0,1,0)}
 const lid=new T.Mesh(new T.BoxGeometry(6,.5,6))
 lid.position.y=8
 const exterior={...hearth,position:new T.Vector3(4,1,0)}
 const below={...hearth,position:new T.Vector3(6,-3,0)}
 fireShelter([hearth,exterior,below],[lid],y=>y<0)
 assert.deepEqual([hearth.sheltered,exterior.sheltered,below.sheltered],[true,false,true])
 for(const [source,n,gain,value] of [[hearth,0,1,2.13],[exterior,0,1,.33],[hearth,1,1,6.53],[hearth,0,0,0],[{...hearth,strength:0},0,1,0]]){
  fireLamp(lamp,source,n,gain)
  assert.ok(Math.abs(lamp.intensity-value)<1e-6)
 }
 lid.geometry.dispose();lid.material.dispose()
 console.log('PASS warm daylight and fire attenuation, 20/40 ranges, wick and customized defaults')
}

{
 const T=await import('./three.module.js')
 const {shadowCache}=await import('./shadow-cache.mjs')
 const scene=new T.Scene(),sun=new T.DirectionalLight(),lamps=new T.Group(),fire=new T.PointLight()
 const leaf=new T.Group(),wall=new T.Group(),pawn=new T.Group()
 const doors=new Map([['leaf',leaf]]),pawns=new Map([['pawn',pawn]])
 lamps.add(fire);wall.add(leaf);scene.add(wall,pawn,sun,lamps)
 const lights=[sun,fire]
 for(const l of lights){l.castShadow=true;l.shadow.map=new T.WebGLRenderTarget(16,16)}
 let current=null,copies=0
 const gl={getParameter:()=>current,bindFramebuffer(){},blitFramebuffer(){copies++}}
 const sm={enabled:true,type:T.PCFShadowMap}
 const renderer={getContext:()=>gl,domElement:{addEventListener(){}},shadowMap:sm,
  getRenderTarget:()=>current,setRenderTarget(t){current=t},
  render(pass){
   if(pass.children.includes(wall)){
    assert.equal(wall.visible&&leaf.visible,false);assert.equal(pawn.visible,false)
    for(const l of lights)l.shadow.map??=new T.WebGLRenderTarget(16,16)
   }else{
    assert.equal(pass.children.includes(leaf),wall.visible)
    assert.ok(pass.children.includes(pawn))
    for(const l of lights)if(l.shadow.autoUpdate||l.shadow.needsUpdate)for(let i=0;i<l.shadow.getViewportCount();i++){
     pass.children.find(m=>m.isMesh).onBeforeShadow(renderer,null,null,l.shadow.camera)
    }
   }
   for(const l of lights)l.shadow.needsUpdate=false
   sm.needsUpdate=false
  }}
 const cache=shadowCache(renderer,sun)
 function draw(){sm.needsUpdate=true;cache.mark(true);cache.draw(scene,null,pawns,doors,lamps)}
 draw()
 for(let i=1;i<=10;i++){leaf.rotation.y=i*.15;draw()}
 assert.equal(copies,22);assert.equal(cache.stats.bakes,1)
 assert.equal(leaf.visible,true);assert.equal(pawn.visible,true)
 wall.visible=false;cache.mark(false);draw()
 assert.equal(copies,24);assert.equal(cache.stats.bakes,2);assert.equal(current,null)
 fire.distance=12;fire.shadow.autoUpdate=false
 const prop=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
 prop.castShadow=true;pawn.add(prop)
 function expectRefresh(x,refresh){
  const prior=copies
  pawn.position.x=x
  draw();assert.equal(copies-prior,refresh?2:1,'lamp at '+x)
 }
 expectRefresh(40,true)
 expectRefresh(30,false)
 expectRefresh(10,true)
 expectRefresh(10,false)
 expectRefresh(11,true)
 expectRefresh(25,true)
 expectRefresh(30,false)
 expectRefresh(2,true)
 prop.visible=false;expectRefresh(2,true)
 expectRefresh(2,false)
 prop.visible=true;prop.customDistanceMaterial=new T.MeshDistanceMaterial()
 expectRefresh(2,true);expectRefresh(2,true)
 pawn.remove(prop);expectRefresh(2,true);expectRefresh(2,false)
 fire.position.z=1;expectRefresh(2,true)
 cache.clear()
 console.log('PASS moving door and pawn shadows, static refresh, single atlas restore, hidden parent')
}

{
 const {legacyName,coreName,zoneColor,fitLegacy}=await import('./legacy.mjs')
 const {footprint}=await import('./navigation.mjs')
 const {catalog}=await import('./core-index.mjs')
 const {sources}=await import('./prop-light.mjs')
 const T=await import('./three.module.js')
 for(const asset of ['Table','Chair','Bed','Chest','Shelf','Torch','Round pillar','Square pillar']){
  for(const scale of [.5,1,1.7])for(const heading of [0,.69,Math.PI])for(const roll of [0,30,90,120,180]){
   if((asset==='Torch'||asset.endsWith('pillar'))&&roll)continue
   const f={asset,id:'fixture',mount:{scale,heading,center:{x:3,y:2,z:4}},roll,tint:0xef5511}
   if(asset.endsWith('pillar'))f.height=13
   const model=coreName(f),spec=catalog.get(model)
   assert.ok(spec&&model!==asset)
   const next={...f,asset:model,legacyAsset:asset}
   assert.equal(legacyName(next),asset)
   assert.equal(legacyName({asset:model}),null)
   assert.equal(legacyName({...next,legacyAsset:'unrelated'}),null)
   assert.deepEqual(footprint(f),footprint(next))
   assert.deepEqual(sources(f),sources(next))
   assert.ok(spec.channels.some(c=>zoneColor(next,c.id)===f.tint))
   const root=new T.Group(),part=new T.Group()
   root.position.set(3,2,-4);root.rotation.y=heading;root.scale.setScalar(scale/.3048);root.add(part)
   fitLegacy(root,part,next,spec,footprint(next))
   root.updateMatrixWorld()
   if(asset==='Torch'){
    const pos=new T.Vector3(...spec.fire[0].position).applyMatrix4(part.matrixWorld)
    const [s]=sources(f)
    assert.ok(pos.distanceTo(new T.Vector3(s.point.x,s.point.y,-s.point.z))<1e-6)
   }else{
    const [w,h,d]=spec.physicalSizeFeetXYZ.map(n=>n*.3048)
    const box=new T.Box3(new T.Vector3(-w/2,0,-d/2),new T.Vector3(w/2,h,d/2)).applyMatrix4(part.matrixWorld)
    assert.ok(Math.abs(box.min.y-2)<1e-6)
    assert.ok(Math.abs(box.max.y-2-(f.height??footprint(f).h*scale))<1e-6)
   }
  }
 }
 console.log('PASS eight legacy aliases, per-prop tints, rolls, scale, collision footprints and torch anchors')
}

{
 const {setGhost,isGhost,installGhost}=await import('./ghost.mjs')
 const id='kars-3d-support',hooks={},scene={tokens:new Map()},actor={}
 class Token{
  get hasSight(){return true}
  get isVisible(){return true}
  _isVisionSource(){return true}
  _isLightSource(){return true}
  _canControl(){return true}
  _canDrag(){return true}
  setTarget(on){if(!on)game.user.targets.delete(this);return true}
  release(){this.controlled=false}
  stopAnimation(){}
  initializeSources(){this.vision=this._isVisionSource()}
 }
 class Combatant{get visible(){return true}}
 globalThis.CONFIG={Token:{objectClass:Token},Combatant:{documentClass:Combatant}}
 globalThis.Hooks={on:(key,fn)=>hooks[key]=fn}
 globalThis.canvas={scene,ready:true}
 globalThis.game={user:{isGM:true,targets:new Set()}}
 class ForcedDeletion{}
 globalThis.foundry={data:{operators:{ForcedDeletion}},utils:{flattenObject:o=>o}}
 installGhost(()=>{})
 for(const hidden of [false,true]){
  const t=new Token(),other=new Token(),row=new Combatant()
  const doc=row.token=t.document={parent:scene,id:'A',object:t,hidden,actor,canUserModify:()=>true,
   flags:{[id]:{interrupt:{key:'pending'},miniature:{scale:2}}},light:{bright:35},sight:{enabled:true}}
  scene.tokens.set(doc.id,doc)
  other.document={actor,id:'B'}
  t.controlled=true;game.user.targets.add(t)
  let writes=0
  doc.update=async (data,options)=>{
   if(hooks.preUpdateToken(doc,data,options)===false)return false
   writes++
   const flags={}
   for(const [key,value] of Object.entries(data)){
    if(key==='hidden')continue
    const name=key.split('.').pop()
    flags[name]=value
    if(value instanceof ForcedDeletion)delete doc.flags[id][name]
    else doc.flags[id][name]=value
   }
   doc.hidden=data.hidden
   hooks.updateToken(doc,{flags:{[id]:flags}})
   return doc
  }
  game.user.isGM=false
  assert.equal(await setGhost(t,true),false)
  assert.equal(hooks.preUpdateToken(doc,{['flags.'+id+'.ghost']:true}),false)
  game.user.isGM=true
  assert.deepEqual(await Promise.all([setGhost(t,true),setGhost(t,true)]),[true,false])
  assert.ok(doc.hidden&&isGhost(t)&&isGhost(doc)&&row.visible&&!t.controlled&&!game.user.targets.has(t))
  assert.equal(doc.flags[id].interrupt,undefined)
  assert.equal(hooks.preMoveToken(doc),false)
  assert.equal(hooks.preUpdateToken(doc,{hidden:false}),false)
  game.user.isGM=false
  assert.ok(!row.visible&&!t.isVisible&&!t.vision&&!t.hasSight&&!t._isLightSource()&&!t._canControl()&&!t._canDrag()&&!t.setTarget(true))
  assert.ok(other.hasSight&&other.isVisible&&other._canControl()&&!isGhost(other))
  assert.equal(await setGhost(t,false),false)
  game.user.isGM=true
  assert.ok(await setGhost(doc,false))
  assert.equal(doc.hidden,hidden)
  assert.equal(writes,2)
  assert.ok(!isGhost(doc)&&t.vision&&t.hasSight&&t._canControl()&&row.visible)
  assert.deepEqual(doc.flags[id],{miniature:{scale:2}})
  assert.ok(doc.sight.enabled&&doc.light.bright===35)
  scene.tokens.clear()
  assert.equal(await setGhost(t,true),false)
 }
 console.log('PASS GM ghost and restore, sight, targeting, prior hidden, linked sibling and stale writes')
}

{
 const {installBaseShape,baseShape}=await import('./base-choice.mjs')
 const originalGame=globalThis.game,originalHooks=globalThis.Hooks
 let descriptor,ready,count=0
 try{
  globalThis.Hooks={once:(event,f)=>{assert.equal(event,'ready');ready=f}}
  globalThis.game={settings:{register:(id,key,o)=>{assert.equal(key,'tokenBase');descriptor=o},get:()=> 'hex'}}
  installBaseShape('kars-3d-support',()=>count++)
  assert.equal(descriptor.scope,'world')
  assert.equal(descriptor.default,'round')
  ready()
  assert.equal(baseShape(),'hex')
  assert.equal(baseShape('world'),'hex')
  descriptor.onChange('square')
  assert.equal(baseShape(),'square')
  assert.equal(baseShape('round'),'round')
  assert.equal(baseShape('unknown'),'square')
  descriptor.onChange('round')
  assert.equal(count,2)
  console.log('PASS world token base, ready, live change, override and fallback')
 }finally{globalThis.game=originalGame;globalThis.Hooks=originalHooks}
}

{
 const {draftBands,playElevations}=await import('./rooms.mjs')
 const objects=[{kind:'Foundation',y:5},{kind:'Foundation',y:5},{kind:'Wall',y:18}]
 const map={objects}
 assert.deepEqual(draftBands(map),[5])
 map.buildHierarchy={floors:[{id:'upper',y:15},{id:'lower',y:5}]}
 assert.deepEqual(draftBands(map),[5,15])
 assert.deepEqual(playElevations(map),[0])
 delete map.buildHierarchy
 objects.push({kind:'Floor',y:25},{kind:'Floor',y:15})
 assert.deepEqual(draftBands(map),[5,15,25])
 assert.deepEqual(playElevations(map),[0,15,25])
 objects.push({kind:'Floor',y:-10})
 assert.deepEqual(draftBands(map),[0,5,15,25])
 map.undergroundFloors=[{y:-10},{y:0},{y:13}]
 assert.deepEqual(draftBands(map),[0,13])
 console.log('PASS raised foundation Build bands, basement, explicit floors and unchanged Play')
}

{
 const T=await import('./three.module.js')
 const {selectionLayer}=await import('./build-selection.mjs')
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(50,1,.1,500)
 const geo=new T.BoxGeometry(),mat=new T.MeshStandardMaterial()
 const group=new T.Group(),parts=new T.InstancedMesh(geo,mat,2)
 scene.add(group);group.add(parts)
 parts.userData.hosts=['left','right']
 parts.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-5))
 parts.setMatrixAt(1,new T.Matrix4().makeTranslation(2,0,-5))
 const shared=['a','b','c'].map((id,i)=>{
  const m=new T.Mesh(geo,mat);m.userData.propHost=id;m.position.set(i,4,-6);group.add(m);return m
 })
 scene.updateMatrixWorld(true)
 const layer=selectionLayer(scene,cam,()=>[parts,...shared],()=>{})
 layer.select(['left','a','b','c']);layer.paint()
 const overlay=scene.children.at(-1)
 assert.equal(overlay.children.length,4)
 assert.equal(overlay.children[0].count,1)
 assert.equal(parts.count,2)
 assert.equal(mat.color.getHex(),0xffffff)
 const prev=[globalThis.innerWidth,globalThis.innerHeight]
 globalThis.innerWidth=globalThis.innerHeight=500
 assert.equal(layer.pick({clientX:250,clientY:250}),'left')
 group.userData.cutaway=true;layer.paint()
 assert.ok(overlay.children.every(m=>!m.visible))
 assert.equal(layer.pick({clientX:250,clientY:250}),null)
 ;[globalThis.innerWidth,globalThis.innerHeight]=prev
 layer.select([]);assert.equal(overlay.parent,null)
 console.log('PASS four highlighted meshes, shared finish, per-instance pick, cutaway and reset')
}

{
 const {roadField,roadMap,hoofField}=await import('./roads.mjs')
 const T=await import('./three.module.js')
 const line=(surface,x,y,X,Y,radius=2)=>({tool:'Road',surface,radius,points:[{x,y},{x:X,y:Y}]})
 const t={w:40,h:20,west:-12,south:14,layers:[line('dirt',-12,23,27,23),line('stone',10,14,10,34),line('gravel',-3,23,-3,34,1)]}
 const f=roadField(t)
 const pixel=(x,y,c)=>f.data[2*((y-t.south)*5*f.width+(x-t.west)*5)+c]
 assert.deepEqual([f.width,f.height],[200,100])
 for(let x=-9;x<24;x++)assert.equal(pixel(x,23,0),255)
 assert.equal(pixel(-12,23,0),255)
 for(const [x,y,X,Y] of [[-12,23,5,23],[28,24,10,24],[0,14,0,20],[0,34,0,24],[-12,23,0,31]]){
  const layer=line('dirt',x,y,X,Y)
  const before=structuredClone(layer)
  const a=roadField({...t,layers:[layer]})
  assert.deepEqual(layer,before)
  const i=Math.min(199,(x+12)*5),j=Math.min(99,(y-14)*5)
  assert.equal(a.data[2*(j*200+i)],255)
  if(Y===31)assert.equal(a.data[2*((j-9)*200+i)],255)
  layer.points.reverse()
  assert.deepEqual(roadField({...t,layers:[layer]}),a)
 }
 assert.ok(pixel(26,23,0)<pixel(25,23,0))
 assert.ok(pixel(12,25,0)>150) // extra wear cuts the inside corner
 const same=roadField({...t,layers:t.layers.map(l=>({...l,surface:'dirt'}))})
 assert.deepEqual(same,f)
 assert.ok(same.data[2*(55*f.width+120)]>150)
 const apart=roadField({...t,layers:[line('dirt',-12,21,27,21),line('gravel',-12,26,27,26)]})
 assert.equal(apart.data[2*(47*f.width+100)],0) // no bridge along parallel paths
 assert.equal(pixel(-3,23,0),255)
 assert.equal(pixel(10,23,0),255)
 assert.equal(pixel(-3,20,0),0)
 assert.ok(pixel(6,26,0)<pixel(6,25,0))
 assert.equal(pixel(6,27,0),0)
 assert.ok(pixel(6,25,0)>0&&pixel(6,25,0)<255)
 assert.deepEqual(roadField({...t,layers:t.layers.slice().reverse()}),f)
 assert.equal(roadField({...t,layers:[line(undefined,0,14,0,25),null]}),null)
 // Crossings carry surface detail but soften the wheel impressions.
 const single=roadField({...t,layers:[t.layers[0]]})
 assert.ok(single.data[2*(50*f.width+115)+1]>120) // same spot without crossing
 assert.ok(pixel(3,24,1)>150)
 assert.ok(pixel(11,24,1)<55)
 const reversed=t.layers.map(l=>({...l,points:l.points.slice().reverse()}))
 assert.deepEqual(roadField({...t,layers:[...reversed,...t.layers]}),f)
 const extension=roadField({...t,layers:[line('dirt',-12,23,0,23),line('dirt',0,23,28,23)]})
 assert.equal(extension.data[2*(50*f.width+60)+1],pixel(0,24,1))
 const lane=roadField({west:-80,south:-10,w:160,h:20,layers:[line('dirt',-80,0,80,0,5)]})
 const [left,right]=[30,54].map(start=>Array.from({length:lane.width},(_,i)=>
  Math.max(...Array.from({length:16},(_,j)=>lane.data[2*((start+j)*lane.width+i)+1]))))
 for(const side of [left,right]){
  assert.ok(side.filter(v=>v<40).length>lane.width*.2)
  assert.ok(side.filter(v=>v>155).length>lane.width*.2)
 }
 assert.ok(left.filter((v,i)=>Math.abs(v-right[i])>100).length>lane.width*.15)
 assert.equal(roadField({...t,w:600}).width,1536)
 const mat=new T.MeshStandardMaterial(),u=roadMap(t,mat)
 const hoof=hoofField(t)
 assert.ok(hoof.data.some(x=>x>0))
 assert.deepEqual(hoofField({...t,layers:[...reversed,...t.layers]}),hoof)
 assert.deepEqual(hoofField({...t,layers:reversed.reverse()}),hoof)
 assert.equal(hoofField({...t,w:2048}).width,1024)
 const edges=new Set()
 for(let x=0;x<60;x++)edges.add(pixel(x/5-12,25,0))
 assert.ok(edges.size>10)
 let disposed=false
 u.hoofMask.value.addEventListener('dispose',()=>{disposed=true})
 let n=0;u.roadMask.value.addEventListener('dispose',()=>n++)
 mat.dispose();assert.equal(n,1);assert.ok(disposed)
 console.log('PASS dirt-only road junctions, coverage order, feather, legacy terrain and texture disposal')
}

{
 const {manualTurn}=await import('./facing.mjs')
 const id='kars-3d-support',writes=[]
 const doc={rotation:30,_source:{x:5,y:10,rotation:30},flags:{[id]:{}},async update(change){
  await Promise.resolve()
  writes.push(change.rotation)
  this._source.rotation=this.rotation=change.rotation
  if(change.flags)this.flags=change.flags
 }}
 doc.flags[id].facing={...doc._source,yaw:Math.PI/2}
 await manualTurn(doc,undefined,1)
 assert.equal(doc.flags[id].facing,null)
 await Promise.all([-1,-1,-1].map(d=>manualTurn(doc,undefined,d)))
 assert.deepEqual(writes,[285,270,240])
 doc.flags[id].facing={...doc._source,attack:true,yaw:135*Math.PI/180}
 await manualTurn(doc,undefined,1)
 assert.equal(doc.rotation,240)
 assert.equal(doc.flags[id].facing,null)
 await manualTurn(doc,15.25*Math.PI/180,1)
 assert.equal(doc.rotation,359.75)
 console.log('PASS manual turns from visible and saved movement, attack, same native angle, queued clicks and wrap')
}

{
 const {publish}=await import('./scene.mjs')
 const old=globalThis.game
 try{
  const user={isGM:true,id:'gm'}
  globalThis.game={user,users:{activeGM:user}}
  for(const size of [1,2]){
   const data=landing()
   data.nativeLevels=true
   data.objects.push({...data.objects[0],id:'upper',y:12})
   let patch
   const sc={levels:{size},getFlag:()=>null,update:async changes=>{patch=changes}}
   await publish(sc,data,0)
   assert.ok(!('levels' in patch))
   assert.ok(!patch['flags.kars-3d-support.scene'].nativeLevels)
   assert.equal(data.nativeLevels,true)
  }
 }finally{if(old===undefined)delete globalThis.game;else globalThis.game=old}
 console.log('PASS stale draft cannot generate Foundry levels or rewrite an existing level list')
}

{
 const {meadowMesh}=await import('./meadow.mjs')
 const map={terrain:{w:36,h:36,west:-18,south:-18,surface:'grass',meadowSeed:15,samples:Array(37*37).fill(0)},fixtures:[],objects:[]}
 const seat=(id,x)=>({id,asset:'Spindle chair',mount:{scale:1,center:{x,y:0,z:0}}})
 const a=seat('a',0),b=seat('b',.5),c=seat('a',10)
 map.fixtures=[a,b]
 const mesh=meadowMesh(map,true)
 function visible(m){
  const data=m.geometry.attributes.position.array,xyz=[]
  for(let i=0;i<data.length;i+=9){
   const tri=data.subarray(i,i+9)
   if(tri.some(v=>v!==0))xyz.push(...tri)
  }
  return xyz
 }
 function check(fixtures){
  const rebuilt=meadowMesh({...map,fixtures})
  assert.deepEqual(visible(mesh),visible(rebuilt))
  rebuilt.geometry.dispose();rebuilt.material.dispose()
 }
 check([a,b])
 mesh.patchProps([a],[c]);check([b,c])
 mesh.patchProps([b],[]);check([c])
 mesh.patchProps([c],[]);check([])
 mesh.patchProps([],[a,b]);check([a,b])
 mesh.geometry.dispose();mesh.material.dispose()
 console.log('PASS incremental overlapping grass exclusions match Play after move, remove and restore')
}

{
 const {draftCasters,lampCapacity}=await import('./light-pool.mjs')
 const lamps=Array.from({length:2},()=>({userData:{},shadow:{needsUpdate:true}}))
 const sources=Array.from({length:lampCapacity},(_,i)=>({blaze:i>0}))
 draftCasters([],lamps)
 assert.ok(lamps.every(l=>l.userData.idle&&!l.shadow.needsUpdate))
 assert.ok(draftCasters(sources,lamps))
 assert.deepEqual(sources.slice(0,4).map(s=>s.fixedLamp),[null,...lamps,null])
 assert.equal(draftCasters(sources,lamps),false)
 draftCasters([...sources,{}],lamps)
 assert.ok(sources.every(s=>!s.fixedLamp))
 assert.ok(draftCasters(sources,lamps))
 assert.equal(sources[1].fixedLamp,lamps[0])
 assert.equal(sources[2].fixedLamp,lamps[1])
 console.log('PASS draft shadow slots recover after deleting an over-cap light')
}

{
 const {movementBody}=await import('./scene.mjs')
 const {railRuns}=await import('./rails.js')
 const shape=cylinder(0),medium=movementBody(shape,{},'pf2e')
 assert.equal(shape.radius,2.5)
 assert.equal(medium.radius,1.5)
 assert.equal(movementBody(shape,{actor:{size:'sm'}},'pf2e').radius,1)
 const map=landing()
 const stops=Array.from({length:12},(_,i)=>p(i-5.5,(i+1)/2))
 const stairs={path:[p(-6),p(6,6)],stops,cuts:[],slab:'deck'}
 const flight={id:'flight',kind:'Stairs',width:5,y:0,rise:6,stairs}
 const deck={kind:'Floor',closed:true,id:'deck',y:6,points:[{x:6,y:-2.5},{x:6,y:12},{x:20,y:12},{x:20,y:-2.5}]}
 const wall={kind:'Wall',points:[{x:-20,y:-2.5},{x:20,y:-2.5}],y:0,rise:14,openings:[]}
 map.objects.push(deck,flight,wall)
 const rim={id:'rim',asset:'Railing',scale:1,host:'deck',rail:{side:1,gaps:[],nodes:[0,14.5]}}
 map.fixtures.push(rim,{...rim,id:'side',host:'flight',rail:{side:1,gaps:[],nodes:[0,12]}})
 const g=geometry(map),from=p(-13,0,1),to=p(14,6,1)
 assert.ok(g.plan(from,to,medium.radius)&&g.plan(to,from,medium.radius))
 assert.equal(g.plan(from,to,medium.radius,5,[{...medium,...p(0,3)}]),null)
 assert.equal(g.plan(from,to,3),null)
 assert.ok(g.walk(p(),p(),1.5,5,[{...medium,x:3}]))
 assert.ok(!g.walk(p(),p(),1.5,5,[{...medium,x:2.9}]))
 const runs=()=>[...railRuns(map.objects,rim)]
 assert.ok(runs().length&&runs().every(s=>s.p.z>=2.5&&s.q.z>=2.5))
 deck.y=12
 assert.ok(runs().some(s=>s.p.z<0&&s.q.z>0))
 deck.y=6
 rim.rail.gaps=[0]
 assert.equal(runs().length,0)
 rim.rail.gaps=[]
 const cut={...deck,id:'cut',kind:'FloorCut',floorOwner:'deck'}
 map.objects.push(cut);rim.rail.guide='cut'
 assert.ok(runs().length&&runs().every(s=>s.p.z>=2.5&&s.q.z>=2.5))
 console.log('PASS base spacing, guarded wall-side stair ascent and descent, rim, cut, separate floor and blockers')
}

{
 const {chimney}=await import('./chimney.mjs')
 const T=await import('./three.module.js')
 const {fireShelter,lampFloors}=await import('./daylight.mjs')
 const root=new T.Group()
 root.scale.setScalar(1.3/.3048);root.position.y=5
 const stack=chimney({asset:'Open hearth',chimney:{height:20}},root,false)
 for(const y of [15,25,15,Infinity]){
  assert.equal(stack.cut(y),!Number.isFinite(y))
  stack.body.geometry.computeBoundingBox()
  const top=stack.body.geometry.boundingBox.max.y*1.3+5+3.68*1.3
  assert.ok(Math.abs(top-Math.min(y,5+23.68*1.3))<.001)
 }
 stack.cut(8);assert.equal(stack.body.visible,false);stack.dispose()
 const deck=new T.Mesh(new T.BoxGeometry(6,.5,6))
 deck.position.y=9.75;Object.assign(deck.userData,{slab:'upper',y:10})
 const lamps=[[0,3],[0,12],[4,3]].map(([x,y])=>({position:new T.Vector3(x,y,0)}))
 fireShelter(lamps,[deck],()=>false)
 assert.equal(lamps[0].high,9.998);assert.equal(lamps[1].low,9.998);assert.ok(lamps[2].high>12)
 const ordered=lampFloors(lamps.map((s,i)=>({userData:s,castShadow:i===1})))
 assert.ok(Math.abs(ordered[0]-9.998)<.001&&Math.abs(ordered[3]-9.998)<.001)
 console.log('PASS scaled chimney cut and restore, solid light boundaries and shadow-first lamp order')
}

{
 const {bounded,download}=await import('./transfer.mjs')
 const before=globalThis.fetch
 try{
  let count=0
  globalThis.fetch=async(url,options)=>{
   assert.equal(options.redirect,'error')
   assert.equal(options.mode,'same-origin')
   return ++count===1?new Response(null,{status:503}):new Response('ok')
  }
  const read=limit=>bounded((signal,touch)=>download('test',signal,touch,limit))
  assert.equal(await (await read(2)).text(),'ok')
  assert.equal(count,2)
  await assert.rejects(read(1),RangeError)
  assert.equal(count,3)
  globalThis.fetch=async()=>{count++;return new Response(null,{status:404})}
  await assert.rejects(read(2),/404/)
  assert.equal(count,4)
 }finally{globalThis.fetch=before}
 console.log('PASS temporary failure retry, size ceiling and missing asset handling')
}

{
 const {sceneProgress}=await import('./loading.mjs')
 const values=[],removed=[]
 const bar={update:({pct})=>values.push(pct)}
 const notifications={info:(label,options)=>{assert.equal(options.progress,true);return bar},remove:b=>removed.push(b)}
 const load=sceneProgress(notifications)
 load.watch(()=>({total:4,pending:2}))
 load.finish();load.cancel()
 assert.deepEqual(values,[0,.49,1])
 const stopped=sceneProgress(notifications)
 stopped.cancel();stopped.finish()
 assert.deepEqual(removed,[bar])
 sceneProgress({}).finish()
 console.log('PASS native progress, cancellation and missing notification UI')
}
{
 const {leavesFor,applyDoors}=await import('./door-state.mjs')
 const pair=[0,1].map(i=>({double:true,id:'leaf'+i,opening:'front',open:!!i}))
 const single={id:'back',open:false}
 const scene={doors:[...pair,single]}
 assert.deepEqual(leavesFor(scene,pair[1]),pair)
 applyDoors({},scene)
 assert.deepEqual(scene.doors.map(d=>d.open),[true,true,false])
 assert.deepEqual(leavesFor(scene,single),[single])
 console.log('PASS old half-open double doors, independent single doors')
}

{
 const {crownLine}=await import('./tree-size.mjs')
 assert.equal(crownLine({baseFeet:18},1,4),-Infinity)
 assert.equal(crownLine({baseFeet:32},1,80),-Infinity)
 assert.equal(crownLine({baseFeet:50},.8,10),-Infinity)
 assert.equal(crownLine({baseFeet:50},1,10),35)
 assert.equal(crownLine({baseFeet:28},2,-3),25)
 assert.equal(crownLine(null,1,10),-Infinity)
 console.log('PASS tree canopy height relative to scale and terrain')
}

{
 const {prepare,applyDoors,backing}=await import('./door-state.mjs')
 const room=(id,z)=>({id,group:id,y:0,top:9,points:[{x:-6,y:z},{x:6,y:z},{x:6,y:z+8},{x:-6,y:z+8}]})
 const map={revision:3,rooms:[room('a',-8),room('b',0)],portals:[{opening:'pair',from:'a',to:'b'}],
  doors:[-4,4].map(x=>({id:String(x),double:true,opening:'pair',open:false,height:8,
   hinge:{x,y:0,z:0},closed:{x:0,y:0,z:0},swung:{x,y:0,z:4}}))}
 const walls=[]
 const scene={id:'sample',getFlag:()=>map,walls,createEmbeddedDocuments:async(type,items)=>walls.push(...items)}
 prepare(scene,()=>true,()=>{throw Error('unexpected write')})
 await Promise.resolve()
 assert.equal(walls.length,1)
 walls.size=1
 assert.equal(backing(scene,map.doors[1]),walls[0])
 walls[0].ds=1
 assert.deepEqual(applyDoors(scene,structuredClone(map)).doors.map(d=>d.open),[true,true])
 map.doors[1].locked=true
 assert.equal(backing(scene,map.doors[0]),undefined)
 assert.deepEqual(applyDoors(scene,structuredClone(map)).doors.map(d=>d.open),[false,false])
 console.log('PASS one native backing wall and lock protection across both leaves')
}

{
 const {modelFor,valid,canEdit,mayChoose,installGuards}=await import('./forms.mjs')
 const id='kars-3d-support',base={asset:'assets/base.glb',texture:'assets/a.png',showBase:false,scale:1.3,offsetX:1}
 const actor={isOwner:true,hitPoints:{value:5,max:10,temp:50},hasCondition:key=>key==='prone',itemTypes:{effect:[]}}
 const hp={id:'hp',asset:'assets/low.glb',trigger:'hp',threshold:50,hpMode:'percent',scale:2}
 const condition={id:'condition',asset:'assets/down.glb',trigger:'condition',condition:'prone'}
 const effect={id:'effect',asset:'assets/wolf.glb',trigger:'effect',effect:'Compendium.Test.Wolf'}
 const manual={id:'pick',name:'Other',asset:'assets/manual.glb',trigger:'dropdown',offsetX:0}
 const flags={miniature:base,modelRules:[effect,hp,manual,condition],modelChoice:'pick'}
 const scene={tokens:new Map()}
 const doc={id:'one',parent:scene,actor,isOwner:true,object:{isVisible:true},canUserModify:()=>true,flags:{[id]:flags}}
 scene.tokens.set(doc.id,doc)
 const model=()=>modelFor(doc)
 assert.equal(model().asset,manual.asset)
 assert.equal(model().offsetX,0)
 actor.hitPoints.value=4
 assert.equal(model().asset,hp.asset)
 assert.equal(model().offsetX,1)
 const item={uuid:'copy',sourceId:effect.effect,name:'Renamed'}
 actor.itemTypes.effect.push(item)
 assert.equal(model().asset,effect.asset)
 assert.equal(model().scale,1.3)
 item.isExpired=true
 assert.equal(model().asset,hp.asset)
 hp.hpMode='fixed';hp.threshold=4
 assert.equal(model().asset,manual.asset)
 flags.modelChoice=''
 assert.equal(model().asset,condition.asset)
 actor.hasCondition=()=>false
 assert.equal(model().asset,base.asset)
 assert.equal(model().texture,base.texture)
 assert.equal(model().showBase,false)
 assert.ok(!valid({...manual,asset:'https://example.com/m.glb'})&&!valid({...manual,asset:'assets/../m.glb'}))
 const old={canvas:globalThis.canvas,game:globalThis.game,Hooks:globalThis.Hooks,foundry:globalThis.foundry}
 const hooks={}
 globalThis.canvas={ready:true,scene}
 globalThis.game={user:{role:1,can:()=>true}}
 globalThis.Hooks={on:(key,fn)=>hooks[key]=fn}
 globalThis.foundry={utils:{flattenObject:o=>o}}
 installGuards()
 assert.ok(!canEdit(game.user,doc)&&mayChoose(doc,'pick')&&!mayChoose(doc,'hp'))
 assert.equal(hooks.preUpdateToken(doc,{['flags.'+id+'.modelRules']:[]}),false)
 assert.equal(hooks.preUpdateActor(actor,{['prototypeToken.flags.'+id+'.modelRules']:[]}),false)
 assert.equal(hooks.preUpdateToken(doc,{['flags.'+id+'.modelChoice']:'pick'}),undefined)
 game.user.role=2
 assert.ok(canEdit(game.user,doc))
 doc.hidden=true
 assert.ok(!mayChoose(doc,'pick'))
 doc.hidden=false;flags.ghost=true
 assert.ok(!mayChoose(doc,'pick'))
 delete flags.ghost;scene.tokens.clear()
 assert.ok(!mayChoose(doc,'pick'))
 Object.assign(globalThis,old)
 console.log('PASS dynamic GLBs, ordered dropdown, stable effects, HP, base, per-placement and owner guards')
}

{
 const {propInstance}=await import('./prop-zones.mjs')
 const T=await import('./three.module.js')
 const mat=new T.MeshStandardMaterial({map:new T.Texture()})
 mat.name='oak'
 const template=new T.Mesh(new T.BoxGeometry(),mat)
 const make=()=>propInstance(T,template,{channels:[{id:'oak'}]})
 const preview=make(),placed=make(),held=[]
 let freed=0
 for(const obj of [preview,placed])obj.object.material.addEventListener('dispose',()=>freed++)
 new T.Group().add(preview.object)
 preview.dispose(m=>held.push(m))
 preview.dispose()
 assert.equal(preview.object.parent,null)
 assert.equal(held.length,1)
 assert.equal(held[0],preview.object.material)
 assert.equal(freed,0)
 placed.dispose()
 assert.equal(freed,1)
 held[0].dispose()
 assert.equal(freed,2)
 console.log('PASS preview material retention, detachment and separate placed material cleanup')
}

{
 const {paintField,paintMap}=await import('./paint.mjs')
 const {meadowMesh}=await import('./meadow.mjs')
 const t={west:-10,south:2,w:20,h:20,meadowSeed:1337,layers:[]}
 const m={terrain:t,objects:[],fixtures:[]}
 const line={tool:'Paint',surface:'earth',radius:4,hardness:.5,opacity:.5,points:[{x:-5,y:12},{x:5,y:12},{x:-5,y:12}]}
 assert.equal(paintField(t),null)
 t.layers=[line]
 const f=paintField(t)
 assert.equal(f.grass(0,12),1-128/255)
 assert.ok(f.grass(0,15)>.5&&f.grass(0,15)<1)
 assert.equal(f.grass(0,17),1)
 const dab={...line,points:[{x:0,y:12}],radius:20,opacity:1,hardness:1}
 t.layers.push(dab)
 assert.equal(meadowMesh(m),null)
 t.layers.push({...dab,surface:'erase'})
 assert.ok(meadowMesh(m))
 t.surface='earth'
 assert.equal(meadowMesh(m),null)
 t.layers.push({...dab,surface:'grass'})
 assert.ok(meadowMesh(m))
 const handlers=[],mask=paintMap(t,f,{addEventListener:(name,fn)=>handlers.push(fn)})
 let disposed=0
 for(const tex of [mask.soilMask.value,mask.shaleMask.value])tex.addEventListener('dispose',()=>disposed++)
 handlers.forEach(fn=>fn())
 assert.equal(disposed,2)
 console.log('PASS ground paint overlap, falloff, erase, meadow on both bases and texture cleanup')
}

{
 const {meadowMesh}=await import('./meadow.mjs')
 const t={west:-20,south:-20,w:40,h:40,meadowSeed:123,surface:'grass',layers:[]}
 const m={terrain:t,objects:[],fixtures:[]}
 function vertices(map){
  const mesh=meadowMesh(map,true)
  const positions=mesh.geometry.attributes.position.array
  mesh.geometry.dispose();mesh.material.dispose()
  return positions
 }
 const before=vertices(m)
 const line={tool:'Paint',surface:'shale',radius:6,opacity:1,hardness:1,points:[{x:0,y:-20},{x:0,y:20}]}
 t.layers.push(line)
 const after=vertices(m)
 assert.ok(after.length>0&&after.length<before.length)
 for(let i=0;i<after.length;i+=3)assert.ok(Math.abs(after[i])>4)
 assert.deepEqual(vertices(JSON.parse(JSON.stringify(m))),after)
 t.layers.push({...line,surface:'erase'})
 assert.deepEqual(vertices(JSON.parse(JSON.stringify(m))),before)
 console.log('PASS meadow paint exclusion, serialized reload, full erase',before.length/3,after.length/3)
}

{
 const {paintField,soils}=await import('./paint.mjs')
 const t={west:-40,south:-40,w:80,h:80,layers:[]},cache={}
 function verify(){
  const actual=paintField(t,cache),expected=paintField(t)
  assert.deepEqual(actual?.rgba,expected?.rgba)
  assert.deepEqual(actual?.shale,expected?.shale)
  return actual?.rgba
 }
 let first
 for(let i=0;i<24;i++){
  t.layers.push({tool:'Paint',surface:[...soils,'erase'][i%6],radius:i===0?80:6,opacity:.63,points:[{x:-30+i,y:15},{x:27,y:i-12}]})
  const next=verify()
  first??=next
  assert.equal(first,next)
 }
 t.layers.pop();verify()
 t.layers.reverse();verify()
 t.layers[2].points[0].x=2;verify()
 t.west++;verify()
 t.layers=[];verify()
 console.log('PASS incremental paint, wide strokes, undo, reorder, changed prefix, shift and clear')
}
{
 const T=await import('./three.module.js'),{indexTerrain}=await import('./terrain-index.mjs')
 const g=new T.PlaneGeometry(70,40,70,40).rotateX(-Math.PI/2).toNonIndexed()
 const pos=g.attributes.position
 for(let i=0;i<pos.count;i++)pos.setY(i,Math.sin(pos.getX(i))*Math.cos(pos.getZ(i)))
 const mesh=new T.Mesh(g),indexed=new T.Mesh(g)
 indexTerrain(indexed)
 for(let i=0;i<120;i++){
  g.setDrawRange(i%2?600:0,i%2?10944:Infinity)
  const ray=new T.Raycaster(new T.Vector3(i*17%80-40,12,i*13%48-24),new T.Vector3(.17,-1,.12).normalize())
  const hits=m=>ray.intersectObject(m,false).map(h=>[h.faceIndex,h.distance])
  assert.deepEqual(hits(indexed),hits(mesh))
  assert.equal(g.drawRange.start,i%2?600:0)
 }
 console.log('PASS 120 indexed vs native raised terrain rays including partial draw ranges')
}

{
 const T=await import('./three.module.js'),{indexTerrain,terrainPatch}=await import('./terrain-index.mjs')
 const {sectors}=await import('./sectors.mjs')
 const height=(x,z)=>.12*x+.05*z+.2*Math.sin(.5*x)
 const samples=Array.from({length:41*41},(_,i)=>height(i%41-20,Math.floor(i/41)-20))
 const terrain={west:-20,south:-20,w:40,h:40,samples}
 const geo=geometry({terrain,objects:[],doors:[],fixtures:[]})
 const g=new T.PlaneGeometry(40,40,40,40).rotateX(-Math.PI/2).toNonIndexed()
 const pos=g.attributes.position
 for(let i=0;i<pos.count;i++)pos.setY(i,height(pos.getX(i),-pos.getZ(i)))
 const mesh=new T.Mesh(g)
 indexTerrain(mesh)
 const patch=terrainPatch(mesh,2,-1,16,16)
 assert.ok(patch.attributes.position.count<pos.count/2)
 const surface=new T.Mesh(patch)
 for(let i=0;i<96;i++){
  const theta=2*Math.PI*i/96,x=2+7.96*Math.cos(theta),z=-1+7.96*Math.sin(theta)
  const ray=new T.Raycaster(new T.Vector3(x,10,-z),new T.Vector3(0,-1,0))
  const [hit]=ray.intersectObject(surface,false)
  assert.ok(hit&&Math.abs(hit.point.y-geo.surface({x,z,y:0}))<1e-5)
  assert.ok(Math.abs(hit.uv.x-(x+6)/16)<1e-5&&Math.abs(hit.uv.y-(z+9)/16)<1e-5)
 }
 const body=x=>cylinder(x,height(x,0)),foe=body(0),ally=body(-7)
 const strips=sectors(foe,body(7),[ally],[foe,ally],10,1.5,geo,mesh).filter(s=>s.a===0)
 assert.equal(strips.length,1)
 assert.ok(strips[0].land&&strips[0].near===1.5&&strips[0].far>10.49)
 assert.ok(!geo.guideOnTerrain({...foe,y:12}))
 const square=n=>[[-n,-n],[n,-n],[n,n],[-n,n]].map(([x,y])=>({x,y}))
 for(const kind of ['Floor','Foundation']){
  const slab={kind,id:'slab',points:square(14),y:0}
  const cut={kind:'FloorCut',floorOwner:'slab',points:square(2),y:0}
  for(const offset of [0,.1,.5]){
   const land={...terrain,samples:samples.map((_,i)=>-.2*Math.abs(i%41-20)-offset)}
   const test=objects=>geometry({terrain:land,objects,doors:[],fixtures:[]}).guideOnTerrain(foe)
   assert.equal(test([slab]),false)
   assert.equal(test([slab,cut]),offset<.11)
  }
 }
 console.log('PASS terrain-following ring UVs, continuous flank mask, slab ties, openings and elevated tokens')
}

{
 const {sectors}=await import('./sectors.mjs')
 const flat={surface:()=>0,walk:()=>true,clear:()=>true}
 const pawn=(angle,r=7)=>cylinder(-r*Math.cos(angle),0,-r*Math.sin(angle))
 const foe=cylinder(0),mover=cylinder(7)
 const zone=(allies,geo=flat)=>sectors(foe,mover,allies,[foe,...allies],10,1.5,geo)
 const turn=2*Math.PI
 for(const angle of [0,.13,2.7,Math.PI,turn-.09]){
  const partner=pawn(angle),paths=zone([partner])
  const half=Math.asin(2.5/7)+Math.asin(2.5/(10.5-1e-6))
  const width=paths.reduce((sum,p)=>sum+p.b-p.a,0)
  assert.ok(Math.abs(width-2*half)<1e-7)
  for(const {a,b,near,far} of paths){
   assert.ok(near===1.5&&Math.abs(far-10.5)<.00001)
   for(const edge of [a,b])assert.ok(math.flankGeometry(pawn(edge,-far),partner,foe))
  }
 }
 const merged=zone([pawn(.2),pawn(-.2)])
 assert.ok(merged.every((s,i)=>!i||merged[i-1].b<=s.a+1e-9))
 const blocked=zone([pawn(0)],{...flat,clear:p=>p.x<6||p.x>8})
 const center=blocked.filter(s=>s.a===0)
 assert.ok(center.length===2&&center[0].far<6.2&&center[1].near>7.8)
 assert.deepEqual(zone([]),[])
 console.log('PASS straight flanking cones, wraparound, overlapping allies and blocked strips')
}

{
 const {paintField,paintMap,updatePaintMap}=await import('./paint.mjs')
 const dab=(surface,x)=>({tool:'Paint',surface,opacity:1,hardness:1,radius:2,points:[{x,y:5}]})
 const t={west:0,south:0,w:20,h:10,layers:[dab('earth',4)]},cache={}
 const map=paintMap(t,paintField(t,cache),{addEventListener(){}})
 const textures=[map.soilMask.value,map.shaleMask.value]
 function check(expected){
  const versions=textures.map(tex=>tex.version)
  updatePaintMap(map,paintField(t,cache))
  assert.deepEqual(textures.map((tex,i)=>tex.version-versions[i]),expected)
  const full=paintField(t)
  assert.deepEqual(textures[0].image.data,full.rgba)
  assert.deepEqual(textures[1].image.data,full.shale)
 }
 check([0,0])
 t.layers.push(dab('earth',4));check([0,0])
 t.layers.push(dab('shale',14));check([0,1])
 t.layers.push(dab('grass',4));check([1,0])
 t.layers.push(dab('earth',14));check([1,1])
 t.layers.pop();check([1,1])
 t.layers.pop();check([1,0])
 t.layers.pop();check([0,1])
 t.layers.pop();check([0,0])
 t.layers.push(dab('erase',4));check([1,0])
 console.log('PASS unchanged mask upload suppression, cross-material attenuation, erase and undo')
}

{
 const {meadowMesh}=await import('./meadow.mjs'),{paintField}=await import('./paint.mjs')
 const t={west:-16,south:-16,w:32,h:32,meadowSeed:734,layers:[]}
 const m={terrain:t,objects:[],fixtures:[]},cache={}
 for(const surface of ['grass','earth','shale','erase','heath','grass']){
  if(surface==='heath')m.objects.push({points:[{x:-10,y:0},{x:10,y:0}]})
  t.layers.push({tool:'Paint',surface,points:[{x:0,y:-12},{x:3,y:13}],radius:7,opacity:.8,hardness:.75})
  const field=paintField(t),a=meadowMesh(m,true,field),b=meadowMesh(m,true,field,cache)
  for(const k of ['position','normal','color'])assert.deepEqual(a.geometry.attributes[k].array,b.geometry.attributes[k].array)
  for(const mesh of [a,b]){mesh.geometry.dispose();mesh.material.dispose()}
 }
 console.log('PASS seeded grass cache on flat terrain, changed exclusion and repeated paint')
}

{
 const {environmentIndex,catalog,workerProps,modelURL}=await import('./environment.mjs')
 const {geometry}=await import('./navigation.mjs')
 const {plan}=await import('./prop-light.mjs')
 const first='kars-strahd-environments:object-'
 const item={label:'QA test stone',id:first+'stone',file:'objects/test.glb',physicalSizeFeetXYZ:[4,5,3],category:'test',mount:'ground',channels:[],collision:'footprint'}
 const objects=[item,{...item,file:'../escape.glb',id:first+'escape',label:'bad'},{...item,id:first+'other',label:'hidden',placeable:false},
  {...item,id:first+'core',label:'Spindle chair'},{...item,id:'kars-scene-editor:object-fake',label:'other'},{...item,label:'duplicate'}]
 const rows=environmentIndex({version:1,objects})
 assert.equal(rows.size,1)
 assert.equal(rows.get(item.id).url,'modules/kars-strahd-environments/objects/test.glb')
 assert.equal(modelURL(item),undefined)
 const center={x:0,y:0,z:0},f={id:'test',asset:item.id,mount:{center,heading:1,scale:1}}
 const map={terrain:{west:-10,south:-10,w:20,h:20},objects:[],doors:[],fixtures:[f]}
 assert.ok(geometry(map).walk(center,center,1,5))
 const light={id:'keep',flags:{'kars-3d-support':{propLight:{version:1,fixture:'test',anchor:'fire-0'}}}}
 assert.deepEqual(plan({lights:[light]},map,()=>{}).remove,[])
 workerProps([...rows.values()])
 assert.equal(geometry(map).walk(center,center,1,5),false)
 assert.equal(catalog.get(item.label),undefined)
 workerProps([])
 console.log('PASS optional prop validation, missing library lights, Core isolation and worker footprint')
}
{
 const profile=[{y:0,left:8,right:12},{y:6,left:6,right:14},{y:10,left:6,right:14}]
 const op={type:'breach',distance:10,width:8,height:10,breach:{id:'gap',seed:19,profile}}
 const wall={id:'wall',kind:'Wall',y:0,rise:10,points:[{x:-10,y:0},{x:10,y:0}],openings:[op]}
 const map={...landing(),objects:[wall],fixtures:[],doors:[],terrain:{w:40,h:40,west:-20,south:-20,surface:'grass'}}
 assert.deepEqual(validate(map),[])
 const g=geometry(map),a=p(0,0,-4),b=p(0,0,4)
 assert(g.walk(a,b,1.95,5))
 assert(!g.walk(a,b,2.1,5))
 assert(g.clear(p(3,5,-4),p(3,5,4),true))
 assert(!g.clear(p(3,1,-4),p(3,1,4),true))
 assert(!g.clear(p(-4,2,-.6),p(4,2,.6),true))
 assert(g.flight().free(p(0,6,-4),p(0,6,4),3.8,2,[]))
 assert(!g.flight().free(p(0,6,-4),p(0,0,4),3.8,2,[]))
 const raised=structuredClone(map)
 raised.objects[0].openings[0].breach.profile.splice(0,1,{y:0,left:10,right:10},{y:2,left:10,right:10})
 const sill=geometry(raised)
 assert(!sill.walk(a,b,.5,4))
 assert(!sill.clear(p(0,1,-4),p(0,1,4),true))
 assert(sill.clear(p(0,4,-4),p(0,4,4),true))
 assert(sill.flight().free(p(0,4,-4),p(0,4,4),1,2,[]))
 const reversed=structuredClone(wall)
 reversed.y=10;reversed.id='upper';reversed.points.reverse()
 reversed.openings[0].breach.profile=[{y:0,left:6,right:14},{y:6,left:10,right:10},{y:10,left:10,right:10}]
 const stack=geometry({...map,objects:[wall,reversed]})
 assert(stack.flight().free(p(0,8,-4),p(0,8,4),1,4,[]))
 assert(!stack.flight().free(p(0,8,-4),p(0,8,4),1,8,[]))
 assert(stack.clear(p(0,9,-4),p(0,11,4),true))
 assert(!stack.clear(p(0,17,-4),p(0,17,4),true))
 for(const bad of [{y:1,left:15,right:16},{y:1,left:11,right:9},{y:6,left:9,right:10}]){
  const invalid=structuredClone(map)
  invalid.objects[0].openings[0].breach.profile.splice(1,0,bad)
  assert(validate(invalid).includes('Invalid wall'))
 }
 console.log('PASS breach sight, depth, swept walking, flying, sill, reversed stack and invalid profiles')
}

{
 const {grille}=await import('./joinery.mjs')
 const T=await import('./three.module.js')
 for(const arch of [true,false])for(const double of [true,false]){
  const mesh=grille(5,10,arch,double)
  mesh.computeBoundingBox()
  assert(mesh.boundingBox.min.x>=-.5&&mesh.boundingBox.max.x<=.5)
  assert(mesh.boundingBox.min.y>=-.5&&mesh.boundingBox.max.y<=.5)
  assert(mesh.attributes.normal.array.every(Number.isFinite))
  const leaf=new T.Mesh(mesh,new T.MeshBasicMaterial())
  const openGap=x=>new T.Raycaster(new T.Vector3(x,-.19,3),new T.Vector3(0,0,-1)).intersectObject(leaf).length===0
  assert(Array.from({length:41},(_,i)=>openGap(i/50-.4)).some(Boolean))
  assert(!openGap(-.462))
  mesh.dispose();leaf.material.dispose()
 }
 const doors=[-5,5].map(z=>({id:String(z),double:true,opening:'ab',open:false,bars:true,height:10,
  hinge:p(10,0,z),closed:p(10),swung:p(15,0,z)}))
 const map={...landing(),objects:[],rooms:hall.rooms,doors,fixtures:[],portals:[aperture('a','b',10)],
  terrain:{w:60,h:60,west:-30,south:-30,surface:'grass'}}
 const g=geometry(map),start=p(4),end=p(16),eye=p(4,5),target=p(16,5)
 for(const [bars,open] of [[true,false],[true,true],[true,false],[false,false],[false,true]]){
  map.doors=doors.map(d=>({...d,bars,open}))
  g.doors(map.doors)
  assert.equal(g.walk(start,end,2.5,5),open)
  assert.equal(g.flight().free(eye,target,1,3,[]),open)
  assert.equal(g.clear(eye,target,true),bars||open)
  assert.equal(g.clear(eye,target,false),open)
  assert.equal(discover(map,observer,g.clear).has('b'),bars||open)
  const bundle=g.clear.bundle(cylinder(4),cylinder(16))
  const observation=math.observe(cylinder(4),cylinder(16),bundle,[])
  assert.equal(observation.visible,(bars||open)?25:0)
  assert.equal(observation.effect,open?25:0)
 }
 console.log('PASS iron grille gaps and posts, arched and flat, paired passage, light, discovery, sight and effect')
}

{
 const T=await import('./three.module.js')
 const {excavate}=await import('./cellar.mjs')
 const {cellarDecks}=await import('./rooms.mjs')
 const points=[{x:-4,y:-4},{x:4,y:-4},{x:4,y:4},{x:-4,y:4}]
 const map={...landing(),terrain:{west:-10,south:-10,w:20,h:20},fixtures:[],doors:[],
  undergroundFloors:[{y:-10,underground:true},{y:0,underground:false}],
  objects:[{id:'deck',kind:'Floor',points,y:0},{id:'cellar',kind:'Floor',points,y:-10},
  {id:'entry',kind:'Stairs',points:[points[0],points[1]],y:-10,stairs:{slab:'deck',steps:[],stops:[],cuts:[{west:-1,east:1,south:-1,north:1}]}}]}
 const g=geometry(map)
 assert.equal(g.surface(p(2,-10)), -10)
 assert.equal(g.surface(p(2,0)),0)
 assert.equal(g.surface(p(0,0)), -10)
 assert(g.walk(p(2,-10,-2),p(2,-10,2),.5,5))
 assert(!g.clear(p(2,-5),p(2,2),true))
 assert(g.clear(p(0,-5),p(0,2),true))
 const geom=new T.PlaneGeometry(20,20,4,4).rotateX(-Math.PI/2).toNonIndexed()
 geom.setAttribute('color',geom.attributes.position.clone())
 geom.setAttribute('karsSoil',new T.Uint8BufferAttribute(new Uint8Array(geom.attributes.position.count).fill(1),1))
 excavate(geom,cellarDecks(map))
 assert.equal(geom.attributes.position.count,geom.attributes.karsSoil.count)
 const mesh=new T.Mesh(geom,new T.MeshBasicMaterial())
 const hit=x=>new T.Raycaster(new T.Vector3(x,5,.75),new T.Vector3(0,-1,0)).intersectObject(mesh).length
 assert(!hit(0)&&!hit(3.99)&&hit(4.01)&&hit(-4.01))
 assert.equal(cellarDecks({...map,undergroundFloors:[]}).length,0)
 console.log('PASS cellar terrain aperture, floor isolation, walk, sight and edge picking')
}

{
 const points=[{x:-5,y:-12},{x:5,y:-12},{x:5,y:12},{x:-5,y:12}]
 const map={...landing(),terrain:{west:-20,south:-20,w:40,h:40},doors:[],fixtures:[],
  undergroundFloors:[{y:-10,underground:true},{y:0,underground:false}],
  rooms:[{id:'tunnel',group:'below',points,y:-10,top:0}],
  objects:[{kind:'Floor',id:'underground',y:-10,points}]}
 const g=geometry(map)
 assert.equal(g.surface(p(0,-10)), -10)
 assert.equal(g.surface(p(0,0)),0)
 assert(g.walk(p(0,-10,-8),p(0,-10,8),1.5,5))
 assert(g.walk(p(0,0,-8),p(0,0,8),1.5,5))
 assert(!g.clear(p(0,-5),p(0,4),true))
 assert(g.flight().free(p(0,-8,-5),p(0,-8,5),1,3,[]))
 assert(!g.flight().free(p(0,-8),p(0,4),1,3,[]))
 console.log('PASS tunnel below intact terrain, independent surface, ceiling and flight')
}

// Native local and broadcast preloads share a single 3D task. Use invalid
// local responses so these permission and retry checks never need a server.
{
 const {installPreload}=await import('./preload.mjs')
 const savedGame=globalThis.game,savedFetch=globalThis.fetch,savedUI=globalThis.ui
 const requested=[],native=[],bars=[]
 const map={version:1,revision:1,origin:{x:0,z:0},objects:[],fixtures:[],doors:[]}
 const token=(name,isOwner,hidden=false)=>({isOwner,hidden,flags:{'kars-3d-support':{miniature:{asset:'assets/'+name+'.glb'}}}})
 const target={getFlag:()=>map,grid:{isGridless:true},levels:new Map([['first',{}]]),
  tokens:[token('mine',true),token('mine',true),token('hidden',true,true),token('other',false)]}
 const scenes=new Map([['kars',target],['plain',{...target,getFlag:()=>null}]])
 const output=['native']
 scenes.preload=async function(...args){assert.equal(this,scenes);native.push(args);if(args[0]==='reject')throw Error('native error');return output}
 try{
  let enabled=true
  globalThis.game={user:{isGM:false},settings:{get:()=>enabled}}
  globalThis.ui={notifications:{info:()=>({update:({pct})=>bars.push(pct)})}}
  globalThis.fetch=async url=>{requested.push(url);return new Response('',{status:404})}
  installPreload(scenes);installPreload(scenes)
  assert.equal(await scenes.preload('plain'),output)
  await scenes.preload('kars',{level:'missing'})
  enabled=false;await scenes.preload('kars');enabled=true
  await assert.rejects(scenes.preload('reject'),/native error/)
  assert.equal(requested.length,0)
  const options={level:'first',broadcast:true}
  const both=await Promise.all([scenes.preload('kars',options),scenes.preload('kars')])
  assert.equal(native.length,6);assert.equal(native[4][1],options)
  assert.ok(both.every(x=>x===output))
  assert.equal(requested.length,1);assert.ok(requested[0].endsWith('assets/mine.glb'))
  assert.equal(bars.at(-1),1)
  game.user.isGM=true;await scenes.preload('kars')
  assert.equal(requested.length,4)
  assert.ok(requested.some(x=>x.endsWith('assets/hidden.glb')))
  assert.ok(requested.some(x=>x.endsWith('assets/other.glb')))
 }finally{globalThis.game=savedGame;globalThis.fetch=savedFetch;globalThis.ui=savedUI}
 console.log('PASS native preload forwarding, exclusions, retries and deduplication')
}

{
 const T=await import('./three.module.js')
 const {figureFinish,environmentShader,terrainMist}=await import('./grim.mjs')
 const shader=()=>({uniforms:{},fragmentShader:T.ShaderLib.standard.fragmentShader})
 const floor=shader()
 environmentShader(floor);terrainMist(floor)
 const focusDeclaration=src=>{
  assert.equal(src.split('uniform float grimFocus;').length,2)
  assert.equal(src.indexOf('grimFocus'),src.indexOf('uniform float grimFocus;')+'uniform float '.length)
 }
 focusDeclaration(floor.fragmentShader)
 const original=new T.MeshStandardMaterial({map:new T.Texture()})
 const coat=figureFinish(original)
 assert.notEqual(coat,original)
 assert.equal(figureFinish(original),coat)
 assert.equal(coat.map,original.map)
 assert.notEqual(original.onBeforeCompile,coat.onBeforeCompile)
 const ghost=original.clone(),basic=new T.MeshBasicMaterial()
 assert.equal(figureFinish(ghost,true),ghost)
 assert.equal(figureFinish(basic),basic)
 for(const m of [coat,ghost]){
  const s=shader()
  m.onBeforeCompile(s)
  for(const k of ['grimActive','grimFirst','grimCount','grimCuts','grimNight','grimFocus','weatherState','weatherMap','weatherFloors','weatherBounds','grimMist','grimTerrain']){
   assert.ok(s.uniforms[k])
   assert.equal(s.uniforms[k],floor.uniforms[k])
  }
  assert.equal(s.fragmentShader.split('bool grimCellar=').length,2)
  assert.equal(s.fragmentShader.split('#include <opaque_fragment>').length,2)
  assert.ok(s.fragmentShader.includes('if(grimActive){'))
  focusDeclaration(s.fragmentShader)
  const weather=src=>src.slice(src.indexOf('vec3 bankMist('),src.indexOf('return result;',src.indexOf('vec3 bankMist(')))
  assert.ok(weather(s.fragmentShader).includes('density*exposure*falloff*weatherState.x);'))
  assert.equal(weather(s.fragmentShader),weather(floor.fragmentShader))
  assert.ok(s.fragmentShader.indexOf('outgoingLight=bankMist')>s.fragmentShader.indexOf('*lift*shadow'))
  assert.ok(s.fragmentShader.includes('farDepth>42.&&weatherExposure>0.'))
 }
 console.log('PASS shared climate, independent pawn shader, texture reuse and owned ghost')
}
{
 const T=await import('./three.module.js')
 const {lampShader,projectLamps,geometryChanged,releaseLampAtlas}=await import('./area-light.mjs')
 const shader={uniforms:{},fragmentShader:''}
 lampShader(shader)
 const {karsLampDepth:depth,karsLampRows:rows,karsLampIndex:slots}=shader.uniforms
 const room=new T.Scene(),saved={},old=new T.MeshBasicMaterial()
 room.overrideMaterial=old
 let target=saved,draws=0
 const renderer={capabilities:{maxTextureSize:4096},shadowMap:{enabled:true},getRenderTarget:()=>target,setRenderTarget:t=>{target=t},
  render(s,cam){
   assert.equal(s,room);assert.notEqual(s.overrideMaterial,old)
   assert.equal(cam.layers.mask,1<<8);assert.equal(renderer.shadowMap.enabled,false)
   assert.equal(target.texture,depth.value)
   draws++
  }}
 const lights=Array.from({length:20},()=>new T.PointLight(0xffffff,0,16))
 const project=()=>projectLamps(renderer,room,lights,true)
 lights[18].castShadow=lights[19].castShadow=true
 lights[18].intensity=lights[19].intensity=3
 project()
 assert.equal(draws,0);assert.equal(depth.value,null)
 lights[0].intensity=1
 projectLamps(renderer,room,lights,false)
 assert.equal(draws,0)
 project()
 assert.equal(draws,6);assert.equal(slots.value[2],0);assert.equal(rows.value,1)
 assert.equal(target,saved);assert.equal(renderer.shadowMap.enabled,true);assert.equal(room.overrideMaterial,old)
 lights[0].intensity=2
 project();assert.equal(draws,6)
 lights[4].intensity=1
 project();assert.equal(draws,18);assert.equal(slots.value[6],1)
 lights[4].position.x=4
 project();assert.equal(draws,24)
 geometryChanged();project();assert.equal(draws,36)
 lights[18].castShadow=lights[19].castShadow=false
 project();assert.equal(draws,60);assert.equal(slots.value[19],3)
 // Even a full pool with hardware shadows off fits the texture limit.
 for(const l of lights)l.intensity=1
 project()
 assert.equal(rows.value,20)
 assert.ok(depth.value.image.height<=renderer.capabilities.maxTextureSize)
 assert.equal(slots.value[19],19)
 releaseLampAtlas()
 assert.equal(rows.value,0);assert.equal(depth.value,null)
 console.log('PASS Grim unshadowed lamps, six faces per source, packed Build slots, cached brightness and geometry invalidation')
}

{
 const {entryPrograms}=await import('./entry-programs.mjs')
 let linked=false,deleted=0,calls=0,contextLost=false,lose,reflected=0,depthCalls=0
 const twin={isMesh:true}
 const front={program:1,getUniforms(){assert.ok(linked);reflected++},isReady:()=>linked,destroy(){deleted++;this.program=undefined}}
 const back={...front,program:2},dispose=front.destroy
 const camera={layers:{}},mat={},mesh={isMesh:true,layers:{test:l=>l===camera.layers}}
 mesh.userData={preDepth:twin}
 const scene={traverseVisible:fn=>{fn(mesh);fn({...mesh,layers:{test:()=>false}})}}
 const gpu={flush(){},isContextLost:()=>contextLost}
 const renderer={
  domElement:{addEventListener(type,f){assert.equal(type,'webglcontextlost');lose=f}},
  getContext:()=>gpu,extensions:{has:k=>k==='KHR_parallel_shader_compile'},
  properties:{get:()=>({currentProgram:front,programs:new Map([[1,front],[2,back]])})},
  compile(batch,cam,target){
   assert.equal(cam,camera);assert.equal(target,scene)
   batch.traverse(m=>{if(m===twin)depthCalls++;else{assert.equal(m,mesh);calls++}})
   return [mat,mat]
  }
 }
 const queue=entryPrograms(renderer,scene,camera),ticket=()=>{}
 assert.equal(queue.pending(ticket,1),true)
 assert.equal(queue.pending(ticket,2),true)
 assert.equal(calls,1)
 assert.equal(depthCalls,1)
 assert.equal(reflected,0)
 queue.cancel()
 back.destroy()
 back.destroy()
 assert.equal(deleted,0)
 linked=true
 assert.equal(queue.pending(()=>{},2),false)
 assert.equal(reflected,2)
 assert.equal(front.destroy,dispose)
 await new Promise(r=>setTimeout(r,80))
 assert.equal(deleted,1)
 assert.equal(calls,2)
 linked=false
 assert.equal(queue.pending(ticket,3),true)
 front.destroy()
 contextLost=true
 lose()
 assert.equal(deleted,2)
 assert.equal(queue.pending(ticket,3),false)
 contextLost=false
 renderer.extensions.has=()=>false
 assert.equal(queue.pending(ticket,4),false)
 assert.equal(calls,3)
 console.log('PASS entry shader queue, visible materials, interrupted double-sided disposal, context loss and fallback')
}

{
 const {lampFloors,fireBowls}=await import('./daylight.mjs')
 const {shapeFire}=await import('./grim.mjs')
 const T=await import('./three.module.js')
 const lamps=[false,true,true,false].map(castShadow=>{
  const l=new T.PointLight(0xffb365,1,25)
  l.castShadow=castShadow
  return l
 })
 const source={beacon:true,strength:1,height:2.04,distance:40}
 shapeFire(lamps[0],source,0,1)
 shapeFire(lamps[2],source,1,1)
 lampFloors(lamps)
 assert.deepEqual(Array.from(fireBowls.slice(0,4)),[0,1,1,0])
 shapeFire(lamps[0],{...source,beacon:undefined},1,1)
 lamps.forEach(l=>l.castShadow=false)
 lampFloors(lamps)
 assert.deepEqual(Array.from(fireBowls.slice(0,4)),[0,0,1,0])
 console.log('PASS Grim brazier cone follows sorted and reassigned sources with and without shadows')
}

{
 const T=await import('./three.module.js')
 const {attachFire}=await import('./fire.mjs')
 const {chimney}=await import('./chimney.mjs')
 const {terrainMist,environmentShader,horizon,prepareClimate,atmosphere}=await import('./grim.mjs')
 const root=new T.Group(),scene=new T.Scene(),sky=new T.HemisphereLight(),sun=new T.DirectionalLight()
 const fire=attachFire(T,root,{fire:[{kind:'wick',height:.2,position:[0,1,0]}]})
 const stack=chimney({asset:'Open hearth',chimney:{height:9}},root,false)
 const surface={uniforms:{},fragmentShader:T.ShaderLib.standard.fragmentShader}
 environmentShader(surface);terrainMist(surface)
 const mistShader=surface.fragmentShader
 assert.equal(mistShader.split('float weatherExposure=0.').length,2)
 assert.ok(mistShader.indexOf('float weatherExposure=0.')<mistShader.indexOf('farDepth>42.&&weatherExposure>0.'))
 assert.ok(mistShader.includes('weatherExposure*weatherState.x'))
 for(const {mesh} of [fire,stack]){
  for(const key of ['grimActive','grimTerrain','grimFirst','grimCount','grimCuts']){
   assert.ok(surface.uniforms[key])
   assert.equal(mesh.material.uniforms[key],surface.uniforms[key])
  }
 }
 const t={west:-12,south:-8,w:36,h:41}
 const bounds=()=>fire.mesh.material.uniforms.grimTerrain.value.toArray()
 prepareClimate({undergroundFloors:[{y:-10,underground:true},{y:0,underground:false}]})
 atmosphere('grim',sky,sun,.4,40);horizon(t,Infinity,scene)
 assert.deepEqual(bounds(),[-12,-8,24,33])
 assert.equal(stack.mesh.material.uniforms.grimFirst.value,true)
 assert.equal(stack.mesh.material.uniforms.grimCount.value,1)
 horizon(t,0,scene)
 assert.deepEqual(bounds(),[0,0,0,0])
 horizon(undefined,Infinity,scene)
 assert.deepEqual(bounds(),[0,0,0,0])
 atmosphere('core',sky,sun,.4,40);horizon(t,Infinity,scene)
 assert.deepEqual(bounds(),[0,0,0,0])
 assert.equal(fire.mesh.material.uniforms.grimActive.value,false)
 prepareClimate({});fire.dispose();stack.dispose()
 console.log('PASS fire and smoke track terrain edges, floor limits, climate and Core reset')
}

{
 const {installDeparture}=await import('./departure.mjs')
 const pending=[],seen=[]
 const board={scene:{id:'start'},draw(scene,opts){
  assert.equal(this,board)
  let finish,fail
  const promise=new Promise((resolve,reject)=>{finish=resolve;fail=reject})
  pending.push({scene,opts,finish,fail,promise})
  return promise
 }}
 installDeparture(board,()=>false,current=>seen.push(current.scene?.id??null))
 const wrapper=board.draw
 installDeparture(board,()=>false,()=>seen.push('duplicate'))
 assert.equal(board.draw,wrapper)
 const opts={level:'b'},first=board.draw({id:'a'}),second=board.draw({id:'b'},opts)
 assert.equal(first,pending[0].promise)
 assert.equal(second,pending[1].promise)
 assert.equal(pending[1].opts,opts)
 board.scene=pending[0].scene;pending[0].finish(board)
 assert.equal(await first,board)
 assert.deepEqual(seen,[])
 board.scene=pending[1].scene;pending[1].fail(new Error('draw interrupted'))
 await assert.rejects(second,/draw interrupted/)
 assert.deepEqual(seen,['b'])
 const blank=board.draw(null)
 board.scene=null;pending[2].finish(board)
 assert.equal(await blank,board)
 assert.deepEqual(seen,['b',null])
 console.log('PASS only final native draw settles scene protection, including rejected and blank draws')
}

{
 const {meadowMesh}=await import('./meadow.mjs')
 const {pasture,growthAt}=await import('./growth.mjs')
 const field=pasture()
 for(let i=0;i<512;i+=17)for(let j=0;j<512;j+=13){
  assert.equal(growthAt(i+.5,j+.5),field[j*512+i]/255)
  assert.equal(growthAt(i-512.25,j+.75),growthAt(i-.25,j-511.25))
 }
 const t={west:-28,south:-6,w:40,h:32,surface:'grass',meadowSeed:734,layers:[]}
 const m={terrain:t,objects:[],fixtures:[]}
 const cache={}
 let original,last=0
 for(const d of [undefined,1.5,2,3,0,100]){
  t.meadowDensity=d
  const play=meadowMesh(m),draft=meadowMesh(m,true,undefined,cache)
  for(const k of ['position','color','normal'])assert.deepEqual(play.geometry.attributes[k].array,draft.geometry.attributes[k].array)
  const pos=play.geometry.attributes.position.array
  original??=pos
  assert.deepEqual(pos.subarray(0,original.length),original)
  if(!d||d>3)assert.equal(pos.length,original.length)
  else assert.ok(pos.length>last)
  last=pos.length
  for(const mesh of [play,draft]){mesh.geometry.dispose();mesh.material.dispose()}
 }
 console.log('PASS shared grass coordinates, stable additive scatter, density bounds and cached editor parity')
}

{
 // Same WebGL program is retained through successive Build palette changes.
 const {relief,prepareSurfaces}=await import('./relief.mjs?palette-test')
 const {pasture}=await import('./growth.mjs')
 const saved=new Map(['game','fetch','createImageBitmap','OffscreenCanvas'].map(k=>[k,globalThis[k]]))
 try{
  const modules=new Map([['kars-strahd-environments',{}]])
  globalThis.game={modules}
  globalThis.fetch=async()=>new Response('stub')
  globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}})
  const data=new Uint8Array(512*512*4).fill(255)
  let contexts=0,cleared=false,draws=0
  globalThis.OffscreenCanvas=class{
   getContext(type,options){
    assert.equal(type,'2d');assert.equal(options.willReadFrequently,true)
    contexts++
    return {
     clearRect(...args){assert.deepEqual(args,[0,0,512,512]);cleared=true},
     drawImage(){assert.ok(cleared);cleared=false;draws++},
     getImageData:()=>({data})
    }
   }
  }
  async function program(biome,surface='grass',paint=false){
   await prepareSurfaces({terrain:{surface,biome,layers:paint?[{tool:'Paint'}]:[]},objects:[],doors:[]})
   const mat={userData:{biome},paintMap:paint?{}:null,addEventListener(){}}
   const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <roughnessmap_fragment>'}
   relief(mat,'land',surface==='grass'?0:1,()=>{})(shader)
   return shader
  }
  for(const paint of [false,true]){
   const grass=await program(undefined,'grass',paint),snow=await program('krezk','grass',paint)
   const dirt=await program(undefined,'earth',paint)
   assert.equal(grass.fragmentShader,snow.fragmentShader)
   assert.equal(grass.fragmentShader,dirt.fragmentShader)
   assert.equal(grass.uniforms.growthEnabled.value,true)
   assert.equal(snow.uniforms.growthEnabled.value,false)
   assert.equal(dirt.uniforms.growthEnabled.value,paint)
   for(let i=0;i<512*512;i+=131){
    assert.equal(grass.uniforms.reliefData.value.image.data[i*4+3],pasture()[i])
    assert.equal(snow.uniforms.reliefData.value.image.data[i*4+3],255)
   }
  }
  assert.equal(contexts,1);assert.ok(draws>1)
  const {meadowMesh}=await import('./meadow.mjs')
  const terrain={west:0,south:0,w:42,h:31,surface:'grass',meadowDensity:2,meadowSeed:0,layers:[]}
  const map={terrain,objects:[],fixtures:[],rooms:[]},cache={}
  const original=meadowMesh(map,true,undefined,cache)
  const winter={...map,terrain:Object.freeze({...terrain,biome:'krezk'})}
  assert.equal(meadowMesh(winter),null)
  assert.equal(meadowMesh(winter,true,undefined,cache),null)
  const restored=meadowMesh(map,true,undefined,cache)
  modules.clear()
  const fallback=meadowMesh(winter)
  for(const attribute of ['position','color','normal']){
   const before=original.geometry.attributes[attribute].array
   assert.deepEqual(restored.geometry.attributes[attribute].array,before)
   assert.deepEqual(fallback.geometry.attributes[attribute].array,before)
  }
  assert.equal((await program('krezk')).uniforms.growthEnabled.value,true)
 }finally{
  for(const [key,prior] of saved)if(prior===undefined)delete globalThis[key];else globalThis[key]=prior
 }
 console.log('PASS retained grass program, winter palette isolation and missing-pack fallback')
}

{
 const {meadowMesh}=await import('./meadow.mjs')
 const {roadField}=await import('./roads.mjs')
 const layers=[[1,0],[0,1]].map(([x,y])=>({tool:'Road',surface:'dirt',radius:10,
  points:[{x:-38*x,y:-38*y},{x:38*x,y:38*y}]}))
 const t={west:-40,south:-40,w:80,h:80,surface:'grass',layers,meadowSeed:734,meadowDensity:3}
 const m={terrain:t,objects:[],fixtures:[]}
 const roads=roadField(t),cache={}
 const render=meadowMesh(m,true,null,cache,roads)
 const direct=meadowMesh(m)
 assert.deepEqual(render.geometry.attributes.position.array,direct.geometry.attributes.position.array)
 assert.ok(cache.all.patches.length>5000)
 for(const {x,z} of cache.all.patches){
  const col=Math.floor((x+40)*roads.width/80),row=Math.floor((z+40)*roads.height/80)
  assert.ok(roads.data[2*(row*roads.width+col)]<128)
 }
 const plain=meadowMesh(m,true,null,cache,null)
 assert.ok(plain.geometry.attributes.position.count>render.geometry.attributes.position.count)
 for(const mesh of [render,direct,plain]){mesh.geometry.dispose();mesh.material.dispose()}
 console.log('PASS meadow roots stay off rounded intersections with existing or recomputed mask')
}

{
 const {weatherField}=await import('./weather.mjs')
 const {publish,snapshot}=await import('./scene.mjs')
 const {DataUtils}=await import('./three.module.js')
 const savedGame=globalThis.game
 try{
  const user={id:'gm',isGM:true}
  globalThis.game={user,users:{activeGM:user}}
  let flag=landing()
  const scene={walls:[],getFlag:()=>flag,update:patch=>{flag=Object.values(patch)[0]}}
  await publish(scene,{...flag,weather:{mist:.83}},1)
  assert.equal(snapshot(scene).weather.mist,.83)
  await publish(scene,landing(),2)
  assert.equal(snapshot(scene).weather,null)
  // Foundry merges nested flags. Missing keys retain the old intensity.
  scene.update=patch=>{
   const next=Object.values(patch)[0]
   if(next.weather)next.weather={...flag.weather,...next.weather}
   flag=next
  }
  const full={rain:1,mist:.8,mud:.6}
  for(const key of Object.keys(full)){
   await publish(scene,{...landing(),weather:full},flag.revision)
   const reduced={...full,[key]:.13}
   await publish(scene,{...landing(),weather:reduced},flag.revision)
   assert.deepEqual(snapshot(scene).weather,reduced)
   delete reduced[key]
   await publish(scene,{...landing(),weather:reduced},flag.revision)
   assert.deepEqual(snapshot(scene).weather,{...full,[key]:0})
   assert.ok(!(key in reduced))
  }
  await publish(scene,landing(),flag.revision)
  assert.equal(snapshot(scene).weather,null)
 }finally{globalThis.game=savedGame}
 for(const mist of [-1,NaN,1.001,'0',false])assert.ok(validate({...landing(),weather:{mist}}).includes('Invalid weather'))
 const square=(x,y,d)=>[{x,y},{x:x+d,y},{x:x+d,y:y+d},{x,y:y+d}]
 const model={rooms:[
  {points:square(-12,13,16),top:11},
  {points:square(-8,17,8),top:11,openTop:true},
  {points:square(7,7,4),top:7,orphan:true}
 ],objects:[
  {kind:'Floor',points:square(0,-23,20),y:10},
  {kind:'Gable',roof:{},points:square(0,-23,20),y:18},
  {kind:'Wall',closed:true,points:square(0,-23,10),y:0,rise:10},
  {kind:'Wall',closed:true,points:square(0,-23,20),y:10,rise:8},
  {kind:'Wall',points:[{x:14,y:-18},{x:16,y:-18}],y:0,rise:9.6}
 ]}
 const field=weatherField(model)
 const packed=weatherField(model,undefined,undefined,true)
 assert.equal(packed.mudLayer,field.depth)
 assert.deepEqual(packed.data.subarray(0,field.data.length),field.data)
 const lidAt=(x,z)=>{
  const i=Math.floor((x-packed.x0)*packed.nx/packed.w),j=Math.floor((z-packed.z0)*packed.nz/packed.h)
  return DataUtils.fromHalfFloat(packed.data[i+packed.nx*(j+packed.nz*packed.mudLayer)])
 }
 assert.deepEqual([lidAt(5,-18),lidAt(-10,14),lidAt(8,8)],[18,11,-65504])
 const air=(x,y,z)=>{
  const layer=field.heights.filter(base=>base<=y).length
  if(!layer||layer>=field.depth)return 1
  const i=Math.floor((x-field.x0)*field.nx/field.w),j=Math.floor((z-field.z0)*field.nz/field.h)
  return DataUtils.fromHalfFloat(field.data[i+field.nx*(j+field.nz*layer)])
 }
 assert.equal(air(-10,1,14),0)
 assert.equal(air(-4,1,21),1)
 assert.equal(air(8,1,8),1)
 assert.equal(air(5,0,-18),0)
 assert.equal(air(15,0,-18),1)
 assert.equal(air(15,9.99,-18),1)
 assert.equal(air(15,10,-18),0)
 assert.equal(air(15,17,-18),0)
 assert.equal(air(15,18,-18),1)
 assert.equal(weatherField({objects:model.objects.slice(0,2)}),null)
 const {leavesOnly}=await import('./queries.mjs')
 const dry={...model,doors:[{id:'leaf',open:false}]}
 const wet={...dry,revision:3,weather:{mist:.45}}
 assert.ok(leavesOnly(dry,wet)&&leavesOnly(wet,{...dry,weather:null}))
 assert.ok(leavesOnly(wet,{...dry,doors:[{id:'leaf',open:true}]}))
 assert.ok(!leavesOnly(dry,{...wet,weather:{mist:.4,other:1}}))
 assert.ok(!leavesOnly(dry,{...wet,objects:[]}))
 assert.ok(!leavesOnly(dry,{...wet,doors:[{id:'changed',open:false}]}))
 const {prepareWeather,releaseWeather,weatherFrame}=await import('./weather.mjs')
 prepareWeather({...model,weather:{mist:.63},undergroundFloors:[{y:-10,underground:true},{y:0,underground:false}]})
 assert.equal(weatherFrame(1,0,0),false)
 assert.equal(weatherFrame(1,0,10),true)
 releaseWeather()
 console.log('PASS outdoor mist save, clear, validation, courtyard, porch under upper room and underground idle')
}

{
 const T=await import('./three.module.js')
 const {prepareVeils,restoreVeils,figureFinish}=await import('./grim.mjs')
 const pawn=new T.Group(),model=new T.Group(),pawns=new Map([['a',pawn]])
 const src=figureFinish(new T.MeshStandardMaterial({side:T.DoubleSide,transparent:true,opacity:.43}))
 const m=new T.Mesh(new T.BoxGeometry(),src)
 model.userData.figure=true;pawn.add(model);model.add(m)
 prepareVeils(pawns)
 const front=m.material
 assert.equal(front.side,T.FrontSide)
 assert.equal(front.shadowSide,T.DoubleSide)
 let back
 front.onBeforeRender({renderBufferDirect(c,s,g,mat){back=mat}},null,null,m.geometry,m,null)
 assert.equal(back.side,T.BackSide);assert.equal(back.opacity,.43)
 assert.equal(back.onBeforeCompile,src.onBeforeCompile)
 restoreVeils();assert.equal(m.material,src)
 prepareVeils(pawns);assert.equal(m.material,front);restoreVeils()
 pawn.visible=false;prepareVeils(pawns);assert.equal(m.material,src);restoreVeils()
 pawn.visible=true;m.userData.normal=src
 prepareVeils(pawns);assert.equal(m.material,src);restoreVeils()
 let released=0
 for(const mat of [front,back])mat.addEventListener('dispose',()=>released++)
 src.dispose();assert.equal(released,2)
 console.log('PASS paired transparent draws, hidden and fading figures, material cleanup')
}

{
 const T=await import('./three.module.js'),{tokenShadows}=await import('./token-shadows.mjs')
 const old=globalThis.document
 globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})}
 try{
  const scene=new T.Scene(),contacts=tokenShadows(scene),pawns=new Map()
  for(let i=0;i<68;i++){
   const p=new T.Group(),base=new T.Mesh()
   base.castShadow=true;p.add(base,new T.Mesh());p.position.set(i,2,4)
   scene.add(p);pawns.set(i,p)
  }
  pawns.get(1).visible=false;pawns.get(2).userData.ghost=true;pawns.get(3).removeFromParent()
  contacts.prepare(pawns,true)
  const batches=scene.children.filter(m=>m.isInstancedMesh)
  assert.deepEqual(batches.map(m=>m.count),[64,1])
  assert.equal(pawns.get(0).children[0].castShadow,false)
  const shader={uniforms:{},vertexShader:'',fragmentShader:''}
  batches[1].material.onBeforeCompile(shader)
  assert.equal(shader.uniforms.feet.value[0],67)
  contacts.restore()
  assert.equal(pawns.get(0).children[0].castShadow,true)
  assert.equal(pawns.get(0).children[1].castShadow,false)
  pawns.delete(67);contacts.prepare(pawns,false)
  assert.deepEqual(batches.map(m=>m.visible),[true,false])
  contacts.dispose();assert.ok(batches.every(m=>!m.parent))
  console.log('PASS token shadow batching, hidden, detached and ghost exclusion, caster restoration and disposal')
 }finally{if(old===undefined)delete globalThis.document;else globalThis.document=old}
}
{
 const {valid,matches,modelFor}=await import('./forms.mjs')
 const rule={id:'staged',trigger:'effect',effect:'Item.source',asset:'assets/wolf.glb',stageMode:'exact',stage:6}
 const item={type:'effect',sourceId:rule.effect,system:{badge:{type:'counter',value:5,max:6},tokenIcon:{show:false}}}
 const actor={itemTypes:{effect:[item]}}
 const doc={actor,flags:{'kars-3d-support':{miniature:{asset:'assets/base.glb'},modelRules:[rule]}}}
 for(const n of [1,2,3,4,5,6,5,4,6]){
  item.system.badge.value=n
  assert.equal(modelFor(doc).asset,n===6?rule.asset:'assets/base.glb')
  for(const [stageMode,expected] of [['min',n>=4],['max',n<=4],['exact',n===4],['any',true]])assert.equal(matches({...rule,stageMode,stage:4},actor),expected)
 }
 for(const stage of [null,-1,1.5,'6',NaN])assert.equal(valid({...rule,stage}),false)
 for(const badge of [null,{type:'value',value:6},{type:'formula',value:6}]){
  item.system.badge=badge
  assert.equal(matches(rule,actor),false)
  assert.equal(matches({...rule,stageMode:undefined},actor),true)
 }
 item.badge={type:'counter',value:6};item.isExpired=true
 assert.equal(matches(rule,actor),false)
 actor.itemTypes.effect.push({...item,isExpired:false})
 assert.equal(matches(rule,actor),true)
 actor.itemTypes.effect=[]
 const status={stage:6,onset:true}
 actor.itemTypes.affliction=[{type:'affliction',sourceId:rule.effect,system:{status}}]
 assert.equal(matches(rule,actor),false)
 status.onset=false;assert.equal(matches(rule,actor),true)
 status.stage=5;assert.equal(matches(rule,actor),false)
 console.log('PASS stage transitions, hidden counter, comparisons, inactive copies and affliction onset')
}
{
 const {weatherFrame,rainFrame,prepareWeather,setWeather,releaseWeather}=await import('./weather.mjs')
 const {rainField}=await import('./rain.mjs')
 const {Scene,Vector3}=await import('./three.module.js')
 const {leavesOnly}=await import('./queries.mjs')
 const {publish,snapshot}=await import('./scene.mjs')
 const base=landing(),map={...base,weather:{mist:.21,rain:.75,mud:.62}}
 for(const mud of [NaN,1.1,-.01,'1',null])assert.ok(validate({...map,weather:{mud}}).includes('Invalid weather'))
 for(const rain of [NaN,1.1,-.01,'1',null])assert.ok(validate({...map,weather:{rain}}).includes('Invalid weather'))
 assert.deepEqual(validate(map),[])
 assert.ok(leavesOnly(base,map))
 const old=globalThis.game
 try{
  const user={id:'gm',isGM:true}
  globalThis.game={user,users:{activeGM:user}}
  let state=base
  const doc={walls:[],getFlag:()=>state,update:v=>{state=Object.values(v)[0]}}
  await publish(doc,map,1)
  assert.deepEqual(snapshot(doc).weather,map.weather)
 }finally{globalThis.game=old}
 const points=x=>[{x,y:0},{x:x+6,y:0},{x:x+6,y:6},{x,y:6}]
 const grid=rainField({objects:[{kind:'Floor',points:points(0),y:10},{kind:'Gable',roof:{},points:points(3),y:18}],
  rooms:[{points:points(10),top:8},{points:points(17),top:9,openTop:true},{points:points(25),top:9}]})
 const at=x=>grid.data[Math.floor((x-grid.x0)*grid.nx/grid.w)+grid.nx*Math.floor((3-grid.z0)*grid.nz/grid.h)]
 assert.deepEqual([at(2),at(4),at(12),at(18)],[10,18,8,-65504])
 const scene=new Scene(),focus=new Vector3()
 const frame=(limit=Infinity)=>rainFrame(scene,1500,0,limit,focus,true,[])
 const {groundWeather:g}=await import('./weather.mjs')
 prepareWeather({objects:[{kind:'Floor',points:points(0),y:10}],weather:{mud:.65}})
 assert.equal(frame(),false)
 assert.equal(scene.children.length,0)
 const mask=g.mudLayer.value
 assert.ok(mask>0)
 assert.equal(g.mudAmount.value,.65)
 setWeather({rain:.3,mud:.85})
 assert.equal(frame(),true)
 assert.equal(g.mudLayer.value,mask)
 assert.equal(g.mudAmount.value,.85)
 setWeather({rain:.3})
 assert.equal(g.mudAmount.value,0)
 releaseWeather()
 assert.equal(g.mudLayer.value,0)
 console.log('PASS mud alone, rain independence, packed shelter mask and reset')
 prepareWeather({objects:[],weather:{rain:.5},undergroundFloors:[{y:-10,underground:true},{y:0,underground:false}]})
 assert.equal(frame(0),false)
 assert.equal(frame(),true)
 const [rain]=scene.children
 assert.equal(rain.geometry.instanceCount,9000)
 setWeather({rain:1,mist:.2});assert.equal(frame(),true)
 assert.equal(rain.geometry.instanceCount,18000)
 assert.equal(scene.children.length,1)
 setWeather({mist:.2});assert.equal(frame(),false);assert.equal(rain.visible,false)
 assert.equal(weatherFrame(1,0),true)
 releaseWeather();assert.equal(scene.children.length,0)
 console.log('PASS rain save, shelter heights, cutaway, underground suppression, independent intensity and cleanup')
}

{
 const T=await import('./three.module.js')
 const {lampFloors,fireCurve}=await import('./daylight.mjs')
 fireCurve()
 const {karsBase:base,karsBins:bins}=T.ShaderLib.standard.uniforms
 const collection=Array.from({length:20},(_,i)=>{
  const l=new T.PointLight(0xffffff,1,2+i)
  l.position.set(i*19-190,i-10,77-i*12)
  l.castShadow=i===4||i===8
  return l
 })
 for(const x of [0,517,-269]){
  lampFloors(collection,new T.Vector3(x,-x,x))
  const axis=(v,k)=>bins.value[k*32+Math.min(31,Math.max(0,Math.floor((v-base.value[k])/8)))]
  const candidates=({x,y,z})=>axis(x,0)&axis(y,1)&axis(z,2)
  const sorted=collection.slice().sort((a,b)=>Number(b.castShadow)-Number(a.castShadow))
  for(const [i,l] of sorted.entries())for(const direction of ['x','y','z'])for(const sign of [-1,0,1]){
   const at=l.position.clone()
   at[direction]+=sign*l.distance
   assert.equal(!!(candidates(at)&(1<<i)),!l.castShadow)
  }
 }
 for(const l of collection)l.intensity=0
 lampFloors(collection)
 assert.ok(bins.value.every(v=>v===0))
 collection[19].intensity=1;collection[19].distance=0
 lampFloors(collection)
 assert.ok(bins.value.every(v=>v===(1<<19)))
 collection[19].userData.low=2;collection[19].userData.high=7
 lampFloors(collection,new T.Vector3())
 assert.equal(bins.value[32],0)
 assert.equal(bins.value[48],1<<19)
 assert.equal(bins.value[63],0)
 console.log('PASS conservative light bins, sorted shadow slots, vertical bands, unbounded and inactive lights')
}

{
 const {outlineColor}=await import('./figure-edge.mjs')
 for(const [team,color] of [[0,0x449aff],[1,0xffdc38],[2,0xff4141],[3,0xffdc38],[undefined,0xffdc38]]){
  assert.equal(outlineColor(team,true,false),color)
  assert.equal(outlineColor(team,false,false),null)
  for(const target of [true,false])assert.equal(outlineColor(team,target,true),color)
 }
 console.log('PASS friendly, neutral, hostile and unidentified target outlines and area preview')
}

{
 const {placeRing}=await import('./ring.mjs')
 const style=()=>({setProperty(k,v){this[k]=v}})
 const badges=Array.from({length:10},(_,index)=>({index,sign:1,style:style()}))
 const el={style:style(),badges}
 for(const zoom of [.05,.25,.5,1,2,4,.25]){
  const base=400+30*zoom
  placeRing(el,[200,400-140*zoom],[200,400],55*zoom,base)
  assert.equal(el.style['--icon'],'32px')
  const y=parseFloat(el.style.top),r=parseFloat(el.style['--side'])
  assert.equal(y+parseFloat(el.style['--base-bottom']),base)
  for(const [i,{style:s}] of badges.entries()){
   assert.ok(y+s['--dy']*r+(.5-.32)*32<base)
   const dist=Math.hypot(s['--dx'],s['--dy'])*r
   if(zoom>=4)assert.ok(Math.abs(dist-r)<1e-6)
   if(!i)continue
   const prev=badges[i-1].style
   if(Math.abs(dist-Math.hypot(prev['--dx'],prev['--dy'])*r)<1e-6)
    assert.ok(Math.abs(Math.hypot(s['--dx']-prev['--dx'],s['--dy']-prev['--dy'])*r-41)<1e-6)
  }
 }
 console.log('PASS fixed badge size, pinned toolbar anchor and overflow across zoom changes')
}

{
 const {preloadFog}=await import('./fog-curtain.mjs?check')
 const {readFile}=await import('node:fs/promises')
 const saved={fetch:globalThis.fetch,Image:globalThis.Image,CSS:globalThis.CSS}
 const calls=[]
 let fail=true,decoded=0
 try{
  globalThis.CSS={supports:()=>true}
  globalThis.Image=class{async decode(){assert.match(this.src,/^blob:/);decoded++}}
  globalThis.fetch=async url=>{
   calls.push(url.pathname.split('/').pop())
   if(fail&&url.pathname.endsWith('hole.png'))return new Response(null,{status:404})
   const bytes=await readFile(url)
   assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[320,320])
   return new Response(bytes,{headers:{'Content-Type':'image/png'}})
  }
  assert.equal(await preloadFog(),false)
  fail=false
  const join=preloadFog()
  assert.equal(preloadFog(),join)
  assert.equal(await join,true)
  assert.equal(preloadFog(),join)
  assert.equal(decoded,3)
  assert.deepEqual(calls,['fog-texture.png','fog-hole.png','fog-texture.png','fog-hole.png'])
 }finally{
  for(const [key,value] of Object.entries(saved)){
   if(value===undefined)delete globalThis[key]
   else globalThis[key]=value
  }
 }
 console.log('PASS fog join preload, shared decode, failed asset retry and scene reuse')
}
