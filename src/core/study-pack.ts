import revisions from '../editions/revisions-043.json';
import readerCorrections from '../editions/revisions-09.json';
import {CARD_LIMIT,newCardId,manualLanguage,manualLanguages,manualSource,type ManualLanguage,type Flashcard} from './flashcards';
import {archiveLimit,planStudyImport,readStudy} from './study-storage';

export type LessonPack={title:string;cards:{language:ManualLanguage;front:string;back:string}[]};
type Item=LessonPack['cards'][number];
type SourceLanguage=(id:string)=>string;
export const lessonBytes=import.meta.env?.MODE==='desktop'?archiveLimit:1024*1024;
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
 // Iterate rather than splitting a large pasted sheet into millions of lines.
 let i=0;
 for(const [line] of raw.matchAll(/[^\r\n]*(?:\r\n?|\n|$)/g)){
  i++;
  if(!line.trim())continue;
  const fields=line.split('\t');
  if(fields.length!==2)throw new LessonError('columns',i);
  const c={language,front:fields[0].trim(),back:fields[1].trim()};
  checkItem(c,i);
  cards.push(c);
  if(cards.length>CARD_LIMIT)throw new LessonError('count');
  // Even an empty pair takes over 128 bytes once the v1 fields are added.
  if(cards.length*128>archiveLimit)throw new LessonError('size');
 }
 return checked({title,cards});
}

// Match composed and decomposed accents, but keep case and diacritics significant.
const key=({language,front,back}:Pick<Item,'front'|'back'>&{language:string})=>
 JSON.stringify([language,front.trim().normalize('NFC'),back.trim().normalize('NFC')]);
// Recognize only exact before/after pairs from a published Readers lesson.
// Never overwrite an existing card, annotation, or review history.
const corrections=new Map<string,Map<string,string>>();
for(const {title,language,front,previous,current,quote} of [...revisions,...readerCorrections]){
 const aliases=corrections.get(title)??new Map<string,string>();
 const pair=(meaning:string)=>key({language,front,back:meaning+'\n\n'+quote});
 aliases.set(pair(previous),pair(current));
 corrections.set(title,aliases);
}
export function planLesson(store:Parameters<typeof planStudyImport>[0],pack:LessonPack,resolve?:SourceLanguage){
 const deck=checked(pack).title.trim(),aliases=corrections.get(deck);
 const identity=(c:Item)=>{const pair=key(c);return aliases?.get(pair)??pair;};
 const seen=new Set(readStudy(store).filter(c=>c.deck===deck).map(c=>identity(item(c,resolve))));
 const cards:Flashcard[]=[],now=Date.now();
 for(const c of pack.cards){
  const pair=identity(c);
  if(seen.has(pair))continue;
  seen.add(pair);
  const {language,front,back}=c;
  cards.push({id:newCardId(),...manualSource(language,deck,front),front,back,deck,createdAt:now,due:now,interval:0,reviews:0});
 }
 const plan=planStudyImport(store,JSON.stringify({format:'platinum-study',version:1,cards}));
 return {deck,added:plan.added,skipped:pack.cards.length-plan.added,apply:plan.apply};
}
