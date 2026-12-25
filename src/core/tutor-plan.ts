// The tutor is an extra practice queue. Scheduling changes require an explicit
// rating on a card, and only the learner can mark a word as known.
export const tutorKey='pd-tutor-v1';
export const lengths=[5,15,30,60] as const;
export const targets=[90,95,98] as const;
export const languages=['en','fr','de'] as const;
export type Duration=typeof lengths[number];
export type TutorLanguage=typeof languages[number];
type Problem=[key:string,errors:number];
type Bookmark={book:string,language:TutorLanguage,read:string[],passed:string[],last:string};
export type TutorState={
 minutes:Duration;goal:number;language:TutorLanguage;book:string;
 courses:Bookmark[];misses:Problem[];sessions:number;perfect:number;exams:number;
};
const bounded=(n:unknown,max=1e6)=>Number.isSafeInteger(n)&&Number(n)>0?Math.min(max,Number(n)):0;
function id(v:unknown,limit=200):string{
 return typeof v==='string'&&v.length<=limit&&!/[\x00-\x1f]/.test(v)?v:'';
}
function ids(v:unknown){
 return Array.isArray(v)?[...new Set(v.map(x=>id(x,240)).filter(Boolean))].slice(-2048):[];
}
export function readTutor(raw:string|null):TutorState{
 let v;
 if(raw&&raw.length<=180000)try{v=JSON.parse(raw);}catch{/* Fresh start */}
 const state:TutorState={
  minutes:lengths.includes(v?.minutes)?v.minutes:15,goal:targets.includes(v?.goal)?v.goal:95,
  language:languages.includes(v?.language)?v.language:'en',book:id(v?.book),
  sessions:bounded(v?.sessions),exams:bounded(v?.exams),perfect:bounded(v?.perfect),
  misses:[],courses:[],
 };
 if(Array.isArray(v?.misses)){
  const valid=new Map<string,number>();
  for(const entry of v.misses){
   if(!Array.isArray(entry))continue;
   const key=id(entry[0],160),count=bounded(entry[1],9);
   if(key&&count)valid.set(key,count);
  }
  state.misses=[...valid].slice(-360);
 }
 if(Array.isArray(v?.courses))for(const item of v.courses.slice(-30)){
  if(!id(item?.book)||!languages.includes(item?.language))continue;
  const read=ids(item.read);
  const known=new Set(read);
  state.courses.push({book:item.book,language:item.language,last:id(item.last,240),read,passed:ids(item.passed).filter(x=>known.has(x))});
 }
 return state;
}
export function encodeTutor(state:TutorState){
 const boundedState=readTutor(JSON.stringify(state));
 // Do not silently drop all progress if an exceptionally large profile
 // reaches the size limit.
 if(boundedState.sessions!==state.sessions||boundedState.courses.length<Math.min(state.courses.length,30))
  throw Error('Tutor progress is too large');
 return JSON.stringify(boundedState);
}
export function coursePosition(state:TutorState,book:string,language:TutorLanguage){
 let user=state.courses.find(c=>c.book===book&&c.language===language);
 if(!user){
  user={book,language,read:[],passed:[],last:''};
  state.courses.push(user);
 }
 return user;
}
export function markChapter(course:Bookmark,chapter:string,passed=false){
 course.last=chapter;
 if(!course.read.includes(chapter))course.read.push(chapter);
 if(passed&&!course.passed.includes(chapter))course.passed.push(chapter);
}
export function rememberResult(state:TutorState,key:string,ok:boolean){
 const rows=new Map(state.misses);
 const n=(rows.get(key)??0)+(ok?-1:2);
 rows.delete(key);
 if(n>0)rows.set(key,Math.min(9,n));
 state.misses=[...rows].slice(-360);
}
export function durationPlan(minutes:Duration,book:boolean){
 const reading=book?Math.round(minutes*.4):0;
 const practice=minutes-reading;
 return {reading,practice,size:Math.ceil(practice*1.5),test:Math.min(16,3+Math.floor(minutes/4))};
}
export type Candidate={key:string;due:boolean;hard:boolean;fresh:boolean;known:boolean;chapter:boolean};
// Interleave difficult words and material from this chapter. A due card in
// a book has only one entry and keeps its original source and schedule.
export function planLesson<T extends Candidate>(items:T[],n:number,misses:ReadonlyMap<string,number>,reviewsOnly=false){
 const seen=new Set<string>();
 const ranked=items.filter(a=>{
  if(seen.has(a.key))return false;
  seen.add(a.key);
  return !reviewsOnly||!!misses.get(a.key)||a.hard;
 });
 const score=(a:T)=>Math.min(5,misses.get(a.key)??0)*10+Number(a.hard)*8+Number(a.due)*5+
  Number(a.chapter&&!a.known)*4+Number(a.fresh)*2-Number(a.known);
 ranked.sort((a,b)=>score(b)-score(a));
 const result=ranked.slice(0,n);
 if(!reviewsOnly&&n>1){
  const first=ranked.find(a=>a.chapter&&!a.known);
  if(first&&!result.includes(first))result[result.length-1]=first;
 }
 return result;
}
export function replay<T>(queue:T[],item:T,index:number,tries:number){
 if(tries<3)queue.splice(Math.min(index+3,queue.length),0,item);
}
export const passExam=(correct:number,total:number)=>total>0&&correct*5>=total*4;
