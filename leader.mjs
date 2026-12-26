// The shader affects the colour pass alone. Shadow depth keeps the full tree.
// Rows are sorted by the height at which the observer reaches their crown.
export function taper(mesh,spec){
 const mat=mesh.material,prior=mat.onBeforeCompile,show={value:0}
 mat.customProgramCacheKey=()=> 'kars-leader-cut-1'
 mat.onBeforeCompile=(shader,renderer)=>{
  prior.call(mat,shader,renderer)
  shader.uniforms.wholeRows=show
  shader.vertexShader='uniform float wholeRows; varying float barkCut;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   float row=0.;
   #ifdef USE_INSTANCING
    row=float(gl_InstanceID);
   #endif
   barkCut=row<wholeRows?0.:smoothstep(.235,.505,position.y/${(spec.tree.baseFeet*.3048).toFixed(6)});
  `)
  shader.fragmentShader='varying float barkCut;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
   #include <clipping_planes_fragment>
   if(barkCut>0.){
    float threshold=fract(52.982*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
    if(barkCut>=threshold)discard;
   }
  `)
 }
 return show
}
