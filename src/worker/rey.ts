import type {Reader} from '../readers/types';
import {plainFast} from '../core/fold';
import type {LexHit,LexResult} from '../core/renaissance';
export const reySections=['À propos','Préface','Signes conventionnels','Chronologie','Éléments bibliographiques','Avant-propos','Principaux collaborateurs'];
const markers=['▲','ֆ','¶','?','±','☎','▒'];
export async function buildRey(reader:Reader,current:()=>boolean){
 const hits=new Map<string,LexHit[]>(),sections=new Map<string,LexHit>(),targets=new Map<string,LexHit[]>(),descriptions=new Map<string,string>();
 let scanned=0,failed=0,last=performance.now();
 function add(k:string,hit:LexHit){let group=hits.get(k);if(!group)hits.set(k,group=[]);if(group.at(-1)?.entry!==hit.entry)group.push(hit);}
 for(let i=0;i<reader.headwords.length;i++){
  if(!current())throw Error('Источник изменился.');
  try{
   const h=reader.headwords[i],html=await reader.read(i),hit={h,entry:i};
   if(reySections.includes(h)){sections.set(h,hit);if(h==='Signes conventionnels')for(const m of html.matchAll(/<div class="m m2">([\s\S]*?)<\/div>/g)){const line=plainFast(m[1]).trim(),k=line.match(/^([▲ֆ¶?±])\s*=/)?.[1];if(k)descriptions.set(k,line);} }
   else {
    // Match origin markers only at the start of the entry or numbered
    // homonym header, not question marks or symbols in ordinary prose.
    for(const m of html.matchAll(/(?:<span class="c-dimgray">[^<]*<\/span>|<span class="c-blue"><b>\d+\.<\/b><\/span>)(?:\s|<div class="m m[12]">|<\/div>)*([▲ֆ¶?±☎▒])(?=\s|<|$)/gu))add('origin:'+m[1],hit);
    // The short arrow-only entries express explicit family redirects, not
    // all historical relationships described in prose.
    const ref=html.match(/^<div class="m m1"><span class="c-dimgray">[^<]*<\/span><div class="m m2">\s*→\s*<a class="ref" data-w="([^"]+)">[^<]*<\/a>\s*<\/div><\/div>\s*$/u);
    if(ref){const target=plainFast(ref[1]);add('family:'+target,hit);let t=targets.get(h);if(!t)targets.set(h,t=[]);t.push({h:target,entry:-1});}
   }
   scanned++;
  }catch{failed++;}
  if(performance.now()-last>25){await new Promise(r=>setTimeout(r));last=performance.now();}
 }
 if(!current())throw Error('Источник изменился.');
 return {async lookup(key:string):Promise<LexResult>{
  if(key==='rey-home')return {title:'Histoire des mots',hits:[...sections.values()],options:markers.filter(k=>hits.has('origin:'+k)).map(k=>({key:'origin:'+k,label:descriptions.get(k)?.split('. ')[0]||k})),scanned,failed};
  const section=sections.get(key);
  if(section){const html=await reader.read(section.entry);const rows=[...html.matchAll(/<div class="m m2">([\s\S]*?)<\/div>/g)].map(m=>({label:'',text:plainFast(m[1]).trim()}));return {title:key,hits:[],rows,target:section,scanned,failed};}
  const group=hits.get(key)??[],origin=key.startsWith('origin:');
  const root=key.slice(7),linked=targets.get(root)??[];
  const actual=linked.map(t=>({h:t.h,entry:reader.headwords.indexOf(t.h)})).filter(t=>t.entry>=0);
  const own=reader.headwords.indexOf(root);
  return {title:origin?key.slice(7):'Famille · '+root,definition:origin?descriptions.get(root):'Отсылочные статьи с явным переходом к историческому семейству; не исчерпывающий список производных.',hits:[...actual,...group],target:!origin&&own>=0?{h:root,entry:own}:undefined,scanned,failed};
 }};
}
