import {toggleButton,isGhost} from './ghost.mjs'
import {activeEncounter} from './melee.mjs'
import {rules} from './rules.mjs'
import {id} from './scene.mjs'
import {distance} from './spatial.mjs'
const clamp=(v,max=100)=>Math.max(0,Math.min(v,max))
const node=(parent,tag,cls,text='')=>{
 const el=document.createElement(tag)
 el.className=cls;el.textContent=text;parent.append(el)
 return el
}

// The pinned token is the sole subject, regardless of canvas selection.
const adding=new WeakSet()
function canJoin(t){
 const d=t.document,c=game.combats.viewed
 if(isGhost(t)||!t.isOwner||!t.actor||d.inCombat||d.parent!==canvas.scene||canvas.tokens.get(t.id)!==t)return false
 if(!c)return game.user.isGM
 if(c.scene&&c.scene!==canvas.scene||c.combatants.some(a=>a.tokenId===t.id&&a.sceneId===canvas.scene.id))return false
 return t.actor.testUserPermission(game.user,'OWNER')
}
async function join(t,button){
 const doc=t.document
 if(!button.isConnected||adding.has(doc)||!canJoin(t))return
 adding.add(doc);button.disabled=true
 try{await doc.toggleCombatant({active:true})}
 catch(e){console.warn('Kars encounter',e);ui.notifications.warn('Foundry could not add this token to the encounter.')}
 finally{adding.delete(doc);button.disabled=false}
}

function turn(t){
 const c=activeEncounter()
 if(!c?.started||!c.turns.length)return
 const index=c.turns.findIndex(x=>x.token===t.document)
 if(index<0)return
 return [c.id,c.round-(index>c.turn?1:0)].join('-')
}
export function budget(t){
 const current=turn(t)
 if(!current)return
 const stored=t.document.getFlag(id,'budget')
 return rules?.budget(stored,current)
}
export async function change(t,actions=0,reaction=false){
 const old=budget(t)
 if(!t.isOwner||!old)return
 await t.document.setFlag(id,'budget',rules.changeBudget(old,actions,reaction))
}

function editHP(el,t){
 if(!t.isOwner||!el.classList.contains('pinned')||el.querySelector('input'))return
 const field=node(el,'input','hp-entry')
 field.value=rules.hp(t).value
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
  const hp=rules.hp(t)
  const delta=/^[+-]/.test(text)?Number(text):clamp(Number(text.replace('=','')),hp.max)-hp.value
  if(!delta||!Number.isSafeInteger(delta))return
  try{
   await rules.editHP(t,delta,/^[+-]/.test(text))
  }catch(e){console.error(e);ui.notifications.warn('The system could not update HP. Check the sheet.')}
 }
}
function icons(el,t,effects){
 if(!rules)return
 for(const [type,side] of [['condition',-1],['effect',1]]){
  let i=0
  const items=type==='effect'?effects:rules.icons(t,type)
  for(const item of items){
   const badge=node(el,'span','status-icon')
   const row=Math.floor(i/5),count=Math.min(5,items.length-row*5)
   const angle=(i%5-(count-1)/2)*.43/(1+row*.45)
   badge.style.setProperty('--dx',side*Math.cos(angle))
   badge.style.setProperty('--dy',Math.sin(angle))
   badge.style.setProperty('--row','calc('+row+' * var(--icon) * 1.18)')
   i++
   const img=node(badge,'img','art')
   img.src=rules.iconImage(item)
   const rank=rules.iconRank(item)
   if(Number.isFinite(rank))node(badge,'b','rank',rank)
   if(t.isOwner){
    badge.title=rules.iconTitle(item)
   }
  }
 }
}
export function paint(el,t,observer,body,pinned,view,canGhost){
 const hp=rules?.hp(t)
 const scale=n=>t.isOwner?n:Math.round(n/20)*20
 const pct=n=>scale(clamp(100*(n||0)/(hp?.max||1)))
 const health=pct(hp?.value)
 const range=observer&&observer!==t?distance(body(observer),body(t))+' ft':''
 const b=budget(t)
 const include=pinned&&canJoin(t)
 // Apply the token icon preference even when an owner can inspect the full item.
 const effects=rules?.icons(t,'effect').filter(item=>item.system?.tokenIcon?.show!==false)
 const signature=JSON.stringify([!!canGhost,include,view,pinned,t.isOwner,hp?.value,hp?.max,hp?.temp,range,b,
 rules?.signature(t),effects?.map(item=>item.id)])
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
  const native=view.advice?null:rules?.cover(t)
  const applied=(!rules?'':game.user.isGM||t.isOwner?native?'Native AC includes '+native.label+' +'+native.modifier:'No active native cover on AC':'Confirm native AC with GM')
  const detail=view.advice?.detail??[(view.cover||'No')+' cover'+(view.rulingCover!=null?' (GM ruling)':''),'Best eye '+r.visible+'/'+r.total+' visible','Physical line of effect '+r.effect+'/'+r.total,r.creature?'Intervening creature':'','Suggested '+(r.cover||'none'),applied,'Kars adds no modifier'].filter(Boolean).join(' · ')
  symbol('shield-halved',detail)
  if(view.state)symbol('user-ninja',view.state)
  if(view.reverse!==null)symbol(view.reverse?'eye':'eye-slash',view.reverse?'Reverse sight':'No reverse sight')
  if(view.flank)symbol('people-arrows','Flank from selected attacker')
 }
 icons(el,t,effects)
 if(pinned){
  const tools=node(el,'div','ring-tools')
  if(b){
   const glyphs=node(tools,'div','glyphs')
   for(let i=0;i<=rules.maxActions;i++){
    const available=i===0?b.reaction:i<=b.actions
    const btn=node(glyphs,'button',available?'':'spent',i?'◆':'↶')
    btn.title=(available?'Spend ':'Restore ')+(i?'action':'reaction')
    btn.onclick=()=>change(t,i?(available?-1:1):0,!i)
   }
  }
  if(view&&rules&&game.user.isGM){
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
  if(include){
   const add=node(tools,'button','add-encounter')
   add.title='Add to Encounter'
   add.setAttribute('aria-label',add.title)
   node(add,'i','fa-solid fa-swords')
   add.onclick=()=>join(t,add)
  }
  if(canGhost)toggleButton(node(tools,'button','kars-ghost-token'),t,true,canGhost)
  const settings=node(tools,'button','settings','⚙')
  settings.title='Token settings'
  settings.onclick=()=>t.document.sheet.render(true)
 }
}
