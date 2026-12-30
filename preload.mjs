import {id,validate} from './scene.mjs'
import {modelFor} from './forms.mjs'
import {prepareProps,catalog} from './environment.mjs'
import {coreName} from './legacy.mjs'

const jobs=new WeakMap(),installed=new WeakSet()
async function warm(scene,map){
 const [,models,surfaces]=await Promise.all([prepareProps(map),import('./models.mjs'),import('./relief.mjs')])
 const props=new Set(),figures=[]
 for(const f of map.fixtures){
  const prop=catalog.get(coreName(f))
  if(prop)props.add(prop)
 }
 // Never guess visibility from a different scene or request unknown
 // opponents' models on behalf of a player. No file list goes over a socket.
 for(const token of scene.tokens??[]){
  if(!game.user.isGM&&(!token.isOwner||token.hidden))continue
  figures.push(modelFor(token))
 }
 const paths=[...models.sceneDownloads(props,figures)]
 let next=0,done=0,bar
 try{
  bar=globalThis.ui?.notifications?.info?.('Preloading 3D scene',{progress:true,console:false})
  const tick=()=>bar?.update?.({message:'Preloading 3D scene',pct:++done/(paths.length+1)})
  async function worker(){
   while(next<paths.length){
    await models.stageAsset(paths[next++])
    tick()
   }
  }
  await Promise.all([surfaces.prepareSurfaces(map).then(tick),...Array.from({length:4},worker)])
 }finally{if(bar&&done!==paths.length+1)globalThis.ui?.notifications?.remove?.(bar)}
}
function preload(scene,level){
 if(!scene?.grid?.isGridless||level&&!scene.levels?.get(level)||!game.settings.get(id,'enabled'))return
 const map=scene.getFlag(id,'scene')
 if(map?.version!==1||validate(map).length)return
 const current=jobs.get(scene)
 if(current?.map===map&&current.revision===map.revision)return current.task
 const job={map,revision:map.revision}
 jobs.set(scene,job)
 job.task=warm(scene,map).finally(()=>{if(jobs.get(scene)===job)jobs.delete(scene)})
 return job.task
}
// Foundry 14 uses this instance method from navigation, the level menu
// and its own preloadScene socket listener. Keep the native broadcast.
export function installPreload(scenes){
 if(typeof scenes?.preload!=='function'||installed.has(scenes))return
 const native=scenes.preload
 scenes.preload=function(...args){
  const result=native.apply(this,args)
  let extra
  try{extra=preload(this.get(args[0]),args[1]?.level)}catch{return result}
  if(!extra)return result
  return Promise.all([result,extra.catch(()=>null)]).then(([value])=>value)
 }
 installed.add(scenes)
}
