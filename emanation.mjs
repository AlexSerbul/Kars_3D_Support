import {center} from './spatial.mjs'

// A link always belongs to the token containing this flag. It cannot point at
// another user's token. Legacy records store an already-expanded fixed sphere.
export function linked(row){
 return row?.area?.kind==='emanation'&&row.linked===true&&Number.isFinite(row.reach)&&row.reach>0&&row.reach<=500
}
export function emanation(source,reach){
 const origin=center(source)
 return {kind:'emanation',origin,aim:origin,length:reach+source.radius}
}
export function resolveArea(row,source){
 return linked(row)?emanation(source,row.reach):row.area
}