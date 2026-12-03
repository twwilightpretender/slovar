import { analyse, verbEvidence, government, associations, synonyms, readerLemmas } from './fr';
import { setFolder } from './package';
import { analyseGerman, germanReaderLemmas, germanLexicon } from './de';
import type { RequestKind } from './client';

const operations = {analyse, evidence:verbEvidence, government, associations, synonyms, readerLemmas};
self.onmessage = async (e: MessageEvent<{id:number; base:string; query:string; pos?:string; kind:RequestKind}>) => {
  const {id, base, query, kind, pos = ''} = e.data;
  try {
    setFolder(base);
    const value=kind==='deAnalyse'?await analyseGerman(base,query):kind==='deReaderLemmas'?await germanReaderLemmas(base,query):kind==='deLexicon'?await germanLexicon(base,query):await operations[kind](query,pos);
    self.postMessage({id,value});
  } catch (error) { self.postMessage({id,error:String(error)}); }
};
