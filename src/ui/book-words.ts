import {coverageSpelling,type CoverageSection} from '../core/coverage';
import {manualLanguage,type Flashcard,type ReadingDraft} from '../core/flashcards';
import {studyKey} from '../core/reading-picks';
import {readingContext} from '../core/reading-card';
import {readFlashcards} from '../private/profile-storage';
import {readerStorage} from './reader-storage';

export function savedForms(language:string,existing=readFlashcards()){
 const result=new Map<string,Flashcard[]>();
 const prefix=language==='fr'?/^(?:un|une|le|la|les) /:language==='de'?/^(?:der|die|das) /:/^(?:to|a|an|the) /;
 for(const card of existing){
  const lang=manualLanguage(card.sourceId);
  if(lang&&lang!=='other'&&lang!==language)continue;
  for(const entry of new Set([card.front,card.heading])){
   const word=coverageSpelling(entry.trim()).replace(prefix,'');
   if(!word||/\s/.test(word))continue;
   const key=studyKey(word,language),cards=result.get(key)??[];
   if(cards.at(-1)!==card)cards.push(card);
   result.set(key,cards);
  }
 }
 return result;
}

// Keep the occurrence and its document offset even when a chapter was split
// into multiple stored sections. A draft can be opened without saving the book.
export function excerpt(section:CoverageSection,start:number,end:number,title:string,language:string):ReadingDraft{
 const parts=section.parts??[];
 let part=parts.length-1;
 while(part>=0&&parts[part].start>start)part--;
 const id=parts[part]?.id??section.id;
 const split=parts[part+1];
 return {
  title,language,documentId:split&&end>split.start?undefined:id,
  start:start-(parts[part]?.start??0),quote:section.text.slice(start,end),
  ...readingContext(section.text,start,end),
 };
}

// Local scope for “skip here”. Include the entire selected text so two
// unsaved files or extracts with the same title don't share preferences.
export function selectionKey(title:string,sections:CoverageSection[]){
 let hash=2166136261;
 const feed=(value:string)=>{
  for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
  hash=Math.imul(hash^value.length,16777619);
 };
 feed(title);
 for(const section of sections){feed(section.title);feed(section.text);}
 return (hash>>>0).toString(36);
}

export function marks(key:string){
 const rows:unknown=JSON.parse(readerStorage.getItem(key)??'[]');
 if(!Array.isArray(rows)||rows.some(word=>typeof word!=='string'))throw Error('Invalid reading choices');
 return new Set<string>(rows);
}
