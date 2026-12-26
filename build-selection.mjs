import * as T from './three.module.js'

// Build-only pass. Borrow geometry without touching shared GLB or wall finishes.
export function selectionLayer(scene,camera,targets,redraw){
 const layer=new T.Group(),tint=new T.MeshBasicMaterial({
  color:0xffb520,transparent:true,opacity:.36,depthWrite:false,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,side:T.DoubleSide
 })
 tint.forceSinglePass=true
 const owner=(m,i)=>m.userData.editorId??m.userData.propHost??m.userData.hosts?.[i]??m.userData.editorIds?.[i]
 const shown=m=>{
  for(let n=m;n;n=n.parent){
   if(n.visible===false||n.userData.cutaway)return false
   if(n===scene)return true
  }
  return false
 }
 let ids=new Set(),dirty=false
 const overlays=new Map()
 function clear(){
  layer.removeFromParent()
  for(const [m] of overlays)if(m.isInstancedMesh)m.dispose()
  layer.clear();overlays.clear()
 }
 function select(list){
  const next=new Set(list)
  if(next.size===ids.size&&[...next].every(id=>ids.has(id)))return
  ids=next;dirty=true;redraw()
  if(!ids.size)clear()
 }
 function paint(){
  if(!ids.size)return
  if(dirty){
   clear();dirty=false
   for(const m of targets()){
    let mesh
    if(m.isInstancedMesh){
     const rows=[]
     for(let i=0;i<m.count;i++)if(ids.has(owner(m,i)))rows.push(i)
     if(!rows.length)continue
     mesh=new T.InstancedMesh(m.geometry,tint,rows.length)
     const matrix=new T.Matrix4()
     rows.forEach((i,j)=>{m.getMatrixAt(i,matrix);mesh.setMatrixAt(j,matrix)})
    }else{
     if(!ids.has(owner(m)))continue
     mesh=new T.Mesh(m.geometry,tint)
    }
    mesh.matrixAutoUpdate=false;mesh.renderOrder=2;mesh.raycast=()=>{}
    overlays.set(mesh,m);layer.add(mesh)
   }
   scene.add(layer)
  }
  for(const [mesh,m] of overlays){
   mesh.visible=shown(m)
   if(mesh.visible){m.updateWorldMatrix(true,false);mesh.matrix.copy(m.matrixWorld);mesh.matrixWorldNeedsUpdate=true}
  }
 }
 function pick(e){
  const ray=new T.Raycaster()
  ray.setFromCamera({x:2*e.clientX/innerWidth-1,y:1-2*e.clientY/innerHeight},camera)
  for(const h of ray.intersectObjects(targets().filter(shown),false)){
   const id=owner(h.object,h.instanceId)
   if(id)return id
  }
  return null
 }
 return {select,paint,pick,changed:()=>{dirty=true}}
}
