import {parseLocation,type ReadingPair} from './reading-pair.ts';
import {
 dateChrono,defineScheduler,Rating as Grade,State,
 schedulerDesiredRetentionMiddleware,schedulerStatsMiddleware,schedulerScheduledDaysMiddleware,
 schedulerLearningStepsMiddleware,schedulerMaximumIntervalMiddleware,schedulerMonotonicIntervalMiddleware,
} from 'ts-fsrs';
import {FSRS6Model,FSRS6_DEFAULT_WEIGHTS,FSRS6_MODEL_BOUNDS} from 'ts-fsrs/models/fsrs-6';
import type {ArticlePart} from './protocol';
// Card records are independent of dictionary HTML and existing profile keys.
// The desktop collection is limited by storage and by the size of a
// restorable backup. The hosted profile still requires the old quotas.
const desktop=import.meta.env?.MODE==='desktop';
export const STUDY_ARCHIVE_BYTES=16*1024*1024;
export const CARD_KEY='flashcards-v1',CARD_LIMIT=desktop?Infinity:1000,CARD_BYTES=desktop?STUDY_ARCHIVE_BYTES:512*1024;
export const PROGRESS_BYTES=desktop?2*1024*1024:CARD_BYTES;
export type Rating='again'|'hard'|'good'|'easy';
// Reserve an internal source namespace so both v1 profile stores can keep
// personal cards alongside dictionary references without a schema migration.
export const manualLanguages=['other','fr','de','en','ru','la','grc'] as const;
export type ManualLanguage=typeof manualLanguages[number];
// getRandomValues is available on local HTTP as well as HTTPS. Never use Math.random.
export function newCardId(){
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
 const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
export function manualSource(language:ManualLanguage,sourceName:string,heading:string){
 return {sourceId:'slovar:manual:'+language,sourceName,heading};
}
// A local reader document is a source like a dictionary. Reuse the v1
// entry reference for the UTF-16 offset and keep the exact quote as heading.
// Editing the displayed word then leaves the original location intact.
export interface ReadingDraft {
 title:string;language:string;quote:string;documentId?:string;start:number;
 answer?:string;before?:string;after?:string;prompt?:string;deck?:string;pair?:ReadingPair;
}
export function readingSource(language:ManualLanguage,title:string,documentId:string,start:number,quote:string){
 return {sourceId:'slovar:reader:'+language+':'+documentId,sourceName:title,entryId:start,heading:quote};
}
export function readingLocation(sourceId:string){
 return parseLocation(sourceId,manualLanguages);
}
export function manualLanguage(sourceId:string){
 return readingLocation(sourceId)?.language??manualLanguages.find(code=>sourceId==='slovar:manual:'+code);
}
export type Direction='forward'|'reverse';
// Only in the memory sidecar. Old clients still read the v1 card and progress
// records. Both directions share a card id, creation date and daily totals.
type Trace=[due:number,interval:number,reviews:number,last:Rating|null,stability:number,
 difficulty:number,state:State,step:number,lapses:number];
export type Memory=[forward:Trace|null,reverse:Trace|null];

export interface Flashcard{
 memory?:Memory;
 id:string;sourceId:string;sourceName:string;heading:string;entryId?:number;
 front:string;back:string;deck:string;createdAt:number;due:number;interval:number;reviews:number;
 stats?:{remembered:number;forgotten:number;last:string;days:[string,number,number][]};
}
const text=(v:unknown,n:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
export const validCardId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const int=(v:unknown,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
const validDay=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'));
function validStats(v:Flashcard['stats']){
 return v===undefined||!!v&&typeof v==='object'&&Object.keys(v).every(k=>['remembered','forgotten','last','days'].includes(k))&&int(v.remembered,1000000)&&int(v.forgotten,1000000)&&['again','hard','good','easy'].includes(v.last)&&Array.isArray(v.days)&&v.days.length<=90&&v.days.every(d=>Array.isArray(d)&&d.length===3&&validDay(d[0])&&int(d[1],1000000)&&int(d[2],1000000))&&new Set(v.days.map(d=>d[0])).size===v.days.length;
}
export function localDay(now=Date.now()){const d=new Date(now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
const minute=60_000,dayMinutes=1440,maxDays=36500,maxMinutes=maxDays*dayMinutes;
const {sMin,sMax,dMin,dMax}=FSRS6_MODEL_BOUNDS;
const grades={again:Grade.Again,hard:Grade.Hard,good:Grade.Good,easy:Grade.Easy} as const;
// FSRS-6 default weights, explicit short steps. No fuzz so a preview at
// the same instant always agrees with the applied grade.
const scheduler=defineScheduler({model:FSRS6Model,chrono:dateChrono}).use(
 schedulerDesiredRetentionMiddleware,schedulerStatsMiddleware,schedulerScheduledDaysMiddleware,
 schedulerLearningStepsMiddleware,schedulerMaximumIntervalMiddleware,schedulerMonotonicIntervalMiddleware,
).create({config:{
 weights:FSRS6_DEFAULT_WEIGHTS,desiredRetention:0.9,maximumInterval:maxDays,
 enableShortTerm:true,learningSteps:['1m','10m'],relearningSteps:['10m'],numRelearningSteps:1,
}});

function validTrace(t:unknown):t is Trace{
 if(!Array.isArray(t)||t.length!==9)return false;
 const [due,interval,reviews,last,stability,difficulty,state,step,lapses]=t;
 return int(due,8640000000000000)&&int(interval,maxMinutes)&&int(reviews,1000000)&&reviews>0
  &&(last===null||typeof last==='string'&&Object.hasOwn(grades,last))
  &&Number.isFinite(stability)&&stability>=sMin&&stability<=sMax
  &&Number.isFinite(difficulty)&&difficulty>=dMin&&difficulty<=dMax
  &&int(state,State.Relearning)&&state!==State.New&&int(step,state===State.Learning?1:0)&&int(lapses,reviews);
}
export function validMemory(m:unknown):m is Memory{
 if(!Array.isArray(m)||m.length!==2)return false;
 const [forward,reverse]=m;
 return (forward!==null||reverse!==null)
  &&(forward===null||validTrace(forward))&&(reverse===null||validTrace(reverse));
}

// V1 recorded the scheduled interval, but no FSRS state or timestamped log.
// At 90% target retention the interval in days is an estimate of stability.
// Start with neutral difficulty, keep the exact due date and counters, and
// leave old records untouched until the next real grade.
function legacyTrace(c:Flashcard):Trace|null{
 if(!c.reviews)return null;
 const last=(c.stats?.last??null) as Rating|null;
 const state=last==='again'?State.Relearning:State.Review;
 return [c.due,c.interval,c.reviews,last,Math.max(sMin,c.interval/dayMinutes),5,state,0,0];
}
function trace(c:Flashcard,direction:Direction){
 if(c.memory)return c.memory[direction==='reverse'?1:0];
 return direction==='reverse'?null:legacyTrace(c);
}
export function schedule(c:Flashcard,direction:Direction='forward'){
 const [due,interval,reviews,last,stability,difficulty,state,step,lapses]=trace(c,direction)
  ??[c.reviews?c.createdAt:c.due,0,0,null,0,0,State.New,0,0];
 return {due,interval,reviews,last,stability,difficulty,state,step,lapses};
}
export function isNew(c:Flashcard,direction:Direction='forward'){return !trace(c,direction);}
export function isDue(c:Flashcard,now=Date.now(),direction:Direction='forward'){
 const t=trace(c,direction);
 return !!t&&t[0]<=now;
}
export function difficult(c:Flashcard,direction:Direction='forward'){
 const last=trace(c,direction)?.[3];
 return last==='again'||last==='hard';
}
export function forgottenToday(c:Flashcard,now=Date.now()){return !!c.stats?.days.some(d=>d[0]===localDay(now)&&d[2]>0);}
export function studyStats(cards:Flashcard[],now=Date.now(),direction:Direction='forward'){
 const days=new Map<string,[number,number]>();let remembered=0,forgotten=0;
 for(const c of cards){remembered+=c.stats?.remembered||0;forgotten+=c.stats?.forgotten||0;for(const [d,a,b] of c.stats?.days||[]){const pair=days.get(d)||[0,0];days.set(d,[pair[0]+a,pair[1]+b]);}}
 const today=days.get(localDay(now))||[0,0];let streak=0;const day=new Date(now);
 if(!days.has(localDay(now)))day.setDate(day.getDate()-1);
 while(days.has(localDay(day.getTime()))){streak++;day.setDate(day.getDate()-1);}
 return {
  total:cards.length,due:cards.filter(c=>isDue(c,now,direction)).length,
  newCards:cards.filter(c=>isNew(c,direction)).length,difficult:cards.filter(c=>difficult(c,direction)).length,
  remembered,forgotten,today:today[0]+today[1],streak,
  accuracy:remembered+forgotten?Math.round(100*remembered/(remembered+forgotten)):null,
 };
}
export function validCard(v:unknown):v is Flashcard{
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const c=v as Flashcard,keys=new Set(['memory','id','sourceId','sourceName','heading','entryId','front','back','deck','createdAt','due','interval','reviews','stats']);
 if(c.memory!==undefined){
  if(!validMemory(c.memory))return false;
  const [forward,reverse]=c.memory,primary=forward??reverse;
  if(!primary||(forward?.[2]??0)+(reverse?.[2]??0)!==c.reviews||primary[0]!==c.due||primary[1]!==c.interval)return false;
 }
 return Object.keys(c).every(k=>keys.has(k))&&validCardId(c.id)&&text(c.sourceId,2048)&&text(c.sourceName,256)&&text(c.heading,512)&&(c.entryId===undefined||int(c.entryId,Number.MAX_SAFE_INTEGER))&&text(c.front,256)&&text(c.back,1200)&&text(c.deck,80)&&int(c.createdAt,8640000000000000)&&int(c.due,8640000000000000)&&int(c.interval,maxMinutes)&&int(c.reviews,1000000)&&validStats(c.stats);
}
const storedCard=(c:unknown):c is Flashcard=>validCard(c)&&c.memory===undefined;
export function decodeCards(raw:string|null|undefined):Flashcard[]{
 if(!raw)return [];
 const value:unknown=JSON.parse(raw);
 if(!Array.isArray(value)||value.length>CARD_LIMIT||!value.every(storedCard)||new Set(value.map(c=>c.id)).size!==value.length)throw Error('Invalid flashcard collection');
 return value;
}
export function encodeCards(cards:Flashcard[]){
 const raw=JSON.stringify(cards);
 if(cards.length>CARD_LIMIT||new TextEncoder().encode(raw).length>CARD_BYTES||!cards.every(storedCard))throw Error('Flashcard storage limit');
 return raw;
}

// Keep the original five keys byte-compatible with older clients. New fixed
// lessons live in blocks of at most 8 × 60 cards, so grading one card never
// rewrites the full catalogue. Never derive a storage key from arbitrary text.
const legacyKeys=Array.from({length:5},(_,i)=>'study-progress-v1-'+(i+1));
// Vocabulary occupies 34–74. French and German also have syntax in 75–82.
const lastLesson=[82,82,74];
const blockKeys=lastLesson.map((last,language)=>Array.from({length:Math.ceil((last-33)/8)},
 (_,i)=>'study-block-v2-'+(language+1)+'-'+i));
export const progressKeys=[...legacyKeys,...blockKeys.flat()];
export const compactBlock=(key:string)=>key.startsWith('study-block-v2-')&&progressKeys.includes(key);
const slotPattern=/^f1a5ca4d-0100-5000-8([1-5])(\d{2})-0000000000(\d{2})$/;
export function progressKey(id:string){
 const m=slotPattern.exec(id);
 if(!m)return;
 const language=Number(m[1])-1,lesson=Number(m[2]),position=Number(m[3]);
 if(!position)return;
 if(lesson>=34&&lesson<=(lastLesson[language]??0)&&position<=(lesson<=74?60:12))
  return blockKeys[language][Math.floor((lesson-34)/8)];
 if(position<=20&&(lesson>=1&&lesson<=26||lesson>=31&&lesson<=33))return legacyKeys[language];
}
export type ProgressRow=[string,number,number,number,number,NonNullable<Flashcard['stats']>];
export function toProgress(c:Flashcard):ProgressRow{
 if(!c.stats||!progressKey(c.id)||!validCard(c))throw Error('Invalid study card');
 return [c.id,c.createdAt,c.due,c.interval,c.reviews,{...c.stats,days:c.stats.days.slice(-21)}];
}
export function validProgress(row:unknown):row is ProgressRow{
 if(!Array.isArray(row)||row.length!==6)return false;
 const [id,created,due,interval,reviews,stats]=row;
 return typeof id==='string'&&!!progressKey(id)&&int(created,8640000000000000)&&int(due,8640000000000000)
  &&int(interval,maxMinutes)&&int(reviews,1000000)&&reviews>0&&!!stats&&validStats(stats)
  &&stats.days.length<=21&&stats.remembered+stats.forgotten===reviews;
}
export function decodeProgress(key:string,raw?:string|null):ProgressRow[]{
 if(raw==null)return [];
 if(raw.length>PROGRESS_BYTES)throw Error('Flashcard storage limit');
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||rows.length>580||rows.some(r=>!validProgress(r)||progressKey(r[0])!==key)
  ||new Set(rows.map(r=>r[0])).size!==rows.length)throw Error('Invalid study history');
 return rows;
}
export function mergeProgress(key:string,raw:string|null|undefined,id:string,row:ProgressRow|null){
 if(!progressKeys.includes(key)||progressKey(id)!==key||row!==null&&(!validProgress(row)||row[0]!==id))throw Error('Invalid study update');
 const rows=decodeProgress(key,raw).filter(r=>r[0]!==id);
 if(row)rows.push(row);
 const value=JSON.stringify(rows);
 if(new TextEncoder().encode(value).length>PROGRESS_BYTES)throw Error('Flashcard storage limit');
 return value;
}
// A review is an immutable transition. Keep the original card for undo;
// previews and actual grades use this same path. Early practice is ungraded.
export function reviewCard(c:Flashcard,rating:Rating,now=Date.now(),direction:Direction='forward'):Flashcard{
 const prior=schedule(c,direction);
 if(now<prior.due)throw Error('Card is not due');
 // srs-kit reserves the Unix epoch for missing timestamps. V1 permits 0.
 const date=(time:number)=>new Date(time===0?1:time);
 const card={
  dueAt:date(prior.due),state:prior.state,
  scheduleStatus:prior.state===State.New?'new':prior.state===State.Review?'review':'learning',
  stability:prior.stability,difficulty:prior.difficulty,
  learningStep:prior.step,reps:prior.reviews,lapses:prior.lapses,
  scheduledDays:Math.floor(prior.interval/dayMinutes),
  lastReviewAt:prior.reviews?date(prior.due-prior.interval*minute):null,
 } as const;
 const next=scheduler.review({card,now:date(now),grade:grades[rating]}).card;
 // V1 stores whole minutes, including the midpoint for a Hard grade.
 const minutes=Math.min(maxMinutes,Math.round((next.dueAt.getTime()-now)/minute));
 const updated:Trace=[now+minutes*minute,minutes,next.reps,rating,next.stability,next.difficulty,
  next.state,next.learningStep,next.lapses];
 const memory:Memory=direction==='forward'?[updated,trace(c,'reverse')]:[trace(c,'forward'),updated];
 // Older clients display the forward schedule if available.
 const primary=memory[0]??updated;
 const old=c.stats||{remembered:0,forgotten:0,last:rating,days:[]};
 const day=localDay(now),miss=rating==='again',days=old.days.map(d=>[...d] as [string,number,number]);
 const row=days.find(d=>d[0]===day);if(row)row[miss?2:1]++;else days.push([day,miss?0:1,miss?1:0]);
 days.sort((a,b)=>a[0].localeCompare(b[0]));
 const stats={
  remembered:old.remembered+(miss?0:1),forgotten:old.forgotten+(miss?1:0),
  last:rating,days:days.slice(-90),
 };
 return {...c,interval:primary[1],due:primary[0],reviews:c.reviews+1,stats,memory};
}

// Normalized search may return differently capitalized homographs. Never reopen those.
export function exactCardParts(parts:ArticlePart[],dict:number,heading:string):ArticlePart[]{
 return parts.filter(p=>p.dict===dict).map(p=>({...p,entries:p.entries.filter(e=>e.h===heading)})).filter(p=>p.entries.length>0);
}
