import {id} from './scene.mjs'
import {canEdit,canSelect,identity,installGuards,mayChoose,rulesOf,valid} from './forms.mjs'
const node=(parent,tag,text='')=>{
 const el=document.createElement(tag)
 el.textContent=text;parent.append(el);return el
}
export function modelEditor(panel,token,doc){
 if(!canEdit(game.user,doc))return
 const box=node(panel,'details')
 box.className='kars-model-rules'
 node(box,'summary','Dynamic models')
 node(box,'p','First match wins. Put Dropdown first to override automatic rules. Blank adjustments inherit the base. Save with Update Token.').className='hint'
 const input=node(box,'input')
 input.type='hidden';input.dataset.dtype='JSON';input.name='flags.'+id+'.modelRules'
 const list=node(box,'div'),add=node(box,'button','Add model rule')
 add.type='button'
 const rules=rulesOf(token).map(r=>({...r})),open=new Set()
 function sync(){input.value=JSON.stringify(rules)}
 function paint(){
  list.replaceChildren()
  rules.forEach((r,i)=>{
   const row=node(list,'details')
   row.open=open.has(r.id)
   row.ontoggle=()=>{if(row.open)open.add(r.id);else open.delete(r.id)}
   const head=node(row,'summary'),title=node(head,'span',r.name||'Rule '+(i+1))
   function button(parent,label,fn){
    const btn=node(parent,'button',label);btn.type='button'
    btn.onclick=e=>{e.preventDefault();fn()}
    return btn
   }
   for(const [label,d] of [['Up',-1],['Down',1],['Delete',0]])button(head,label,()=>{
    rules.splice(i,1);if(d)rules.splice(i+d,0,r)
    paint()
   }).disabled=d!==0&&!rules[i+d]
   function field(key,label,options){
    const wrap=node(row,'label',label)
    const el=node(wrap,options?'select':'input')
    if(options)for(const [value,text] of options)el.add(new Option(text,value))
    el.value=r[key]??''
    el.dataset.field=key
    el.oninput=()=>{
     r[key]=el.type==='number'?(el.value===''?null:el.valueAsNumber):el.value
     if(key==='name')title.textContent=el.value||'Rule '+(i+1)
     if(key==='effect')r.effectLabel=el.selectedOptions[0]?.textContent
     sync()
    }
    return el
   }
   field('name','Name').maxLength=80
   const trigger=field('trigger','When',[['condition','Active condition'],['effect','Active effect'],['hp','HP below'],['dropdown','Dropdown']])
   trigger.onchange=()=>{trigger.oninput();open.add(r.id);paint()}
   if(r.trigger==='condition'){
    const choices=Object.entries(globalThis.CONFIG?.PF2E?.conditionTypes??{})
    if(choices.length)field('condition','Condition',[['','Choose condition'],...choices.map(([k,l])=>[k,game.i18n.localize(l)])]).required=true
    else field('condition','Condition slug').required=true
   }
   if(r.trigger==='effect'){
    const options=new Map([['','Choose or drop effect or affliction']])
    const items=(token.actor??doc)?.itemTypes
    for(const effect of items?.effect??[])options.set(identity(effect),effect.name)
    for(const affliction of items?.affliction??[])options.set(identity(affliction),affliction.name+' (affliction)')
    if(r.effect&&!options.has(r.effect))options.set(r.effect,r.effectLabel||r.effect)
    field('effect','Effect or affliction',options).required=true
    const compare=field('stageMode','Stage or counter',[['any','Any stage'],['exact','Exactly'],['min','At least'],['max','At most']])
    compare.value=r.stageMode??'any'
    compare.onchange=()=>{
     compare.oninput()
     if(r.stageMode==='any')delete r.stage
     open.add(r.id);paint()
    }
    if(compare.value!=='any'){
     const value=field('stage','Value')
     Object.assign(value,{type:'number',min:0,step:1,required:true})
     node(row,'small','Matches a numeric effect counter or affliction stage.').className='hint'
    }
    row.ondragover=e=>{e.stopPropagation();e.preventDefault()}
    row.ondrop=async e=>{
     e.preventDefault();e.stopPropagation()
     try{
      const data=JSON.parse(e.dataTransfer.getData('text/plain')),item=await fromUuid(data.uuid)
      if(!['effect','affliction'].includes(item?.type)||!item.testUserPermission(game.user,'OBSERVER'))throw Error()
      if(!row.isConnected)return
      r.effect=identity(item);r.effectLabel=item.name;open.add(r.id);paint()
     }catch{ui.notifications.warn('Drop an accessible effect or affliction.')}
    }
   }
   if(r.trigger==='hp'){
    const mode=field('hpMode','Units',[['percent','% maximum'],['fixed','HP']])
    const hp=field('threshold','Below')
    Object.assign(hp,{type:'number',min:0,step:'any',required:true})
    mode.onchange=()=>{mode.oninput();hp.max=r.hpMode==='percent'?'100':''}
    mode.onchange()
   }
   const path=field('asset','GLB')
   path.required=true
   button(path.parentElement,'Browse',()=>{
    const picker=new foundry.applications.apps.FilePicker.implementation({type:'any',current:path.value,callback:value=>{
     if(path.isConnected){path.value=value;path.oninput()}
    }})
    picker.extensions=['.glb'];picker.render(true)
   }).disabled=!game.user.can('FILES_BROWSE')
   for(const [key,label] of [['scale','Scale ×'],['offsetX','Right (ft)'],['offsetY','Forward (ft)'],['offsetZ','Up (ft)']]){
    const el=field(key,label)
    Object.assign(el,{type:'number',step:'any',min:key==='scale'?.1:-20,max:key==='scale'?4:20})
   }
  })
  sync()
 }
 add.onclick=()=>{
  const key=foundry.utils.randomID()
  open.add(key);rules.push({id:key,trigger:'dropdown',name:'Form '+(rules.length+1),threshold:50,hpMode:'percent',asset:''});paint()
 }
 box.addEventListener('invalid',e=>{box.open=true;e.target.closest('details').open=true},true)
 panel.closest('form')?.addEventListener('submit',validate,true)
 function validate(e){
  if(!box.isConnected)return
  const bad=rules.findIndex(r=>!valid(r))
  if(bad<0)return
  e.preventDefault();e.stopImmediatePropagation()
  box.open=list.children[bad].open=true
  ui.notifications.warn('Check the GLB, trigger, stage value and Dropdown name.')
 }
 paint()
}

export function installModelActions(playing){
 installGuards()
 const sheets=new Map()
 function render(app,root){
  const previous=root.querySelector('.kars-model-actions')
  const tab=root.querySelector('.tab[data-tab="actions"]')
  if(!tab||!playing()||!app.actor?.isOwner||app.isEditable===false){previous?.remove();return}
  const bound=app.token??app.options?.token
  const docs=bound?[bound.document??bound]:Array.from(canvas.scene.tokens)
  let panel
  for(const doc of docs){
   if(!canSelect(doc)||doc.actor!==app.actor)continue
   const rules=rulesOf(doc).filter(r=>r.trigger==='dropdown')
   if(!rules.length)continue
   if(!panel){panel=document.createElement('div');panel.className='kars-model-actions'}
   const label=node(panel,'label',bound?'Model':doc.name+' · Model')
   const select=node(label,'select')
   select.dataset.tokenId=doc.id
   select.add(new Option('Automatic',''))
   for(const rule of rules)select.add(new Option(rule.name,rule.id))
   const key=doc.flags[id].modelChoice
   select.value=rules.some(r=>r.id===key)?key:''
   select.dataset.choice=select.value
   select.onchange=async e=>{
    e.stopPropagation()
    const choice=select.value
    select.disabled=true
    try{
     if(playing()&&select.isConnected&&doc.actor===app.actor&&mayChoose(doc,choice))await doc.setFlag(id,'modelChoice',choice)
    }catch{ui.notifications.warn('Cannot change this token model.')}
    finally{if(root.isConnected)render(app,root)}
   }
  }
  if(panel&&previous?.isEqualNode(panel)&&!previous.querySelector(':disabled'))return
  previous?.remove()
  if(panel)tab.prepend(panel)
 }
 Hooks.on('renderActorSheet',(app,html)=>{
  const root=html?.querySelector?html:html?.[0]
  if(!root)return
  sheets.set(app,root);render(app,root)
 })
 Hooks.on('closeActorSheet',app=>sheets.delete(app))
 for(const hook of ['kars3dPlay','kars3dVisionMode','createToken','deleteToken','updateToken','updateActor','updateUser'])Hooks.on(hook,doc=>{
  for(const [app,root] of sheets){
   if(!root.isConnected)sheets.delete(app)
   else if(!hook.endsWith('Token')||doc.actor===app.actor)render(app,root)
  }
 })
}