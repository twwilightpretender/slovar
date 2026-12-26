import {readerResourceName} from './reader-storage';
import {noteDatabase,createReaderStore} from './reader-archive-database';
import type {ReaderDocument} from './reader-files';
import type {PdfMark,ImportedMark} from './reader-pdf-mark';
// Reader annotations are separate from dictionary caches and legacy reader text.
export interface ReaderNote {
  id:string; documentId:string; title:string; language:string; author?:string; source?:string;
  bookId?:string; chapter?:string; path?:string; page?:number; pageLabel?:string; part?:number;
  start:number; end:number; quote:string; before:string; after:string;
  comment:string; created:string; updated:string; revision?:number;
  pdf?:PdfMark;
}
export function pdfNote(section:ReaderDocument,language:string,text:string,start:number,quote:string,comment:string,pdf:PdfMark):ReaderNote{
  const book=section.book!,now=new Date().toISOString(),end=start+quote.length;
  return {id:crypto.randomUUID(),documentId:section.id,title:section.title,author:section.author,source:section.source,language,
    bookId:book.id,chapter:book.chapter,path:book.path,page:book.page,pageLabel:book.pageLabel,part:book.totalParts>1?book.part:undefined,
    start,end,quote,before:quote?text.slice(Math.max(0,start-32),start):'',after:quote?text.slice(end,end+32):'',
    comment,created:now,updated:now,pdf};
}
const {name:DB,store:STORE}=noteDatabase;
let connection:Promise<IDBDatabase>|undefined;
function db(){
  return connection??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(readerResourceName(DB),1);
    req.onupgradeneeded=()=>createReaderStore(req.result,STORE);
    req.onerror=()=>{connection=undefined;reject(req.error);};
    req.onsuccess=()=>{
      const value=req.result;
      value.onversionchange=()=>{value.close();connection=undefined;};
      resolve(value);
    };
  });
}
async function run<T>(mode:IDBTransactionMode, fn:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(STORE,mode);
    const req=fn(tx.objectStore(STORE));
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error??req.error??new Error('Transaction aborted'));
    tx.onerror=()=>reject(tx.error??req.error??new Error('Storage error'));
  });
}
export const readNotes=(id:string)=>run<ReaderNote[]>('readonly',s=>s.index('documentId').getAll(id));
// Notes always have string keys. Keep the one private transaction receipt
// outside that range and outside the documentId index, including on export.
const receipt=['platinum-sync-commit-v1'];
const noteRange=()=>import.meta.env?.MODE==='desktop'&&import.meta.env?.VITE_PLATINUM_BETA==='1'
  ? IDBKeyRange.bound('',[],false,true):undefined;
export const countNotes=()=>run<number>('readonly',s=>s.count(noteRange()));
export const allNotes=()=>run<ReaderNote[]>('readonly',s=>s.getAll(noteRange()));
export async function notesCommitted(batch:string){
  const saved=await run<{batch:string}|undefined>('readonly',s=>s.get(receipt));
  return saved?.batch===batch;
}
export async function forgetNoteReceipt(){
  // Only after the local journal is gone. A leftover receipt is ignored
  // by new batches and never treated as an annotation.
  try{await run('readwrite',s=>s.delete(receipt));}catch{/* Retry on next batch. */}
}
// A reattached original may already have local edits. Never replace them with
// the original comments or index the same native object twice.
export async function importPdfNotes(sections:ReaderDocument[],language:string,marks:ImportedMark[]){
  if(!marks.length)return;
  const database=await db();
  return new Promise<void>((resolve,reject)=>{
    const tx=database.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    const ids=new Set(sections.map(d=>d.id)),existing=store.getAll(noteRange());
    existing.onsuccess=()=>{
      const refs=new Set((existing.result as ReaderNote[]).filter(n=>ids.has(n.documentId)).map(n=>n.pdf?.ref));
      for(const {part,text,start,quote,comment,pdf} of marks){
        if(refs.has(pdf.ref))continue;
        refs.add(pdf.ref);
        store.add({...pdfNote(sections[part],language,text,start,quote,comment,pdf),revision:1});
      }
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error('PDF note import failed'));
  });
}
export class NoteConflict extends Error { constructor(){super('Note changed or was deleted in another tab');this.name='NoteConflict';} }
/** Compare and mutate in the same readwrite transaction; legacy notes start at revision zero. */
async function mutateNote(note:ReaderNote, remove:boolean, expected?:number):Promise<void>{
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(STORE,'readwrite'), store=tx.objectStore(STORE);
    let conflict=false;
    const request=store.get(note.id);
    request.onsuccess=()=>{
      const current=request.result as ReaderNote|undefined;
      if(expected===undefined ? !!current : !current || (current.revision??0)!==expected){conflict=true;tx.abort();return;}
      if(remove)store.delete(note.id);else store.put({...note,revision:(expected??0)+1});
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(conflict?new NoteConflict():tx.error??new Error('Note transaction aborted'));
    tx.onerror=()=>reject(tx.error??new Error('Note storage error'));
  });
}
// A mixed batch commits its receipt and every note in the same transaction.
export async function exchangeNotes(changes:[ReaderNote|undefined,ReaderNote][],batch?:string){
  if(!changes.length)return;
  const database=await db();
  return new Promise<void>((resolve,reject)=>{
    const tx=database.transaction(STORE,'readwrite',{durability:'strict'}),store=tx.objectStore(STORE);
    let conflict=false;
    if(batch)store.put({id:receipt,batch});
    for(const [prev,next] of changes){
      const lookup=store.get(next.id);
      lookup.onsuccess=()=>{
        const incoming={...next,revision:(prev?.revision??0)+1};
        if(JSON.stringify(lookup.result)!==JSON.stringify(prev)){
          conflict=true;tx.abort();return;
        }
        store.put(incoming);
      };
    }
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(conflict?new NoteConflict():tx.error??new Error('Note transaction aborted'));
  });
}
export const putNote=(note:ReaderNote,expected?:number)=>mutateNote(note,false,expected);
export const deleteNote=(note:ReaderNote)=>mutateNote(note,true,note.revision??0);
export function anchorMatches(text:string,n:ReaderNote){
  return !n.pdf?.unmatched&&n.start>=0&&n.end<=text.length&&n.end>n.start&&text.slice(n.start,n.end)===n.quote
    &&text.slice(Math.max(0,n.start-n.before.length),n.start)===n.before
    &&text.slice(n.end,n.end+n.after.length)===n.after;
}
export function notesMarkdown(notes:ReaderNote[]){
  return '# Исследовательские заметки\n\n'+[...notes].sort((a,b)=>a.created.localeCompare(b.created)).map(n=>
    '## '+n.title.replace(/[\r\n]/g,' ')+'\n\n'
    +n.quote.split(/\r?\n/).map(line=>'> '+line).join('\n')+'\n\n'
    +(n.comment?n.comment+'\n\n':'')
    +(n.author?'- Автор: '+n.author.replace(/[\r\n]/g,' ')+'\n':'')
    +(n.source?'- Источник: '+n.source.replace(/[\r\n]/g,' ')+'\n':'')
    +(n.page!==undefined?'- Физическая страница PDF: '+n.page+'\n':'')
    +(n.pageLabel&&n.pageLabel!==String(n.page)?'- Метка страницы PDF: '+n.pageLabel.replace(/[\r\n]/g,' ')+'\n':'')
    +(n.chapter?'- Раздел: '+n.chapter.replace(/[\r\n]/g,' ')+'\n':'')
    +(n.path&&n.page===undefined?'- Путь XHTML: '+n.path.replace(/[\r\n]/g,' ')+'\n':'')
    +(n.part!==undefined?'- Часть раздела: '+n.part+'\n':'')
    +'- Язык: '+(n.language||'не указан')+'\n- Позиция в исходном тексте (UTF-16): '+n.start+'–'+n.end
    +'\n- ID текста: '+n.documentId+'\n- Создано: '+n.created+'\n'
  ).join('\n---\n\n');
}
