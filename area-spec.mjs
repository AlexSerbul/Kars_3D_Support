export const areaKinds=['burst','emanation','line','cone','cube','cylinder','ring','square']
export const dimension=x=>Number.isFinite(x)&&x>0&&x<=500
export function supportsArea(spec){
 if(!spec||!areaKinds.includes(spec.kind)||!dimension(spec.size))return false
 if(spec.range!=null&&(!Number.isFinite(spec.range)||spec.range<0))return false
 if(spec.width!=null&&(spec.kind!=='line'||!dimension(spec.width)))return false
 if(spec.height!=null&&(!needsHeight(spec.kind)||!dimension(spec.height)))return false
 if(spec.kind==='ring'){
  if(!Number.isFinite(spec.innerRadius)||spec.innerRadius<0||spec.innerRadius>=spec.size)return false
 }else if(spec.innerRadius!=null)return false
 return true
}
export function currentToken(t,allowed,validate){
 try{return !!(canvas.ready&&t?.document?.parent===canvas.scene&&canvas.tokens.get(t.id)===t&&t.isOwner&&
  t.document.canUserModify(game.user,'update')&&allowed(t)&&(!validate||validate()===true))}
 catch{return false}
}

export const needsHeight=k=>['ring','square','cylinder'].includes(k)
export const placed=k=>needsHeight(k)||k==='cube'||k==='burst'
export function validArea(a){
 if(!a||!areaKinds.includes(a.kind)||!Number.isFinite(a.length)||a.length<=0||a.length>600)return false
 if(needsHeight(a.kind)&&!dimension(a.height))return false
 if(a.kind==='ring'&&(!Number.isFinite(a.innerRadius)||a.innerRadius<0||a.innerRadius>=a.length))return false
 if(a.kind==='line'&&a.width!=null&&!dimension(a.width))return false
 return [a.origin,a.aim].every(p=>['x','y','z'].every(k=>Number.isFinite(p?.[k])&&Math.abs(p[k])<=100000))
}
