import type { Analysis, Association, LexicalEvidence, SynonymEntry, readerLemmas as readLemmas } from './fr';
import type { LefffRow } from './valency';
import type { GermanAnalysis, germanReaderLemmas as readGermanLemmas, germanLexicon as readGermanLexicon } from './de';
export type RequestKind = 'analyse'|'evidence'|'government'|'associations'|'synonyms'|'readerLemmas'|'deAnalyse'|'deReaderLemmas'|'deLexicon';
let worker: Worker | undefined;
let serial = 0;
const pending = new Map<number,{ok:(value:any)=>void; fail:(reason:Error)=>void}>();
function query<T>(word:string, kind:RequestKind, pos?:string):Promise<T> {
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
    worker!.postMessage({id,query:word,kind,pos,base:document.baseURI});
  });
}
export const analyse=(word:string)=>query<Analysis[]>(word,'analyse');
export const verbEvidence=(word:string)=>query<LexicalEvidence>(word,'evidence');
export const government=(word:string,pos:string)=>query<LefffRow[] | undefined>(word,'government',pos);
export const associations=(word:string,pos:string)=>query<Association[] | undefined>(word,'associations',pos);
export const synonyms=(word:string)=>query<SynonymEntry[] | undefined>(word,'synonyms');
export const readerLemmas=(word:string)=>query<Awaited<ReturnType<typeof readLemmas>>>(word,'readerLemmas');

export const deAnalyse=(word:string)=>query<GermanAnalysis[]|undefined>(word,'deAnalyse');
export const deReaderLemmas=(word:string)=>query<Awaited<ReturnType<typeof readGermanLemmas>>>(word,'deReaderLemmas');

export const deLexicon=(word:string)=>query<Awaited<ReturnType<typeof readGermanLexicon>>>(word,'deLexicon');
