import {buildCourse,type Course} from '../core/tutor-course';
import type {Flashcard} from '../core/flashcards';
import {marks} from './book-words';
import {readBookSection} from './reader-book-store';
import {libraryKey,parseReaderLibrary,textKey,type ReaderDocument} from './reader-files';
import {itemsOf} from './reader-shelf';
import {readerStorage} from './reader-storage';

export {cardSelection,type Course,type CourseChapter,type CourseWord} from '../core/tutor-course';
export interface CourseBook{
 id:string;title:string;author:string;lang:string;active:boolean;
 format:'txt'|'epub'|'pdf';docs:ReaderDocument[];
}

export async function listBooks():Promise<CourseBook[]>{
 const library=parseReaderLibrary(readerStorage.getItem(libraryKey));
 const works=itemsOf(library,()=>{/* A damaged reading position doesn't affect the text. */});
 return works.sort((a,b)=>b.state.updated-a.state.updated).map((w):CourseBook=>({
  id:w.id,title:w.title,author:w.author,docs:w.docs,active:w.docs.some(d=>d.id===library.active),
  format:w.format==='EPUB'?'epub':w.format==='PDF'?'pdf':'txt',
  lang:['en','fr','de'].includes(w.lang)?w.lang:'',
 })).sort((a,b)=>Number(b.active)-Number(a.active));
}

export async function readText(doc:ReaderDocument):Promise<string>{
 if(doc.book)return readBookSection(doc.id,doc.book.id);
 const text=readerStorage.getItem(textKey(doc.id));
 if(text===null)throw Error('Missing book text');
 return text;
}

export async function loadCourse(
 book:CourseBook,lang:string,cards:readonly Flashcard[],goal:number,signal?:AbortSignal
):Promise<Course>{
 return buildCourse(book.docs,lang,cards,marks('reader-known-v1:'+lang),goal,readText,signal);
}
