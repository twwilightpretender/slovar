import {chapterIndex,growth,type Chapter} from './chapter-plan';
import {coverageSpelling,tokenizeCoverage,MAX_COVERAGE_TYPES,type CoverageWord,type CoverageSection} from './coverage';
import {localDay,manualLanguage,type Flashcard} from './flashcards';
import {quoteGap} from './practice-quote';
import {readingContext} from './reading-card';
import {rankReading,studyKey} from './reading-picks';
import {isGrammar} from './study';
import type {ReaderDocument} from '../ui/reader-files';

export interface CourseWord{
 key:string;word:string;example:string;before:string;after:string;
 docId:string;offset:number;count:number;known:boolean;
}
interface Metrics{total:number;known:number;coverage:number;needed:number}
export interface CourseChapter extends Metrics{
 id:string;title:string;docId:string;offset:number;excerpt:string;text:string;parts:Part[];words:CourseWord[];
}
export interface Course extends Metrics{
 chapters:CourseChapter[];goal:number;days:number|null;partial:boolean;
 recent:number;last14:number;activeDays:number;undated:number;
}
type ReadText=(doc:ReaderDocument)=>Promise<string>;
type Term={key:string;index:number;count:number;known:boolean};
type Part={start:number;id:string};
type Hit={start:number;end:number};
const lessonSize=18_000;

function knowledge(lang:string,marks:Iterable<string>,cards:readonly Flashcard[],today:Date){
 const known=new Set<string>();
 const article=lang==='fr'?/^(?:un|une|le|la|les) /:lang==='de'?/^(?:der|die|das|ein|eine) /:/^(?:to|a|an|the) /;
 const keyOf=(s:string)=>studyKey(coverageSpelling(s).replace(article,''),lang);
 for(const mark of marks)known.add(keyOf(mark));
 const cutoff=localDay(today.getTime());
 const history=[],forms=new Set<string>();
 for(const card of cards){
  const stats=card.stats;
  if(!stats||stats.remembered<2||manualLanguage(card.sourceId)!==lang||isGrammar(card))continue;
  // Imports and clock changes can put reviews in the future. They cannot
  // count as vocabulary already learned on the date of the forecast.
  let recalled=stats.remembered;
  for(const [date,ok] of stats.days)if(date>cutoff)recalled-=ok;
  if(recalled<2)continue;
  const front=card.front.includes('___')?quoteGap(card)?.answer:card.front;
  if(!front)continue;
  const key=keyOf(front);
  if(!key||key.length>48||!/^\p{L}[\p{L}\p{M}'-]*$/u.test(key))continue;
  if(stats.last!=='again')known.add(key);
  history.push({key,stats});
  forms.add(key);
 }
 // Rate and target must count the same kinds of terms. Applying the book
 // filter once per distinct form excludes stop words and OCR noise.
 const words=Array.from(forms,word=>({word,count:1,sections:new Map<number,number>(),contexts:[]}));
 const vocabulary=new Set(rankReading({words,tokens:words.length,sectionTokens:[words.length]},lang).map(w=>w.word));
 const trend=growth(history.filter(row=>vocabulary.has(row.key)),today);
 const daily=[...trend.days.values()];
 const last14=daily.slice(-14).reduce((sum,n)=>sum+n,0);
 return {known,recent:trend.recent,last14,activeDays:daily.filter(Boolean).length,undated:trend.unplaced};
}

// Only persist the lesson fingerprint, never its text. Changing an earlier
// TXT chapter need not reset later lessons. Repeated pages retain distinct IDs.
function lessonId(text:string,seen:Map<string,number>){
 let a=2166136261,b=5381;
 for(let i=0;i<text.length;i++){
  const c=text.charCodeAt(i);
  a=Math.imul(a^c,16777619);
  b=Math.imul(b,33)^c;
 }
 const tag=(a>>>0).toString(36)+(b>>>0).toString(36).padStart(7,'0');
 const n=(seen.get(tag)??0)+1;
 seen.set(tag,n);
 return n===1?tag:tag+'.'+n.toString(36);
}

// Coverage is occurrence-weighted. A word reused by three chapters is a
// single item to learn, with all of its occurrences credited together.
function metrics(terms:Iterable<{count:number;known:boolean}>,goal:number):Metrics{
 let total=0,known=0,needed=0;
 const unknown:number[]=[];
 for(const term of terms){
  total+=term.count;
  if(term.known)known+=term.count;
  else unknown.push(term.count);
 }
 let left=Math.ceil(total*goal/100)-known;
 for(const n of unknown.sort((a,b)=>b-a)){
  if(left<=0)break;
  left-=n;needed++;
 }
 return {total,known,needed,coverage:total?Math.floor(1000*known/total)/10:0};
}

// Preserve real headings. For very long chapters and unstructured TXT,
// prefer paragraphs, then sentence breaks, then any word boundary.
function ranges(text:string){
 const rows:{start:number;end:number}[]=[];
 let start=0;
 while(start<text.length){
  let end=Math.min(start+lessonSize,text.length);
  if(end<text.length){
   const low=start+Math.floor(lessonSize/2),tail=text.slice(low,end);
   const paragraph=tail.lastIndexOf('\n');
   if(paragraph!==-1)end=low+paragraph+1;
   else{
    let sentence=0,space=0;
    for(const match of tail.matchAll(/[.!?…]\s|\s/gu)){
     space=low+match.index+match[0].length;
     if(match[0].length>1)sentence=space;
    }
    if(sentence||space)end=sentence||space;
    else while(end<text.length&&!/\s/u.test(text[end]))end++;
   }
  }
  rows.push({start,end});start=end;
 }
 return rows;
}

function source(parts:Part[],at:number){
 let lo=0,hi=parts.length;
 while(lo+1<hi){
  const mid=(lo+hi)>>1;
  if(parts[mid].start<=at)lo=mid;
  else hi=mid;
 }
 return parts[lo];
}

function quote(text:string,hit:Hit){
 const {before,after}=readingContext(text,hit.start,hit.end);
 const word=text.slice(hit.start,hit.end);
 return {before,after,word,example:before+word+after};
}

function context(text:string,hits:Hit[]){
 // Prefer a complete sentence over a title or a standalone word on a line.
 // Keep the first meaningful fragment when OCR has no sentence punctuation.
 let first:Hit|undefined;
 for(const hit of hits){
  const {before,after,example}=quote(text,hit);
  if(!/\p{L}{2}/u.test(before+' '+after))continue;
  first??=hit;
  if(/[.!?…][»”"]?$/u.test(after)&&!/^…|^(?:chapter|chapitre|kapitel)\s/iu.test(example))return hit;
 }
 return first??hits[0];
}

// Keep source strings and compact numeric references. Generating every
// sentence up front can multiply the memory used by a multi-MB novel.
function wordList(text:string,start:number,parts:Part[],refs:Uint32Array,terms:Term[]){
 const words:CourseWord[]=[];
 for(let i=0;i<refs.length;i+=4){
  const {key,known}=terms[refs[i]],hit={start:refs[i+1],end:refs[i+2]};
  const at=start+hit.start,part=source(parts,at);
  words.push({...quote(text,hit),key,known,count:refs[i+3],docId:part.id,offset:at-part.start});
 }
 return words;
}

async function chapterText(chapter:Chapter,plain:string,read:ReadText,signal?:AbortSignal){
 if(chapter.start!==undefined){
  return {text:plain.slice(chapter.start,chapter.end),parts:[{id:chapter.docs[0].id,start:-chapter.start}]};
 }
 const parts:Part[]=[],chunks:string[]=[];
 let start=0;
 for(const doc of chapter.docs){
  signal?.throwIfAborted();
  const text=await read(doc);
  parts.push({id:doc.id,start});chunks.push(text);start+=text.length;
 }
 return {text:chunks.join(''),parts};
}

export async function buildCourse(
 docs:ReaderDocument[],lang:string,cards:readonly Flashcard[],marks:Iterable<string>,goal:number,
 read:ReadText,signal?:AbortSignal,today=new Date()
):Promise<Course>{
 signal?.throwIfAborted();
 if(!docs.length||!['en','fr','de'].includes(lang)||![90,95,98].includes(goal))throw Error('Invalid course');
 const {known,...pace}=knowledge(lang,marks,cards,today);
 const plain=docs[0].book?'':await read(docs[0]);
 signal?.throwIfAborted();
 const blocks=chapterIndex(docs,docs[0].id,plain,0).chapters;
 const chapters:CourseChapter[]=[],terms:Term[]=[],vocabulary=new Map<string,Term>();
 const seen=new Map<string,number>();
 let partial=false,lastYield=performance.now();
 let cache:{id:string;words:CourseWord[]}|undefined;
 for(const block of blocks){
  let data;
  try{data=await chapterText(block,plain,read,signal);}
  catch{signal?.throwIfAborted();partial=true;continue;}
  signal?.throwIfAborted();
  const {text,parts}=data;
  if(!text.trim()){partial=true;continue;}
  const spans=ranges(text);
  for(const [index,{start,end}] of spans.entries()){
   if(performance.now()-lastYield>=16){
    await new Promise<void>(resolve=>setTimeout(resolve,0));lastYield=performance.now();
    signal?.throwIfAborted();
   }
   const passage=text.slice(start,end),forms=new Map<string,CoverageWord>();
   let tokens=0;
   for(const hit of tokenizeCoverage(passage)){
    const pos=start+hit.index,limit=pos+hit[0].length;
    // OCR may produce a whole page as one token. Never turn a truncated
    // token into a spelling prompt or a reference across two documents.
    if(hit[0].length>256||source(parts,pos)!==source(parts,limit-1)){partial=true;continue;}
    const word=coverageSpelling(hit[0]);
    let row=forms.get(word);
    if(!row){
     row={word,count:0,sections:new Map(),contexts:[]};forms.set(word,row);
    }
    row.count++;tokens++;row.sections.set(0,row.count);
    if(row.contexts.length<3)row.contexts.push({section:0,start:hit.index,end:hit.index+hit[0].length});
   }
   const picks=rankReading({words:[...forms.values()],tokens,sectionTokens:[tokens]},lang);
   const entries=[];
   for(const pick of picks){
    let term=vocabulary.get(pick.word);
    if(!term){
     if(vocabulary.size>=MAX_COVERAGE_TYPES){partial=true;continue;}
     term={key:pick.word,index:terms.length,known:known.has(pick.word),count:0};
     vocabulary.set(pick.word,term);terms.push(term);
    }
    term.count+=pick.count;
    entries.push({term,known:term.known,count:pick.count,hits:pick.contexts});
   }
   if(!entries.length)continue;
   entries.sort((a,b)=>Number(a.known)-Number(b.known)||b.count-a.count);
   const refs=new Uint32Array(entries.length*4);
   for(const [i,row] of entries.entries()){
    const hit=row.hits.length===1?row.hits[0]:context(passage,row.hits);
    refs.set([row.term.index,hit.start,hit.end,row.count],i*4);
   }
   const part=source(parts,start),offset=start-part.start,id=lessonId(passage,seen);
   const title=block.title+(spans.length>1?' · '+(index+1)+'/'+spans.length:'');
   const compact=passage.trim().replace(/\s+/gu,' ');
   const excerpt=compact.length<=320?compact:compact.slice(0,320).replace(/\S*$/u,'')+'…';
   const sectionParts=parts.filter(p=>p===part||p.start>start&&p.start<end)
    .map(p=>({id:p.id,start:p.start-start}));
   chapters.push({
    id,title,docId:part.id,offset,excerpt,text:passage,parts:sectionParts,...metrics(entries,goal),
    get words(){
     if(cache?.id!==id)cache={id,words:wordList(passage,start,parts,refs,terms)};
     return cache.words;
    }
   });
  }
 }
 const score=metrics(terms,goal);
 const days=!score.total?null:score.needed===0?0:pace.recent?Math.ceil(score.needed*28/pace.recent):null;
 return {...score,...pace,goal,days,partial,chapters};
}

// openBookCards expects chapter-relative contexts. excerpt() subtracts
// the matching part's start to recover the original reader location.
export function cardSelection(chapter:CourseChapter,terms=chapter.words.filter(w=>!w.known)){
 const {title,text,parts}=chapter;
 const sections:CoverageSection[]=[{title,text,id:chapter.docId,parts}];
 const at=new Map(parts.map(p=>[p.id,p.start]));
 const words=terms.map(w=>{
  const start=(at.get(w.docId)??NaN)+w.offset,end=start+w.word.length;
  if(!Number.isInteger(start)||start<0||text.slice(start,end)!==w.word)throw Error('Stale course quote');
  return {word:w.key,contexts:[{section:0,start,end}]};
 });
 return {words,sections};
}
