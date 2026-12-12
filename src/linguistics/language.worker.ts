import {englishPlus,type PlusData} from './en-plus';
import {classicalModule} from './classics';
import {englishLexical,type LexicalData} from './en-lex';
import { analyse, verbEvidence, government, associations, synonyms, readerLemmas } from './fr';
import { setFolder } from './package';
import { analyseGerman, germanReaderLemmas, germanLexicon } from './de';
import { analyseEnglish, englishReaderLemmas, englishCoverageLemmas } from './en';
import type { RequestKind,AnalysisByLanguage } from './client';
import {isProfileLanguage,type ProfileLanguage,type ReaderLemma} from './languages';

type WorkerModule<L extends ProfileLanguage>={
 analyse:(base:string,word:string)=>Promise<AnalysisByLanguage[L]>;
 lemmas:(base:string,word:string)=>Promise<ReaderLemma[]|undefined>;
};
const modules:{[L in ProfileLanguage]:WorkerModule<L>}={
 la:classicalModule('la'),grc:classicalModule('grc'),
 fr:{analyse:(_,word)=>analyse(word),lemmas:(_,word)=>readerLemmas(word)},
 de:{analyse:analyseGerman,lemmas:germanReaderLemmas},
 en:{analyse:analyseEnglish,lemmas:englishReaderLemmas},
};
const operations={evidence:verbEvidence,government,associations,synonyms};
self.onmessage=async(e:MessageEvent<{id:number;base:string;query:string|string[];pos?:string;kind:RequestKind;language?:ProfileLanguage}>)=>{
 const {id,base,query,kind,pos='',language}=e.data;
 try{
  setFolder(base);
  let value:unknown;
  if(kind==='coverageLemmas'){if(!Array.isArray(query)||query.length>256||query.some(w=>typeof w!=='string'||w.length>512))throw Error('Invalid batch');value=await englishCoverageLemmas(base,query);}
  else if(typeof query!=='string')throw Error('Invalid language query');
  else if(kind==='analyseLanguage'||kind==='readerLemmasFor'){
   if(!isProfileLanguage(language))throw Error('Неизвестный язык');
   const m=modules[language];value=await (kind==='analyseLanguage'?m.analyse(base,query):m.lemmas(base,query));
  }else if(kind==='deLexicon')value=await germanLexicon(base,query);
  else if(kind==='enLexical')value=await englishLexical(base,query,pos as keyof LexicalData);
  else if(kind==='enPlus')value=await englishPlus(base,query,pos as keyof PlusData);
  else value=await operations[kind](query,pos);
  self.postMessage({id,value});
 }catch(error){self.postMessage({id,error:String(error)});}
};
