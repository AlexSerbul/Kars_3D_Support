// Heights are in world feet. The upper bound belongs to the shorter class.
export function treeClass(feet){
 if(!Number.isFinite(feet)||feet<=0||feet>60.0000001)return null
 return feet<=20.0000001?'Small':feet<=40.0000001?'Medium':'Large'
}
export function treeHeight(meta,scale){
 return Math.round(meta.baseFeet*scale*1e6)/1e6
}
export function crownLine(meta,scale,ground){
 if(!meta)return -Infinity
 const height=treeHeight(meta,scale)
 // Keep smaller trees intact at every camera height, including scaled instances.
 if(!(height>40.0000001))return -Infinity
 return ground+.5*height
}
