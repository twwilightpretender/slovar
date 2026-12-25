import {coverageSpelling,tokenizeCoverage} from '../core/coverage';
import {readingContext} from '../core/reading-card';
import {studyKey} from '../core/reading-picks';
import type {TutorWord} from '../core/tutor-exercises';
import {listBooks,readText} from './tutor-books';

export interface TutorExample {
 title:string;docId:string;offset:number;length:number;
 before:string;match:string;after:string;
}
const fold=(s:string)=>coverageSpelling(s).replace(/\s+/gu,' ');
const identity=(s:string)=>fold(s).replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

// Sample long documents at the beginning, middle and end. Keep absolute
// UTF-16 indices, dropping any incomplete token at a sample boundary.
function* samples(text:string,limit:number){
 if(text.length<=limit){yield {start:0,text};return;}
 const size=Math.floor(limit/3);
 for(let i=0;i<3;i++){
  let start=Math.floor((text.length-size)*i/2),end=start+size;
  if(start>0)while(start<end&&!/\s/u.test(text[start-1]))start++;
  if(end<text.length)while(end>start&&!/\s/u.test(text[end]))end--;
  if(end>start)yield {start,text:text.slice(start,end)};
 }
}

// One result per work. Prefer exact forms and tagged books. An untagged
// document can supply literal matches only, never inferred word families.
export async function findExamples(item:TutorWord,lang:string,excludeBook='',signal?:AbortSignal):Promise<TutorExample[]>{
 const key=fold(item.key||item.word),literal=fold(item.word);
 if(!literal||!key||key.length>256||!/[\p{L}\p{N}]/u.test(key)||signal?.aborted)return [];
 const phrase=key.includes(' '),parts=key.split(' ').length;
 const rows:TutorExample[]=[],seen=new Set([identity(item.example)]);
 const deadline=performance.now()+2400;
 const stop=()=>!!signal?.aborted||performance.now()>=deadline;
 async function scan(){
  const books=(await listBooks()).filter(b=>b.id!==excludeBook&&(!b.lang||b.lang===lang)&&
   (!item.docId||!b.docs.some(doc=>doc.id===item.docId)))
   .sort((a,b)=>Number(!!b.lang)-Number(!!a.lang)).slice(0,20);
  let budget=1_800_000,count=0;
  for(const book of books){
   if(stop()||budget<1||rows.length===3)return;
   let candidate:TutorExample|undefined;
   const n=Math.min(5,book.docs.length);
   const perDoc=Math.floor(360_000/n);
   sections:for(let i=0;i<n;i++){
    if(stop()||budget<=0)break;
    const doc=book.docs[n===1?0:Math.round((book.docs.length-1)*i/(n-1))];
    let text:string;
    try{text=await readText(doc);}catch{continue;}
    if(stop())return;
    const limit=Math.min(budget,perDoc);
    budget-=Math.min(text.length,limit);
    for(const sample of samples(text,limit)){
     const starts:number[]=[];
     for(const token of tokenizeCoverage(sample.text)){
      if(++count%2048===0){await pause();if(stop())return;}
      let offset=sample.start+token.index;
      const end=offset+token[0].length;
      if(phrase){
       starts.push(offset);
       if(starts.length<parts)continue;
       offset=starts.shift()!;
      }
      if(end-offset>256)continue;
      const match=text.slice(offset,end),form=fold(match);
      const exact=form===literal||form===key;
      if(!exact&&(candidate||!book.lang||phrase||studyKey(form,lang)!==key))continue;
      const {before,after}=readingContext(text,offset,end);
      if(!/\p{L}/u.test(before+after)||seen.has(identity(before+match+after)))continue;
      candidate={title:book.title,docId:doc.id,offset,length:match.length,before,match,after};
      if(exact)break sections;
     }
    }
   }
   if(candidate){
    rows.push(candidate);
    seen.add(identity(candidate.before+candidate.match+candidate.after));
   }
  }
 }
 // Bound caller latency even during a slow IndexedDB read. The pending read
 // has no write side effects, and cannot append a result after cancellation.
 let finish!:()=>void;
 const timeout=new Promise<void>(resolve=>{finish=resolve;});
 const timer=setTimeout(finish,2400);
 signal?.addEventListener('abort',finish,{once:true});
 try{await Promise.race([scan(),timeout]);}catch{/* Keep matches from readable works. */}
 finally{
  clearTimeout(timer);
  signal?.removeEventListener('abort',finish);
 }
 return signal?.aborted?[]:rows.slice();
}
