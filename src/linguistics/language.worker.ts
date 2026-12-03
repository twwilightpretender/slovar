import { analyse, verbEvidence, government, associations, synonyms, readerLemmas } from './fr';
import { setFolder } from './package';
import type { RequestKind } from './client';

const operations = {analyse, evidence:verbEvidence, government, associations, synonyms, readerLemmas};
self.onmessage = async (e: MessageEvent<{id:number; base:string; query:string; pos?:string; kind:RequestKind}>) => {
  const {id, base, query, kind, pos = ''} = e.data;
  try {
    setFolder(base);
    self.postMessage({id, value:await operations[kind](query,pos)});
  } catch (error) { self.postMessage({id,error:String(error)}); }
};
