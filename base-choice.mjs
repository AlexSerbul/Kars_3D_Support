export const shapes={round:'Round',hex:'Hexagonal',square:'Square'}
export const shapeOptions=Object.entries({world:'World default',...shapes})
 .map(([value,label])=>`<option value="${value}">${label}</option>`).join('')
let world='round'
export function baseShape(value){
 return Object.hasOwn(shapes,value)?value:world
}
export function installBaseShape(id,refresh){
 const select=value=>{world=Object.hasOwn(shapes,value)?value:'round'}
 game.settings.register(id,'tokenBase',{
  name:'3D token base',hint:'Default shape for all players. Individual tokens and prototypes can override it in Appearance.',
  scope:'world',config:true,type:String,choices:shapes,default:'round',
  onChange:value=>{select(value);refresh()}
 })
 Hooks.once('ready',()=>select(game.settings.get(id,'tokenBase')))
}
