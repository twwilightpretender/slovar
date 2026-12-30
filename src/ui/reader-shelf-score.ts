import {collectCoverage,type CoverageSection} from '../core/coverage';
import {rankReading} from '../core/reading-picks';
import {vocabularyLoad} from '../core/reading-coverage';
import type {ReaderDocument} from './reader-files';
import {textKey} from './reader-files';
import {readerStorage} from './reader-storage';
import {readBookSection} from './reader-book-store';

export interface Difficulty {
  coverage:number;
  matched:number;
  terms:number;
  load:number;
  sample:number;
  sampled:boolean;
}

// Distribute a bounded sample across long works. Never read or duplicate
// PDF binary data. Short works use all words, with the same ranking as cards.
export async function estimate(docs:ReaderDocument[],lang:string,known:Set<string>,running:()=>boolean):Promise<Difficulty|undefined>{
  if(!['en','fr','de'].includes(lang))return;
  const rows:CoverageSection[]=[];
  const n=Math.min(12,docs.length);
  const limit=Math.floor(36000/n);
  let sampled=docs.length>n;
  for(let i=0;i<n;i++){
    if(!running())return;
    const d=docs[n===1?0:Math.round((docs.length-1)*i/(n-1))];
    const raw=d.book?await readBookSection(d.id,d.book.id):readerStorage.getItem(textKey(d.id))??'';
    const append=(text:string)=>rows.push({text,title:d.title});
    if(raw.length<=limit)append(raw);
    else{
      sampled=true;
      for(let j=0;j<3;j++){
        const span=Math.floor(limit/3);
        const start=Math.floor(j*(raw.length-span)/2),end=start+span;
        const left=start?raw.slice(start,end).replace(/^\S+/u,''):raw.slice(start,end);
        append(end<raw.length?left.replace(/\S+$/u,''):left);
      }
    }
  }
  if(!running())return;
  const corpus=await collectCoverage(rows);
  const picks=rankReading(corpus,lang);
  if(!picks.length)return;
  let terms=0,matched=0;
  for(const p of picks){
    terms+=p.count;
    if(known.has(p.word))matched+=p.count;
  }
  const load=vocabularyLoad(picks,k=>known.has(k)?'known':'new',corpus.tokens);
  return {matched,terms,coverage:Math.floor(100*matched/terms),load:load.expected,sample:load.sample,sampled};
}
