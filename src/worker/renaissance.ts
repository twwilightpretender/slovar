import {bbiCodes,bbiDefinitions,activatorAnchors,activatorRefs,type LexHit,type LexResult} from '../core/renaissance';
import type {Reader} from '../readers/types';
export async function buildLexIndex(reader:Reader,kind:'bbi'|'activator',current:()=>boolean){
 const hits=new Map<string,LexHit[]>(),anchors=new Map<string,LexHit>(),ambiguous=new Set<string>();let definitions=new Map<string,string>(),scanned=0,failed=0,last=performance.now();
 for(let i=0;i<reader.headwords.length;i++){
  if(!current())throw Error('Источник изменился.');
  try{
   const html=await reader.read(i),h=reader.headwords[i],hit={entry:i,h};
   if(kind==='bbi'&&h==='\x60 Verb Patterns')definitions=bbiDefinitions(html);
   for(const k of kind==='bbi'?bbiCodes(html):activatorRefs(html)){let group=hits.get(k);if(!group)hits.set(k,group=[]);group.push(hit);}
   if(kind==='activator')for(const k of activatorAnchors(html)){const old=anchors.get(k);if(old&&old.entry!==i)ambiguous.add(k);else anchors.set(k,hit);}
   scanned++;
  }catch{failed++;}
  if(performance.now()-last>25){await new Promise(r=>setTimeout(r));last=performance.now();}
 }
 if(!current())throw Error('Источник изменился.');
 return {lookup(key:string):LexResult{
  return {title:key,definition:definitions.get(key),target:ambiguous.has(key)?undefined:anchors.get(key),ambiguous:ambiguous.has(key),hits:hits.get(key)??[],scanned,failed};
 },keys:[...definitions.keys()],stats:{scanned,failed,targets:anchors.size,referenced:hits.size,resolved:[...hits.keys()].filter(k=>anchors.has(k)&&!ambiguous.has(k)).length,ambiguous:ambiguous.size,definitions:definitions.size}};
}
