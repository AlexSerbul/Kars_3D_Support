// One byte per square foot. Store it in the otherwise unused alpha of the
// grass normal/roughness layer. CPU scatter uses the same linear filtering.
let field
export function pasture(){
 if(field)return field
 const n=512
 field=new Uint8Array(n*n)
 let state=0x5e3d4501
 function grid(period){
  const size=n/period,g=new Float32Array(size*size)
  for(let i=0;i<g.length;i++){
   state=(Math.imul(state,1664525)+1013904223)>>>0
   g[i]=state/2147483648-1
  }
  return g
 }
 function noise(g,mask,x,z){
   const size=mask+1
   const i=Math.floor(x),j=Math.floor(z),a=i&mask,b=(i+1)&mask,c=(j&mask)*size,d=((j+1)&mask)*size
   let u=x-i,v=z-j
   u*=u*(3-2*u);v*=v*(3-2*v)
   return (1-v)*(g[c+a]*(1-u)+g[c+b]*u)+v*(g[d+a]*(1-u)+g[d+b]*u)
 }
 // Four regular layers reuse the same interpolation weights across a row.
 function strip(g,period){
  const size=n/period,mask=size-1,out=new Float64Array(n)
  const weights=new Float64Array(period)
  for(let i=0;i<period;i++){
   const t=(i+.5)/period
   weights[i]=t*t*(3-2*t)
  }
  return j=>{
   const row=Math.floor(j/period),c=row*size,d=((row+1)&mask)*size,v=weights[j%period]
   let k=0
   for(let a=0;a<size;a++){
    const b=(a+1)&mask
    const x0=g[c+a],x1=g[c+b],y0=g[d+a],y1=g[d+b]
    for(let t=0;t<period;t++){
     const u=weights[t]
     out[k++]=(1-v)*(x0*(1-u)+x1*u)+v*(y0*(1-u)+y1*u)
    }
   }
   return out
  }
 }
 const wide=grid(32),bend=grid(16),drift=grid(8),fine=grid(4),edge=grid(2)
 const warp=strip(bend,16),wind=strip(drift,8),specks=strip(fine,4),fringe=strip(edge,2)
 for(let j=0;j<n;j++){
  const A=warp(j),B=wind(j),C=specks(j),D=fringe(j)
  for(let i=0;i<n;i++){
   const x=i+.5,z=j+.5,a=A[i],b=B[i],c=C[i]
   const u=x+7*a+2*b,v=z+6*b+1.4*c
   const growth=.50*noise(wide,15,u/32,v/32)+.31*noise(bend,31,(u+v)/16,v/16)+.18*b+.12*c+.08*D[i]
   field[j*n+i]=Math.round(Math.min(255,Math.max(0,128+growth*194)))
  }
 }
 return field
}
export function growthAt(x,z){
 const f=pasture(),i=Math.floor(x-.5),j=Math.floor(z-.5)
 const a=i&511,b=(i+1)&511,c=(j&511)*512,d=((j+1)&511)*512
 const u=x-.5-i,v=z-.5-j
 return ((1-v)*(f[c+a]*(1-u)+f[c+b]*u)+v*(f[d+a]*(1-u)+f[d+b]*u))/255
}
