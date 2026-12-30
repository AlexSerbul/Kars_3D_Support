import {workerProps} from './environment.mjs'
import {geometry} from './navigation.mjs'
import {queries} from './queries.mjs'
let run,space
self.onmessage=({data})=>{
 if(data.map){workerProps(data.props);space=geometry(data.map);run=queries(data.map,space.clear);return}
 if(data.doors){space.doors(data.doors);run.doors(data.doors);return}
 const begin=performance.now(),result=run(data.input)
 result.workerMs=performance.now()-begin
 self.postMessage({seq:data.seq,result})
}
