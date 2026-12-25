import type {Flashcard} from '../core/flashcards';
import type {ReadingTime} from './reader-shelf-model';

export interface Activity {reviews:number;ms:number}
export type Calendar=Map<string,Activity>;
export function localDate(d:Date){
 return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
function valid(day:string){
 return /^\d{4}-\d\d-\d\d$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
}
const floorMinute=60_000;
// Mark a day after one grade or a full minute of visible reading. More than
// one book, forward/reverse grades and dictation all contribute to one cell.
export function activityLevel({reviews,ms}:Activity){
 const score=reviews+Math.floor(ms/floorMinute);
 return score>=30?4:score>=15?3:score>=5?2:score?1:0;
}
export function activityCalendar(cards:readonly Flashcard[],readings:ReadingTime[],date=new Date()){
 const today=localDate(date),days:Calendar=new Map();
 function record(day:string,reviews:number,ms:number){
  if(day>today)return;
  const previous=days.get(day);
  if(previous){previous.reviews+=reviews;previous.ms+=ms;}
  else if(valid(day))days.set(day,{reviews,ms});
 }
 for(const card of cards)for(const [day,yes,no] of card.stats?.days??[])record(day,yes+no,0);
 for(const [day,,ms] of readings)record(day,0,ms);
 let active=0,first=today;
 for(const [day,values] of days){
  if(activityLevel(values))active++;
  if(first>day)first=day;
 }
 return {days,active,first,date};
}
// Eleven completed weeks plus the current one. Calendar arithmetic is local,
// including daylight saving days of 23 and 25 hours.
export function calendarRange(today:Date,offset:number){
 const start=today.getDate()-(today.getDay()+6)%7-77-84*offset;
 return Array.from({length:84},(_,i)=>new Date(today.getFullYear(),today.getMonth(),start+i,12));
}

const article:Record<string,RegExp>={fr:/^(?:un|une|le|la|les) /u,de:/^(?:der|die|das) /u,en:/^(?:a|an|the|to) /u};
function wordKey(raw:string,lang:string){
 let word=raw.normalize('NFC').trim().toLowerCase().replace(/’/gu,"'");
 if(Object.hasOwn(article,lang))word=word.replace(article[lang],'');
 return /^[\p{L}\p{M}]+(?:[-'][\p{L}\p{M}]+)*$/u.test(word)?lang+'\0'+word:'';
}
// Avoid awarding unrelated clozes and entire quotations as individual words.
// Use one set per language for marks and confirmed recalls across all decks.
export function vocabularyCount(cards:readonly Flashcard[],marks:Iterable<[string,Iterable<string>]>,language:(c:Flashcard)=>string|null){
 const keys=new Set<string>();
 for(const [lang,rows] of marks){
  for(const word of rows)keys.add(wordKey(word,lang));
 }
 for(const card of cards){
  if(!card.stats||card.stats.remembered<2||card.stats.last==='again')continue;
  const lang=language(card);
  if(lang)keys.add(wordKey(card.front,lang));
 }
 keys.delete('');
 return keys.size;
}

export const prizes=[
 ['seal',1,'Первая книга','First book','Золотая печать','Gold seal','Отметь книгу прочитанной на полке.','Mark a book as finished on your shelf.','40 57 16 15'],
 ['key',1000,'Тысяча слов','A thousand words','Латунный ключ','Brass key','Отметь слово «Знаю» или вспомни его дважды в карточках.','Mark a word as known or recall it twice on flashcards.','64 57 24 15'],
 ['moon',30,'Месяц занятий','A month of practice','Лунный талисман','Moon charm','Читай или повторяй слова 30 дней. Перерывы допустимы.','Read or review on 30 days. Breaks are fine.','110 57 16 15'],
] as const;
