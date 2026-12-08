import type {Reader} from '../readers/types';
import {plainFast} from '../core/fold';
import type {LexHit,LexResult} from '../core/renaissance';
export async function buildOxford(reader:Reader,current:()=>boolean){
 const hits=new Map<string,LexHit[]>();let scanned=0,failed=0,last=performance.now();
 for(let i=0;i<reader.headwords.length;i++){
  if(!current())throw Error('Источник изменился.');
  try{const html=await reader.read(i),seen=new Set<string>();
   for(const m of html.matchAll(/<span class="ocd_co">([\s\S]*?)<\/span>/g)){const k=plainFast(m[1]).trim().normalize('NFC').toLowerCase();if(!k||k.length>160||seen.has(k))continue;seen.add(k);let g=hits.get(k);if(!g)hits.set(k,g=[]);g.push({entry:i,h:reader.headwords[i]});}
   scanned++;
  }catch{failed++;}
  if(performance.now()-last>25){await new Promise(r=>setTimeout(r));last=performance.now();}
 }
 if(!current())throw Error('Источник изменился.');
 return {lookup(key:string):LexResult{const k=key.normalize('NFC').trim().toLowerCase();return {title:'Oxford Collocations · '+key,definition:'Записи, содержащие этот явно размеченный сегмент сочетаемости. Не статистика корпуса и не автоматически восстановленные словосочетания.',hits:hits.get(k)??[],scanned,failed};},stats:{scanned,failed,segments:hits.size}};
}
