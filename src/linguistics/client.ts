import type {PlusData} from './en-plus';
import type {LexicalData} from './en-lex';
import type { Analysis, Association, LexicalEvidence, SynonymEntry } from './fr';
import type { LefffRow } from './valency';
import type { GermanAnalysis, germanLexicon as readGermanLexicon } from './de';
import type {EnglishAnalysis} from './en';
import type {ProfileLanguage,ReaderLemma} from './languages';
export type RequestKind='coverageLemmas'|'analyseLanguage'|'readerLemmasFor'|'evidence'|'government'|'associations'|'synonyms'|'deLexicon'|'enLexical'|'enPlus';
import type {ClassicalAnalysis} from './classics';
export interface AnalysisByLanguage{fr:Analysis[];de:GermanAnalysis[]|undefined;en:EnglishAnalysis[]|undefined;la:ClassicalAnalysis[]|undefined;grc:ClassicalAnalysis[]|undefined}
let worker: Worker | undefined;
let serial=0;
const pending=new Map<number,{ok:(value:any)=>void;fail:(reason:Error)=>void}>();
function query<T>(word:string|string[],kind:RequestKind,pos?:string,language?:ProfileLanguage):Promise<T>{
 if(!worker){
  const current=new Worker(new URL('./language.worker.ts',import.meta.url),{type:'module'});
  worker=current;
  current.onmessage=({data})=>{
   if(worker!==current)return;
   const request=pending.get(data.id);if(!request)return;
   pending.delete(data.id);if(data.error)request.fail(Error(data.error));else request.ok(data.value);
  };
  const failed=(e:Event)=>{
   if(worker!==current)return;
   for(const request of pending.values())request.fail(Error(e instanceof ErrorEvent?e.message:'Language worker message error'));
   pending.clear();current.terminate();worker=undefined;
  };
  current.onerror=failed;current.onmessageerror=failed;
 }
 const id=++serial;
 return new Promise((ok,fail)=>{
  pending.set(id,{ok,fail});
  try{worker!.postMessage({id,query:word,kind,pos,language,base:document.baseURI});}
  catch(error){pending.delete(id);fail(error instanceof Error?error:Error(String(error)));}
 });
}
export const analyseLanguage=<L extends ProfileLanguage>(language:L,word:string)=>query<AnalysisByLanguage[L]>(word,'analyseLanguage',undefined,language);
export const readerLemmasFor=(language:ProfileLanguage,word:string)=>query<ReaderLemma[]|undefined>(word,'readerLemmasFor',undefined,language);
export const analyse=(word:string)=>analyseLanguage('fr',word);
export const verbEvidence=(word:string)=>query<LexicalEvidence>(word,'evidence');
export const government=(word:string,pos:string)=>query<LefffRow[]|undefined>(word,'government',pos);
export const associations=(word:string,pos:string)=>query<Association[]|undefined>(word,'associations',pos);
export const synonyms=(word:string)=>query<SynonymEntry[]|undefined>(word,'synonyms');
export const readerLemmas=(word:string)=>readerLemmasFor('fr',word);
export const deAnalyse=(word:string)=>analyseLanguage('de',word);
export const deReaderLemmas=(word:string)=>readerLemmasFor('de',word);
export const deLexicon=(word:string)=>query<Awaited<ReturnType<typeof readGermanLexicon>>>(word,'deLexicon');

export const enLexical=<K extends keyof LexicalData>(word:string,kind:K)=>query<LexicalData[K]|undefined>(word,'enLexical',kind);

export const enPlus=<K extends keyof PlusData>(word:string,kind:K)=>query<PlusData[K]|undefined>(word,'enPlus',kind);

export const coverageLemmas=(words:string[])=>query<import('./en').CoverageLemmas|undefined>(words,'coverageLemmas');
