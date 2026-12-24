// One optional system provider per browser. Register from the setup hook.
export let rules=null
const methods='supported attach creature character mobile unknown state condition reach enemy ally alliance canAttack canAct reactive provokes speed rate limit repeatable canFlank flanking hp icons iconImage iconRank iconTitle cover signature budget changeBudget editHP template'.split(' ')
export function registerRules(adapter){
 if(rules)return rules===adapter
 if(adapter?.version!==1||methods.some(k=>typeof adapter[k]!=='function')||
    !Number.isInteger(adapter.maxActions)||adapter.maxActions<1||
    !Number.isFinite(adapter.triggerFeet)||adapter.triggerFeet<=0||
    !adapter.modeLabels||!adapter.templateSelector||!adapter.supported())return false
 rules=adapter
 return true
}
