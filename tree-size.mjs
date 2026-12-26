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
 // Pre-existing oversized items keep their transforms. Treat them like the tallest class.
 return height>40?ground+.5*height:-Infinity
}
