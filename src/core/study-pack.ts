import {CARD_LIMIT,manualLanguage,manualLanguages,manualSource,type ManualLanguage,type Flashcard} from './flashcards';
import {planStudyImport,readStudy} from './study-storage';

export type LessonPack={title:string;cards:{language:ManualLanguage;front:string;back:string}[]};
type Item=LessonPack['cards'][number];
type SourceLanguage=(id:string)=>string;
export const lessonBytes=1024*1024;
const format='platinum-lesson',version=1;

export class LessonError extends Error{
 constructor(readonly reason:'size'|'count'|'format'|'title'|'card'|'columns',readonly row=0){super(reason);}
}
function checkSize(raw:string){
 if(raw.length>lessonBytes||new TextEncoder().encode(raw).length>lessonBytes)throw new LessonError('size');
}
function text(value:unknown,limit:number):value is string{
 return typeof value==='string'&&value.length<=limit&&!!value.trim()&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}
function checkItem(c:Item,row:number){
 if(!c||Object.keys(c).length!==3||!manualLanguages.includes(c.language)||!text(c.front,256)||!text(c.back,1200))
  throw new LessonError('card',row);
}
function checked(pack:LessonPack){
 if(!text(pack.title,80)||/[\r\n\t]/.test(pack.title))throw new LessonError('title');
 if(!Array.isArray(pack.cards)||!pack.cards.length||pack.cards.length>CARD_LIMIT)throw new LessonError('count');
 pack.cards.forEach((c,i)=>checkItem(c,i+1));
 return pack;
}
function item({front,back,sourceId}:Flashcard,resolve?:SourceLanguage):Item{
 const code=manualLanguage(sourceId)??resolve?.(sourceId);
 return {language:manualLanguages.find(lang=>lang===code)??'other',front,back};
}

// Never serialize a Flashcard, even when it came from a dictionary.
export function exportLesson(cards:Flashcard[],title:string,resolve?:SourceLanguage){
 const pack=checked({title,cards:cards.filter(c=>c.deck===title).map(c=>item(c,resolve))});
 const raw=JSON.stringify({format,version,...pack},null,2);
 checkSize(raw);
 return raw;
}
export function parseLesson(raw:string):LessonPack{
 checkSize(raw);
 const data=JSON.parse(raw);
 if(data?.format!==format||data.version!==version||Object.keys(data).length!==4)throw new LessonError('format');
 return checked({title:data.title,cards:data.cards});
}

export function pasteLesson(raw:string,language:ManualLanguage,title:string):LessonPack{
 checkSize(raw);
 const cards:Item[]=[];
 for(const [i,line] of raw.split(/\r\n?|\n/).entries()){
  if(!line.trim())continue;
  const fields=line.split('\t');
  if(fields.length!==2)throw new LessonError('columns',i+1);
  const c={language,front:fields[0].trim(),back:fields[1].trim()};
  checkItem(c,i+1);
  cards.push(c);
  if(cards.length>CARD_LIMIT)throw new LessonError('count');
 }
 return checked({title,cards});
}

// Match composed and decomposed accents, but keep case and diacritics significant.
const key=({language,front,back}:Item)=>JSON.stringify([language,front.trim().normalize('NFC'),back.trim().normalize('NFC')]);
function newId(){
 if(crypto.randomUUID)return crypto.randomUUID();
 // Local HTTP can still use getRandomValues.
 const bytes=crypto.getRandomValues(new Uint8Array(16));
 bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
export function planLesson(store:Parameters<typeof planStudyImport>[0],pack:LessonPack,resolve?:SourceLanguage){
 const deck=checked(pack).title.trim();
 const seen=new Set(readStudy(store).filter(c=>c.deck===deck).map(c=>key(item(c,resolve))));
 const cards:Flashcard[]=[],now=Date.now();
 for(const c of pack.cards){
  const pair=key(c);
  if(seen.has(pair))continue;
  seen.add(pair);
  const {language,front,back}=c;
  cards.push({id:newId(),...manualSource(language,deck,front),front,back,deck,createdAt:now,due:now,interval:0,reviews:0});
 }
 const plan=planStudyImport(store,JSON.stringify({format:'platinum-study',version:1,cards}));
 return {deck,added:plan.added,skipped:pack.cards.length-plan.added,apply:plan.apply};
}
