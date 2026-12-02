import type { Analysis, LexicalEvidence } from './fr';
let worker: Worker | undefined;
let serial = 0;
const pending = new Map<number,{ok:(value:any)=>void; fail:(reason:Error)=>void}>();
function query<T>(word:string, tags:boolean):Promise<T> {
  if(!worker){
    worker = new Worker(new URL('./language.worker.ts',import.meta.url),{type:'module'});
    worker.onmessage = ({data})=>{
      const request=pending.get(data.id);
      if(!request)return;
      pending.delete(data.id);
      if(data.error) request.fail(Error(data.error)); else request.ok(data.value);
    };
    worker.onerror = e=>{
      for(const request of pending.values())request.fail(Error(e.message));
      pending.clear();worker?.terminate();worker=undefined;
    };
  }
  const id=++serial;
  return new Promise((ok,fail)=>{
    pending.set(id,{ok,fail});
    worker!.postMessage({id,query:word,tags,base:document.baseURI});
  });
}
export const analyse=(word:string)=>query<Analysis[]>(word,false);
export const verbEvidence=(word:string)=>query<LexicalEvidence>(word,true);
