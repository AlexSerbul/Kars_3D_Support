import {modelEditor} from './forms-ui.mjs'
import {shapes,shapeOptions} from './base-choice.mjs'
import {modelFolder} from './wildcard.mjs'
import {id,miniaturePath,resolveAsset} from './scene.mjs'

export function installAppearance(playing){
 const mounted=new WeakMap()
 function render(app,element){
  const tab=element.querySelector('.tab[data-tab="appearance"]')
  if(!tab)return
  const prototype=app.isPrototype,doc=prototype?app.actor:app.document
  if(!playing()||!doc||!app.token||!doc.isOwner||!doc.canUserModify(game.user,'update')||app.isEditable===false||!game.user.can('TOKEN_CONFIGURE')){mounted.get(tab)?.();return}
  if(mounted.has(tab))return
  // Keep the native fields mounted for Foundry's preview and submit lifecycle.
  const original=document.createElement('div')
  original.hidden=true;original.inert=true
  original.append(...tab.childNodes)
  const panel=document.createElement('fieldset')
  panel.className='kars-appearance'
  const flags=app.token.flags?.[id]?.miniature??{}
  const prefix='flags.'+id+'.miniature.'
  for(const [key,label,extensions,hint] of [
   ['asset','Select Model',['.glb'],prototype?'Choose a GLB or use Select Model Folder. Each new actor drop picks one GLB directly in that folder. Repeats are possible. Empty or unavailable folders use Humanoid.':'Static GLB. Leave blank for the untextured humanoid. Select a GLB from modules/kars-3d-support/minis or another local asset folder.'],
   ['texture','Select Texture',['.png','.jpg','.jpeg','.webp'],'Optional base color for a custom model. Clear to use its original appearance.']
  ]){
   const row=document.createElement('div')
   row.className='form-group'
   row.innerHTML='<label></label><div class="form-fields"><input type="text"><button type="button" class="icon fa-solid fa-folder-open"></button><button type="button" class="icon fa-solid fa-xmark"></button></div><p class="hint"></p>'
   row.querySelector('label').textContent=label
   row.querySelector('p').textContent=hint
   const input=row.querySelector('input'),[browse,clear]=row.querySelectorAll('button')
   input.name=prefix+key;input.value=flags[key]??'';input.setAttribute('aria-label',label)
   const change=path=>{if(input.isConnected){input.value=path;input.dispatchEvent(new Event('change',{bubbles:true}))}}
   browse.title=label;browse.setAttribute('aria-label',label)
   browse.disabled=!game.user.can('FILES_BROWSE')
   browse.onclick=()=>{
    const picker=new foundry.applications.apps.FilePicker.implementation({type:key==='asset'?'any':'image',current:key==='asset'?miniaturePath(input.value):(resolveAsset(input.value)??input.value),callback:change})
    picker.extensions=extensions
    picker.render(true)
   }
   if(prototype&&key==='asset'){
    const folder=document.createElement('button')
    folder.type='button';folder.className='icon fa-solid fa-folder-tree'
    folder.title='Select Model Folder';folder.setAttribute('aria-label',folder.title)
    folder.disabled=browse.disabled
    folder.onclick=()=>{
     const current=modelFolder(input.value)??miniaturePath(input.value).split('/').slice(0,-1).join('/')
     const picker=new foundry.applications.apps.FilePicker.implementation({type:'folder',current,callback:path=>{
      const value=path.replace(/\/+$/,'')+'/'
      if(!modelFolder(value))return ui.notifications.warn('Choose a folder under modules, worlds or assets.')
      change(value)
     }})
     picker.render(true)
    }
    clear.before(folder)
   }
   clear.title='Clear '+key;clear.setAttribute('aria-label',clear.title);clear.onclick=()=>change('')
   panel.append(row)
  }
  const base=document.createElement('div');base.className='form-group'
  base.innerHTML='<label>Show token base</label><div class="form-fields"><input type="checkbox" aria-label="Show token base"></div>'
  const check=base.querySelector('input');check.name=prefix+'showBase';check.checked=flags.showBase!==false
  const shape=document.createElement('div')
  shape.className='form-group'
  shape.innerHTML='<label>Base shape</label><div class="form-fields"><select aria-label="Base shape">'+shapeOptions+'</select></div>'
  const select=shape.querySelector('select')
  select.name=prefix+'base'
  select.value=Object.hasOwn(shapes,flags.base)?flags.base:'world'
  panel.append(base,shape)
  const fields=[]
  for(const [key,label,value,min,max] of [
   ['scale','Model scale (×)',1,.1,4],
   ['offsetX','Local X · right (ft)',0,-20,20],
   ['offsetY','Local Y · forward (ft)',0,-20,20],
   ['offsetZ','Local Z · up (ft)',0,-20,20]
  ]){
   const row=document.createElement('div')
   row.className='form-group'
   row.innerHTML='<label></label><div class="form-fields"><input type="number" step="any" required data-dtype="Number"></div>'
   const field=row.querySelector('input')
   row.querySelector('label').textContent=label
   field.setAttribute('aria-label',label)
   Object.assign(field,{name:prefix+key,min,max,value:Number.isFinite(flags[key])?flags[key]:value})
   fields.push([field,value])
   panel.append(row)
  }
  const reset=document.createElement('button')
  reset.type='button';reset.textContent='Reset model scale and position'
  reset.onclick=()=>{
   for(const [field,value] of fields)field.value=value
   fields[0][0].dispatchEvent(new Event('change',{bubbles:true}))
  }
  panel.append(reset);tab.append(original,panel)
  modelEditor(panel,app.token,doc)
  mounted.set(tab,()=>{panel.remove();original.replaceWith(...original.childNodes);mounted.delete(tab)})
 }
 Hooks.on('kars3dPlay',()=>{
  for(const app of foundry.applications.instances.values()){
   if(app.rendered&&(app.document?.documentName==='Token'&&app.constructor.TABS?.sheet||app instanceof CONFIG.Token.prototypeSheetClass))render(app,app.element)
  }
 })
 Hooks.on('renderTokenConfig',render)
 Hooks.on('renderPrototypeTokenConfig',render)
}