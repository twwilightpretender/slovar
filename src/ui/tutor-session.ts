import {difficult,isDue,manualLanguage,readingLocation,type Flashcard} from '../core/flashcards';
import {cardWord,type TutorWord} from '../core/tutor-exercises';
import {planLesson,type Candidate,type TutorLanguage,type TutorState} from '../core/tutor-plan';
import type {CourseWord} from '../core/tutor-course';
import {savedForms} from './book-words';

export type Task=Candidate&{item:TutorWord;card?:Flashcard;hit?:CourseWord;source:string};
export function tasks(language:TutorLanguage,cards:Flashcard[],words:CourseWord[],title:string){
 const named=cards.filter(c=>{
  const label=manualLanguage(c.sourceId);
  return !label||label==='other'||label===language;
 });
 const saved=words.length?savedForms(language,named):null;
 const pool:Task[]=[];
 const now=Date.now();
 function include(item:TutorWord,source:string,card?:Flashcard,hit?:CourseWord){
  if(!item.key||!item.word.trim()||item.word.length>80||!/[\p{L}]/u.test(item.word))return;
  pool.push({item,key:language+':'+item.key,source,card,hit,chapter:!!hit,known:hit?.known??false,
   due:!!card&&isDue(card,now),fresh:!!card&&!card.reviews,hard:!!card&&difficult(card)});
 }
 for(const hit of words){
  const card=saved?.get(hit.key)?.find(c=>c.front.toLocaleLowerCase()===hit.word.toLocaleLowerCase());
  include({word:hit.word,key:hit.key,example:hit.example,back:card?.back},title,card,hit);
 }
 for(const card of named){
  // On a book course, do not mix cards without a language into another
  // language's review queue unless the word occurs in the current text.
  if(words.length&&manualLanguage(card.sourceId)!==language)continue;
  const w=cardWord(card,language);
  if(w.key&&(!words.length||difficult(card)||isDue(card,now)))include(w,card.deck||card.sourceName,card);
 }
 return pool;
}
export function batch(pool:Task[],state:TutorState,size:number,kind:'practice'|'misses'|'exam'){
 const errors=new Map(state.misses);
 if(kind==='exam'){
  const selection=pool.filter(x=>x.chapter);
  // Sample without replacement across the chapter. A retry isn't tied to
  // a fixed answer order or to previously missed items.
  for(let i=selection.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));
   [selection[i],selection[j]]=[selection[j],selection[i]];
  }
  return selection.slice(0,size);
 }
 const rated=planLesson(pool,size,errors,kind==='misses');
 if(kind==='practice'&&rated.length>1){
  const weak=pool.find(x=>(x.due||x.hard||errors.has(x.key))&&!x.chapter);
  if(weak&&!rated.some(x=>x.key===weak.key))rated[0]=weak;
 }
 return rated;
}
export function sourceBook(task:Task,book:string){
 return task.hit?book:(task.card&&readingLocation(task.card.sourceId)?.documentId)||'';
}
