import type {Source} from './protocol';
import type {Flashcard} from './flashcards';

export function grouped<T>(items:readonly T[],key:(item:T)=>string){
  const map=new Map<string,T[]>();
  for(const item of items){
    const value=key(item);
    if(!value)continue;
    const group=map.get(value);
    if(group)group.push(item);else map.set(value,[item]);
  }
  return [...map.values()].filter(g=>g.length>1);
}
export function normalized(s:string){return s.normalize('NFC').trim().replace(/\s+/gu,' ');}
export function repeatedCards(cards:Flashcard[],language:(card:Flashcard)=>string){
  return grouped(cards,c=>JSON.stringify([language(c),normalized(c.front),normalized(c.back)]));
}
export async function checksum(data:ArrayBuffer){
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  return Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
}
export function textKey(text:string){return checksum(new TextEncoder().encode(text).buffer);}

// Include the body, sidecar indices and MDD volumes. Compare only equally
// sized candidates. A sample is never labelled as a verified file match.
function volumes(src:Source){
  return [src.main,...Object.keys(src.aux).sort().map(k=>src.aux[k]),...src.mdd];
}
const piece=1024*1024;
async function fingerprint(file:File,full:boolean,check:()=>void){
  const sampled=!full&&file.size>2*piece;
  const starts=sampled?[0,Math.floor(file.size/2)-32768,file.size-65536]:undefined;
  const parts=[];
  for(let i=0;i<(starts?starts.length:Math.ceil(file.size/piece));i++){
    check();
    const start=starts?starts[i]:i*piece,end=Math.min(file.size,start+(sampled?65536:piece));
    const data=await file.slice(start,end).arrayBuffer();
    if(data.byteLength!==end-start)throw Error('Missing data');
    parts.push(await checksum(data));
  }
  return {sampled,hash:await textKey(file.size+'|'+parts.join(''))};
}
export async function repeatedDictionaries(sources:Source[],full:boolean,check:()=>void){
  const sets=grouped(sources,s=>JSON.stringify([s.format,Object.keys(s.aux).sort(),volumes(s).map(f=>f.size)]));
  const results:{sampled:boolean;paths:string[]}[]=[],unreadable:string[]=[];
  for(const candidates of sets){
    const fingerprints:{id:string;key:string;sampled:boolean}[]=[];
    for(const src of candidates){
      check();
      try{
        const parts=[];
        for(const file of volumes(src))parts.push(await fingerprint(file,full,check));
        fingerprints.push({id:src.id,key:parts.map(p=>p.hash).join('/'),sampled:parts.some(p=>p.sampled)});
      }catch{check();unreadable.push(src.id);}
    }
    for(const members of grouped(fingerprints,m=>m.key))
      results.push({sampled:members[0].sampled,paths:members.map(m=>m.id)});
  }
  return {results,unreadable};
}
