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
// Project height and footprint separately so tall figures keep their badges close.
export function placeRing(el,p,bottom,radius,baseY=null){
 const height=Math.abs(bottom[1]-p[1])
 // Keep controls at a fixed CSS size. Only the anchors follow the projection.
 const size=32
 const side=Math.max(size*2.78,radius+size*.5+6,height*.77)
 const r=Math.max(side*.81+size*.82+15,height*.9+28)
 el.style.setProperty('--icon',size+'px')
 el.style.setProperty('--side',side+'px')
 el.style.setProperty('--r',r+'px')
 el.style.left=p[0]+'px'
 const center=p[1]*.6+bottom[1]*.4
 el.style.top=center+'px'
 if(baseY!=null)el.style.setProperty('--base-bottom',(baseY-center)+'px')
 // Wrap lower icons before they reach the pinned controls at distant zoom.
 const limit=baseY==null?Infinity:baseY-center-size*.32
 layoutIcons(el,side,Math.min(side*.81,limit))
}
function layoutIcons(el,side,limit){
 if(el.iconSide===side&&el.iconLimit===limit)return
 el.iconSide=side
 el.iconLimit=limit
 // Fixed chord length keeps adjacent badge centers 41 CSS pixels apart.
 // Each overflow arc starts at the same height and clears the toolbar.
 const gap=41
 let radius,angle,step,end
 for(const badge of el.badges??[]){
  if(badge.index===0||angle>end){
   radius=badge.index===0?side:radius+gap
   angle=-Math.asin(side*.81/radius)
   step=2*Math.asin(gap/(2*radius))
   end=Math.asin(limit/radius)
  }
  badge.style.setProperty('--dx',badge.sign*radius*Math.cos(angle)/side)
  badge.style.setProperty('--dy',radius*Math.sin(angle)/side)
  angle+=step
 }
}
function tool(parent,cls,icon,label){
 const btn=node(parent,'button',cls)
 btn.type='button'
 btn.title=label
 btn.setAttribute('aria-label',label)
 node(btn,'i','fa-solid fa-'+icon).setAttribute('aria-hidden','true')
 return btn
}
function icons(el,t,effects){
 if(!rules)return
 for(const [type,side] of [['condition',-1],['effect',1]]){
  let i=0
  const items=type==='effect'?effects:rules.icons(t,type)
  for(const item of items){
   const badge=node(el,'span','status-icon')
   badge.index=i++
   badge.sign=side
   el.badges.push(badge)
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
 el.badges=[]
 icons(el,t,effects)
 const side=el.iconSide??89
 el.iconSide=null
 layoutIcons(el,side,el.iconLimit??side*.81)
 if(pinned){
  const tools=node(el,'div','ring-tools')
  if(b){
   const glyphs=node(tools,'div','glyphs')
   for(let i=0;i<=rules.maxActions;i++){
    const available=i===0?b.reaction:i<=b.actions
    const btn=tool(glyphs,available?'':'spent',i?'diamond':'rotate-left',
     (available?'Spend ':'Restore ')+(i?'action':'reaction'))
    btn.onclick=()=>change(t,i?(available?-1:1):0,!i)
   }
  }
  if(view&&rules&&game.user.isGM){
   const grade=view.rulingCover
   const correction=tool(tools,'cover-rule','shield-halved',
    'Cover ruling · '+(grade==null?'Auto':grade||'None')+' · Cycle Auto / None / Lesser / Standard / Greater')
   if(grade==='')correction.classList.add('denied')
   if(grade){
    const level=['Lesser','Standard','Greater'].indexOf(grade)+1
    const dots=node(correction,'span','grade')
    for(let i=0;i<level;i++)node(dots,'span','')
   }
   correction.onclick=async()=>{
    const key='flags.'+id+'.cover.',grades=['','Lesser','Standard','Greater']
    const next=grades[grades.indexOf(grade)+1]
    await t.document.update(next==null?{[key+'-='+observer.id]:null}:{[key+observer.id]:next})
   }
   const rule=tool(tools,'flank-rule','people-arrows',
    'Flank override for selected attacker · '+(view.ruling===undefined?'Auto':view.ruling?'Flank':'No flank')+' · Cycle Auto / Flank / No flank')
   if(view.ruling!==undefined)rule.classList.add(view.ruling?'forced':'denied')
   rule.onclick=async()=>{
    const key='flags.'+id+'.flank.'
    await t.document.update(view.ruling===false?{[key+'-='+observer.id]:null}:{[key+observer.id]:view.ruling===undefined})
   }
  }
  if(include){
   const add=tool(tools,'add-encounter','swords','Add to Encounter')
   add.onclick=()=>join(t,add)
  }
  if(canGhost)toggleButton(node(tools,'button','kars-ghost-token'),t,true,canGhost)
  const settings=tool(tools,'settings','gear','Token settings')
  settings.onclick=()=>t.document.sheet.render(true)
 }
}
