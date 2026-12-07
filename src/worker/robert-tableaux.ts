import {tableauRefs,type TableauIndex} from '../core/robert-tableaux';
import type {Reader} from '../readers/types';
export async function buildTableaux(reader:Reader,current:()=>boolean):Promise<TableauIndex>{
 const groups=new Map<string,Map<string,number>>();
 let failed=0,scanned=0,last=performance.now();
 for(let i=0;i<reader.headwords.length;i++){
  if(!current())throw Error('Источник изменился.');
  try{
   const html=await reader.read(i);
   for(const title of tableauRefs(html)){
    let words=groups.get(title);if(!words)groups.set(title,words=new Map());
    const h=reader.headwords[i];if(!words.has(h))words.set(h,i);
   }
   scanned++;
  }catch{failed++;}
  if(performance.now()-last>25){await new Promise(r=>setTimeout(r));last=performance.now();}
 }
 if(!current())throw Error('Источник изменился.');
 return {scanned,failed,groups:[...groups].map(([title,words])=>({title,words:[...words].map(([h,entry])=>({h,entry})).sort((a,b)=>a.h.localeCompare(b.h,'fr'))})).sort((a,b)=>a.title.localeCompare(b.title,'fr'))};
}
