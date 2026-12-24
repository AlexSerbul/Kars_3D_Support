// A provider may restrict already authorized subjects. Combine each
// observer's geometric and presentation decisions before taking the union.
export function eligibility(subject,observers,sees,provider){
 if(!provider?.identifiable)return 'identified'
 let known=false
 for(const observer of observers.length?observers:[null]){
  if(observer&&!sees(observer,subject))continue
  if(provider.identifiable(observer,subject)===true)return 'identified'
  if(provider.located?.(observer,subject)===true)known=true
 }
 return known?'location':'none'
}

export function activeObservers(tokens,preview){
 const owned=tokens.filter(t=>preview?t.controlled:t.isOwner)
 const selection=owned.filter(t=>t.controlled)
 return selection.length?selection:owned
}

export function readSight(cache,from,to,a,b,count){
 const sees=cache.peek(from,to,a,b,count)
 return typeof sees==='boolean'?Object.freeze({sees}):null
}
