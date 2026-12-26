// Keep the old interaction footprint even if the editor has republished with
// the Core model label. Only an exact alias pair can opt into legacy behavior.
const replacements=new Map([
 ['Table','Trestle table'],['Chair','Spindle chair'],['Bed','Wool blanket bed'],
 ['Chest','Dowry chest'],['Shelf','Scholars bookcase'],['Torch','Torch bracket'],
 ['Round pillar','Court column'],['Square pillar','Square column']
])
export function legacyName(f){
 if(replacements.has(f.asset))return f.asset
 return replacements.has(f.legacyAsset)&&replacements.get(f.legacyAsset)===f.asset?f.legacyAsset:null
}
export function coreName(f){return replacements.get(legacyName(f))??f.asset}
const wood={
 Table:['tabletop'],Chair:['seat','back-slats'],Bed:['headboard'],
 Chest:['case','planks','lid'],Shelf:['shelves'],Torch:['shaft'],
 'Round pillar':['shaft'],'Square pillar':['shaft']
}
export function zoneColor(f,id){
 const name=legacyName(f)
 return f.colors?.[id]??(name&&wood[name].includes(id)?f.tint:null)
}
// Imported model +Z faces the opposite way from the original Workshop +Z.
// Fit around the old roll axis in feet without editing the shared GLB.
export function fitLegacy(root,object,f,spec,shape){
 const key=legacyName(f)
 if(!key)return
 const ft=.3048
 object.rotation.y=Math.PI
 if(key==='Torch'){
  const [,y,z]=spec.fire[0].position
  const scale=.58*ft/z
  object.scale.setScalar(scale)
  object.position.y=1.37*ft-y*scale
  return
 }
 const [w,h,d]=spec.physicalSizeFeetXYZ
 const pillar=key.endsWith('pillar')
 const height=pillar?(f.height??10*f.mount.scale)/f.mount.scale:shape.original
 const roll=pillar?0:(f.roll??0)*Math.PI/180
 root.rotation.set(roll,f.mount.heading,0,'YXZ')
 root.position.y+=(pillar?height:shape.h)*f.mount.scale/2
 object.scale.set(shape.w/w,height/h,(pillar?2:shape.d0)/d)
 object.position.y=-height*ft/2
}
