import {id} from './scene.mjs'
import {distance} from './spatial.mjs'
const clamp=(v,max=100)=>Math.max(0,Math.min(v,max))
const node=(parent,tag,cls,text='')=>{
 const el=document.createElement(tag)
 el.className=cls;el.textContent=text;parent.append(el)
 return el
}

function turn(t){
 const c=game.combat
 if(!c?.started||!c.turns.length)return
 const index=c.turns.findIndex(x=>x.token===t.document)
 if(index<0)return
 return [c.id,c.round-(index>c.turn?1:0)].join('-')
}
export function budget(t){
 const current=turn(t)
 if(!current)return
 const stored=t.document.getFlag(id,'budget')
 return stored?.turn===current?stored:{turn:current,actions:3,reaction:true}
}
export async function change(t,actions=0,reaction=false){
 const old=budget(t)
 if(!t.isOwner||!old)return
 await t.document.setFlag(id,'budget',{...old,actions:clamp(old.actions+actions,3),reaction:reaction?!old.reaction:old.reaction})
}

function editHP(el,t){
 if(!t.isOwner||!el.classList.contains('pinned')||el.querySelector('input'))return
 const field=node(el,'input','hp-entry')
 field.value=t.actor.system.attributes.hp.value
 field.title='Set HP or enter +healing or -damage'
 field.focus();field.select()
 field.onkeydown=e=>{
  e.stopPropagation()
  if(e.key==='Escape'){field.onblur=null;field.remove()}
  if(e.key==='Enter')field.blur()
 }
 field.onblur=async()=>{
  const text=field.value.trim()
  field.remove()
  if(!/^(?:[=+-])?\d+$/.test(text)||!t.isOwner||!t.document.parent)return
  const hp=t.actor.system.attributes.hp
  const delta=/^[+-]/.test(text)?Number(text):clamp(Number(text.replace('=','')),hp.max)-hp.value
  if(!delta||!Number.isSafeInteger(delta))return
  try{
   if(/^[+-]/.test(text)){
    await t.actor.applyDamage({damage:-delta,token:t,final:true})
   }else{
    await t.actor.update({'system.attributes.hp.value':hp.value+delta})
    await ChatMessage.create({content:'HP '+hp.value+' → '+(hp.value+delta),whisper:game.users.filter(u=>t.actor.testUserPermission(u,'OWNER')).map(u=>u.id)})
   }
  }catch(e){console.error(e);ui.notifications.warn('PF2e could not update HP. Check the sheet.')}
 }
}
function icons(el,t){
 const a=t.actor
 for(const [type,side] of [['condition',-1],['effect',1]]){
  let i=0
  const items=(a.itemTypes[type]??[]).filter(item=>item.active!==false&&!item.isExpired&&(t.isOwner||item.isIdentified!==false&&!item.system.unidentified&&item.system.tokenIcon?.show!==false))
  for(const item of items){
   const badge=node(el,'span','status-icon')
   const row=Math.floor(i/5),count=Math.min(5,items.length-row*5)
   const angle=(i%5-(count-1)/2)*.43/(1+row*.45)
   badge.style.setProperty('--dx',side*Math.cos(angle))
   badge.style.setProperty('--dy',Math.sin(angle))
   badge.style.setProperty('--row','calc('+row+' * var(--icon) * 1.18)')
   i++
   const img=node(badge,'img','art')
   img.src=item.img
   const rank=item.value??item.badge?.value
   if(Number.isFinite(rank))node(badge,'b','rank',rank)
   if(t.isOwner){
    const text=new DOMParser().parseFromString(item.system.description?.value??'','text/html').body.textContent
    badge.title=[item.name,item.remainingDuration?.remaining!=null?item.remainingDuration.remaining+' s':'',item.system.context?.origin?.actor?fromUuidSync(item.system.context.origin.actor)?.name:'',text].filter(Boolean).join('\n')
   }
  }
 }
}
export function paint(el,t,observer,body,pinned,view){
 const hp=t.actor.system.attributes?.hp
 const scale=n=>t.isOwner?n:Math.round(n/20)*20
 const pct=n=>scale(clamp(100*(n||0)/(hp?.max||1)))
 const health=pct(hp?.value)
 const range=observer&&observer!==t?distance(body(observer),body(t)).toFixed(1)+' ft':''
 const b=budget(t)
 const signature=JSON.stringify([view,pinned,t.isOwner,hp?.value,hp?.max,hp?.temp,range,b,
 ...['condition','effect'].flatMap(type=>(t.actor.itemTypes[type]??[]).map(i=>[i.id,i._stats?.modifiedTime,i.active,i.isExpired,i.badge?.value]))])
 if(el.signature===signature)return
 el.signature=signature
 el.replaceChildren()
 el.classList.toggle('pinned',pinned)
 if(hp?.max){
  el.style.setProperty('--health',health+'%')
  el.style.setProperty('--temp',pct(hp.temp)+'%')
  el.style.setProperty('--hue',health*1.15)
  const bar=node(el,'span','life',t.isOwner?hp.value+'/'+hp.max+(hp.temp?' +'+hp.temp:''):'')
  if(pinned){bar.title='Edit HP · +heal / -damage / =set';bar.onclick=()=>editHP(el,t)}
 }
 if(range)node(el,'span','range',range)
 if(view){
  const row=node(el,'div','perspective')
  const symbol=(icon,tip)=>{
   const badge=node(row,'span','')
   node(badge,'i','fa-solid fa-'+icon)
   badge.title=tip
  }
  const r=view.record
  const native=t.actor.system.attributes?.ac?.modifiers?.find(m=>m.enabled&&/cover/.test(m.slug))
  const applied=game.user.isGM||t.isOwner?native?'Native AC includes '+native.label+' +'+native.modifier:'No active native cover on AC':'Confirm native AC with GM'
  const detail=[(view.cover||'No')+' cover'+(view.rulingCover!=null?' (GM ruling)':''),'Best eye '+r.visible+'/'+r.total+' visible','Physical line of effect '+r.effect+'/'+r.total,r.creature?'Intervening creature':'','Suggested '+(r.cover||'none'),applied,'Kars adds no modifier'].filter(Boolean).join(' · ')
  symbol('shield-halved',detail)
  if(view.state)symbol('user-ninja',view.state)
  if(view.reverse!==null)symbol(view.reverse?'eye':'eye-slash',view.reverse?'Reverse sight':'No reverse sight')
  if(view.flank)symbol('people-arrows','Flank from selected attacker')
 }
 icons(el,t)
 if(pinned){
  const tools=node(el,'div','ring-tools')
  if(b){
   const glyphs=node(tools,'div','glyphs')
   for(let i=0;i<4;i++){
    const available=i===0?b.reaction:i<=b.actions
    const btn=node(glyphs,'button',available?'':'spent',i?'◆':'↶')
    btn.title=(available?'Spend ':'Restore ')+(i?'action':'reaction')
    btn.onclick=()=>change(t,i?(available?-1:1):0,!i)
   }
  }
  if(view&&game.user.isGM){
   const grade=view.rulingCover
   const correction=node(tools,'button','cover-rule',grade==null?'Cover':grade||'None')
   correction.title='Cover ruling · Auto / None / Lesser / Standard / Greater'
   correction.onclick=async()=>{
    const key='flags.'+id+'.cover.',grades=['','Lesser','Standard','Greater']
    const next=grades[grades.indexOf(grade)+1]
    await t.document.update(next==null?{[key+'-='+observer.id]:null}:{[key+observer.id]:next})
   }
   const rule=node(tools,'button','flank-rule',view.ruling===undefined?'Auto':view.ruling?'Flank':'No flank')
   rule.title='Flank override for the selected attacker · Auto / Flank / No flank'
   rule.onclick=async()=>{
    const key='flags.'+id+'.flank.'
    await t.document.update(view.ruling===false?{[key+'-='+observer.id]:null}:{[key+observer.id]:view.ruling===undefined})
   }
  }
  const settings=node(tools,'button','settings','⚙')
  settings.title='Token settings'
  settings.onclick=()=>t.document.sheet.render(true)
 }
}
