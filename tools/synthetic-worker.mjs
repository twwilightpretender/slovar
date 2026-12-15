// Execute the bundled production message handler in-process. No simulated IndexedDB.
import {rolldown} from 'rolldown';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
export const baseline='3815c1d242ebc0895be2d244523f8066268c1f51';
let instance=0;
export async function syntheticWorker(useBaseline=false,revision){
 const entry='src/worker/engine.worker.ts';
 const revisionPaths=[entry,'src/worker/fuzzy-distance.ts','src/core/normalize.ts'];
 let usedBaseline=false;
 // Read only the published worker entry. Its reader and normalization dependencies
 // are shared unless the comparison targets a revision of the search changes.
 const plugins=useBaseline||revision?[{name:'published-worker',load(id){
  const path=(revision?revisionPaths:[entry]).find(path=>resolve(id)===resolve(path));
  if(path){
   if(path===entry)usedBaseline=true;
   return execFileSync('git',['show',(revision??baseline)+':'+path],{encoding:'utf8'});
  }
 }}]:[];
 const bundle=await rolldown({input:entry,plugins});
 const {output}=await bundle.generate({format:'esm'});await bundle.close();
 if((useBaseline||revision)&&!usedBaseline)throw Error('Published worker source was not bundled');
 let seq=0;
 const pending=new Map(),progress=new Map();
 globalThis.self={postMessage(message){
  if(message.t==='dict')return;
  if(message.t==='diagnostic-progress'){progress.get(message.id)?.(message);return;}
  const req=pending.get(message.id);if(!req)return;
  pending.delete(message.id);progress.delete(message.id);
  if(message.t==='fail')req.reject(Error(message.message));else req.resolve(message);
 }};
 await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64')+'#worker-'+(++instance));
 return {call(message,onProgress){
  const id=++seq;
  return new Promise((resolve,reject)=>{
   pending.set(id,{resolve,reject});if(onProgress)progress.set(id,onProgress);
   void self.onmessage({data:{...message,id}});
  });
 },cancel(id){void self.onmessage({data:{t:'diagnostic-cancel',id}});}};
}
