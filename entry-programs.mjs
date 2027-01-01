// Submit visible material programs together behind the entry shield.
// Poll only live programs on our own draw loop. Scene changes cancel the
// ticket synchronously and disposed WebGLPrograms lose their handle.
export function entryPrograms(renderer,scene,cam){
 const gpu=renderer.getContext(),canvas=renderer.domElement
 let linking=null
 // Chrome may still query a newly submitted program when a scene switch
 // frees its last material. Remove it from the renderer cache immediately,
 // but let this renderer-owned program finish linking before GL deletion.
 const retiring=new Map(),guarded=new WeakMap()
 let drainTimer=null
 function reapPrograms(){
  drainTimer=null
  const lost=gpu.isContextLost()
  for(const [program,entry] of retiring){
   if(!lost&&program.program&&!program.isReady()){
    if(performance.now()<entry.until)continue
    // A driver that never reports completion must not retain old scenes.
    gpu.getProgramParameter(program.program,gpu.LINK_STATUS)
   }
   retiring.delete(program)
   entry.done.call(program)
  }
  if(retiring.size)drainTimer=setTimeout(reapPrograms,50)
 }
 canvas.addEventListener('webglcontextlost',()=>{
  if(drainTimer!==null)clearTimeout(drainTimer)
  reapPrograms()
 })
 function allowCompletion(program){
  if(guarded.has(program))return
  const done=program.destroy
  guarded.set(program,done)
  program.destroy=function(){
   if(retiring.has(this))return
   if(!this.program||gpu.isContextLost()||this.isReady())return done.call(this)
   retiring.set(this,{done,until:performance.now()+30000})
   if(drainTimer===null)drainTimer=setTimeout(reapPrograms,50)
  }
 }
 function pending(painted,populationVersion){
  if(gpu.isContextLost()){
   linking=null
   return false
  }
  const current=linking?.ticket===painted
  if(current&&(linking.bypass||performance.now()-linking.start>30000))return false
  try{return submitPrograms(current,painted,populationVersion)}
  catch(error){
   // Early compilation is optional. Resume the ordinary render path on
   // driver or material errors and never retry a failed ticket.
   linking={ticket:painted,bypass:true}
   console.warn('KARS | Falling back to normal shader compilation',error)
   return false
  }
 }
 function submitPrograms(current,painted,populationVersion){
  if(!current&&!renderer.extensions.has('KHR_parallel_shader_compile')){
   linking={ticket:painted,bypass:true}
   return false
  }
  // Revisit only for new arrivals. All groups share one deadline.
  if(!current||(!linking.programs.size&&linking.version!==populationVersion&&linking.wave<3)){
   const start=current?linking.start:performance.now()
   const visible={
    traverseVisible(){}, // Lights come from the real target scene.
    traverse(visit){
     scene.traverseVisible(m=>{
      if(m.layers.test(cam.layers)&&(m.isMesh||m.isSprite||m.isLine||m.isPoints)){
       visit(m)
       // Forest depth twins are switched on by the first render callback.
       if(m.userData?.preDepth)visit(m.userData.preDepth)
      }
     })
    }
   }
   const programs=new Set()
   for(const m of renderer.compile(visible,cam,scene)){
    // Transparent double-sided materials may submit two programs.
    // The last program alone would leave the other side unprotected.
    const state=renderer.properties.get(m)
    if(state.programs)for(const program of state.programs.values())programs.add(program)
    else if(state.currentProgram)programs.add(state.currentProgram)
   }
   for(const program of programs)allowCompletion(program)
   linking={ticket:painted,programs,reflect:new Set(programs),start,version:populationVersion,wave:current?linking.wave+1:1}
   gpu.flush()
  }
  if(performance.now()-linking.start>30000)return false
  for(const program of linking.programs){
   if(program.program&&!program.isReady())return true
   if(guarded.has(program)){
    program.destroy=guarded.get(program)
    guarded.delete(program)
   }
   linking.programs.delete(program)
  }
  if(linking.wave<3&&linking.version!==populationVersion)return true
  // Resolve lazy shader locations in small batches, after parallel linking.
  const until=performance.now()+6
  for(const program of linking.reflect){
   linking.reflect.delete(program)
   if(program.program)program.getUniforms?.()
   if(performance.now()>=until)return true
  }
  return false
 }
 return {pending,cancel(){linking=null}}
}
