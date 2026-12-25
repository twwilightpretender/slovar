import {coverageSpelling,tokenizeCoverage} from '../core/coverage';
import {readingContext} from '../core/reading-card';
import {studyKey} from '../core/reading-picks';
import type {TutorWord} from '../core/tutor-exercises';
import {listBooks,readText} from './tutor-books';

export interface TutorExample {
 title:string;docId:string;offset:number;length:number;
 before:string;match:string;after:string;
}
interface Progress {
 book:number;books:number;section:number;sections:number;fraction:number;
 skipped:number;hits:readonly TutorExample[];
}

const fold=(s:string)=>coverageSpelling(s).replace(/\s+/gu,' ');
const identity=(s:string)=>fold(s).replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
// Do not retain MB-sized source documents through a handful of sliced strings.
const detach=(s:string)=>Array.from(s).join('');

// Temporary windows end at a separator, never inside a word or a surrogate
// pair. A phrase may span two windows, so the queue lives outside this loop.
function* windows(text:string){
 const separator=/[^\p{L}\p{N}\p{M}\u00ad’‘ʼ'‐‑-]/gu;
 for(let start=0;start<text.length;){
  separator.lastIndex=start+32768;
  const end=separator.test(text)?separator.lastIndex:text.length;
  yield {start,end,text:text.slice(start,end)};
  start=end;
 }
}

// Stop after three distinct works, or read every available section. Only
// one document and a bounded, per-query spelling cache are needed at once.
export async function findExamples(item:TutorWord,lang:string,excludeBook='',signal?:AbortSignal,
 onProgress?:(progress:Progress)=>void):Promise<TutorExample[]>{
 const key=fold(item.key||item.word),literal=fold(item.word);
 if(!literal||!key||key.length>256||!/\p{L}/u.test(key)||signal?.aborted)return [];
 const parts=Array.from(tokenizeCoverage(key)).length;
 const rows:TutorExample[]=[],seen=new Set([identity(item.example)]);
 const cache=new Map<string,number>();
 const classify=(match:string)=>{
  let result=cache.get(match);
  if(result===undefined){
   const form=fold(match);
   result=form===literal||form===key?2:parts===1&&studyKey(form,lang)===key?1:0;
   if(cache.size<4096)cache.set(match,result);
  }
  return result;
 };
 async function scan(){
  const books=(await listBooks()).filter(b=>b.id!==excludeBook&&(!b.lang||b.lang===lang)&&
   (!item.docId||!b.docs.some(doc=>doc.id===item.docId)))
   .sort((a,b)=>Number(!!b.lang)-Number(!!a.lang));
  let lastYield=performance.now(),lastReport=-Infinity,skipped=0;
  let sections=0,section=0,book=0;
  function report(fraction:number,immediate=false){
   if(!onProgress||signal?.aborted)return;
   const now=performance.now();
   if(!immediate&&now-lastReport<120)return;
   lastReport=now;
   onProgress({book,books:books.length,section,sections,fraction,skipped,hits:rows.slice()});
  }
  for(const work of books){
   if(signal?.aborted||rows.length===3)return;
   book++;sections=work.docs.length;section=0;
   let candidate:TutorExample|undefined;
   documents:for(const doc of work.docs){
    section++;
    report(0);
    if(performance.now()-lastYield>=10){await pause();lastYield=performance.now();}
    if(signal?.aborted)return;
    cache.clear();
    let text:string;
    try{text=await readText(doc);}catch{skipped++;continue;}
    if(signal?.aborted)return;
    if(!text){skipped++;continue;}
    const starts:number[]=[];
    let count=0;
    for(const window of windows(text)){
     for(const token of tokenizeCoverage(window.text)){
      let offset=window.start+token.index;
      const end=offset+token[0].length;
      // Even a broken OCR run with no clear separator can contain thousands
      // of tokens. Bound that inner loop independently of window length.
      if(++count%2048===0&&performance.now()-lastYield>=10){
       report(end/text.length);
       await pause();lastYield=performance.now();
       if(signal?.aborted)return;
      }
      if(parts>1){
       starts.push(offset);
       if(starts.length<parts)continue;
       offset=starts.shift()!;
      }
      if(end-offset>256)continue;
      const match=text.slice(offset,end),kind=classify(match);
      // Untagged texts can supply literal matches only. Prefer an exact
      // occurrence later in the book over an earlier related form.
      if(!kind||kind===1&&(candidate||!work.lang))continue;
      const {before,after}=readingContext(text,offset,end);
      if(!/\p{L}/u.test(before+after)||seen.has(identity(before+match+after)))continue;
      candidate={title:work.title,docId:doc.id,offset,length:match.length,
       before:detach(before),match:detach(match),after:detach(after)};
      if(kind===2)break documents;
     }
     if(performance.now()-lastYield>=10){
      report(window.end/text.length);
      await pause();lastYield=performance.now();
      if(signal?.aborted)return;
     }
    }
   }
   if(candidate){
    rows.push(candidate);
    seen.add(identity(candidate.before+candidate.match+candidate.after));
   }
   report(1,!!candidate||book===books.length);
  }
 }
 // Abort also releases the caller if IndexedDB has not finished opening.
 // A late read can never publish a stale result after navigation.
 let finish!:()=>void;
 const aborted=new Promise<void>(resolve=>{finish=resolve;});
 signal?.addEventListener('abort',finish,{once:true});
 try{await Promise.race([scan(),aborted]);}
 finally{signal?.removeEventListener('abort',finish);}
 return signal?.aborted?[]:rows;
}
