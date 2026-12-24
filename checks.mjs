import assert from 'node:assert/strict'
import * as math from './spatial.mjs'
import {coordinates,validate,landing} from './scene.mjs'
const p=(x=0,y=0,z=0)=>({x,y,z})
const cylinder=(x,y,z,size=5)=>({...p(x,y,z),radius:size/2,height:size})
const a=cylinder(0)
assert.equal(math.distance(a,cylinder(8,9)),10)
assert.equal(math.distance(a,cylinder(7.5,0,0,10)),5)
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
assert.equal(actions([{mode:'stride',path:[p(),p(15)]},{mode:'step',path:[p(15),p(20)]}],25).length,2)
assert.equal(actions([{mode:'stride',path:[p(),p(15)]},{mode:'stride',path:[p(15),p(20)]}],25).length,1)
assert.equal(actions([{mode:'step',path:[p(),p(6)]}],25),null)
const multi=actions([{mode:'stride',path:[p(),p(55)]}],25)
assert.deepEqual(multi.map(a=>math.pathLength(a.path)),[25,25,5])
const floor=geometry(landing())
assert.ok(floor.plan(p(),p(10)))
assert.equal(floor.plan(p(),p(50)),null)
console.log('PASS terrain-free movement, bounds, Step limits, mixed action and three Stride boundaries')

import {trigger,atDistance} from './navigation.mjs'
const stride=(...xs)=>({mode:'stride',path:xs.map(x=>p(x))})
const zone=q=>q.x>=0&&q.x<=2
assert.equal(trigger(stride(1,1.1),zone),0)
assert.equal(trigger({...stride(1,2),mode:'step'},zone),null)
assert.equal(trigger(stride(-3,1,2,4),zone),null)
assert.equal(trigger(stride(-3,1,2,5),zone),8)
assert.equal(trigger(stride(-1,0),zone),null)
assert.deepEqual(atDistance(stride(-1,2,6).path,6),p(5))
console.log('PASS starting inside, Step exemption, entering, counting after exit and 5 ft inclusive')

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
