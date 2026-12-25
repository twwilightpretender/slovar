import {tr,uiEnglish} from './locale';
import {readerResourceName} from './reader-storage';
import {bookDatabase,createReaderStore} from './reader-archive-database';
// Separate immutable book sections from legacy editable TXT and annotation storage.
const {name:DB,store:STORE}=bookDatabase;
export interface StoredBookSection { id:string; bookId:string; text:string }
let connection:Promise<IDBDatabase>|undefined;
function db(){
  return connection??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(readerResourceName(DB),1);
    req.onupgradeneeded=()=>createReaderStore(req.result,STORE);
    req.onerror=()=>{connection=undefined;reject(req.error);};
    req.onblocked=()=>{connection=undefined;reject(new Error(tr('Хранилище книг заблокировано другой вкладкой.')));};
    req.onsuccess=()=>{const value=req.result;value.onversionchange=()=>{value.close();connection=undefined;};resolve(value);};
  });
}
async function transaction<T>(mode:IDBTransactionMode,run:(s:IDBObjectStore)=>()=>T):Promise<T>{
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(STORE,mode);
    tx.onabort=()=>reject(tx.error??new Error(tr('Операция с книгой отменена.')));
    tx.onerror=()=>reject(tx.error??new Error(tr('Не удалось записать книгу.')));
    let result:()=>T;
    try{result=run(tx.objectStore(STORE));}catch(e){tx.abort();reject(e);return;}
    tx.oncomplete=()=>{try{resolve(result());}catch(e){reject(e);}};
  });
}
// WebKit can reject Blob/File writes in an ephemeral profile while accepting bytes.
// Queue the PDF first: a failed Blob after other requests can stall the transaction.
async function writeBook(bookId:string,original?:Blob,sections?:StoredBookSection[]){
  let blobRejected=false;
  const commit=(blob?:Blob|ArrayBuffer)=>transaction('readwrite',s=>{
    if(blob){
      const record={id:'pdf:'+bookId,bookId,blob};
      const request=sections?s.add(record):s.put(record);
      if(blob instanceof Blob)request.onerror=()=>{blobRejected=request.error?.name==='UnknownError';};
    }
    if(sections)for(const section of sections)s.add(section);
    return ()=>undefined;
  }).catch(error=>{
    if(blob&&error instanceof DOMException&&error.name==='QuotaExceededError')
      throw new Error(uiEnglish()?'Not enough browser storage for this PDF.':'В хранилище браузера недостаточно места для этого PDF.');
    throw error;
  });
  try{await commit(original);}catch(error){
    if(!original||!blobRejected)throw error;
    await commit(await original.arrayBuffer());
  }
}
export async function putBookSections(sections:StoredBookSection[],original?:Blob){
  if(!sections.length||new Set(sections.map(s=>s.id)).size!==sections.length)throw new Error(tr('Некорректные разделы книги.'));
  await writeBook(sections[0].bookId,original,sections);
}
export async function readBookSection(id:string,bookId:string):Promise<string>{
  return transaction('readonly',s=>{
    const req=s.get(id);
    return ()=>{
      const value=req.result as StoredBookSection|undefined;
      if(!value||value.id!==id||value.bookId!==bookId||typeof value.text!=='string')throw new Error(tr('Раздел книги не найден в локальном хранилище.'));
      return value.text;
    };
  });
}
export async function removeBookSections(ids:string[],bookId?:string){
  await transaction('readwrite',s=>{for(const id of ids)s.delete(id);if(bookId)s.delete('pdf:'+bookId);return ()=>undefined;});
}

export interface BookRecord { id:string; bookId:string; text?:string; blob?:Blob }
function decodeBookRecord({blob,...record}:Omit<BookRecord,'blob'>&{blob?:Blob|ArrayBuffer}):BookRecord{
  return {...record,blob:blob instanceof ArrayBuffer?new Blob([blob],{type:'application/pdf'}):blob};
}
export async function readPdfOriginal(bookId:string):Promise<Blob|undefined>{
  return transaction('readonly',s=>{const req=s.get('pdf:'+bookId);return ()=>{
    if(req.result?.bookId!==bookId)return;
    const {blob}=decodeBookRecord(req.result);
    return blob instanceof Blob?blob:undefined;
  };});
}
export async function putPdfOriginal(bookId:string,blob:Blob){
  await writeBook(bookId,blob);
}

export const countBookRecords=()=>transaction('readonly',s=>{const req=s.count();return ()=>req.result;});
export async function allBookRecords():Promise<BookRecord[]>{
  return transaction('readonly',s=>{const req=s.getAll();return ()=>req.result.map(decodeBookRecord);});
}

// Used only with an exact operation journal, never as an orphan sweep.
export async function removeJournalRecords(ids:string[],bookId:string,confirmed:()=>boolean){
  await transaction('readwrite',s=>{
    for(const id of [...ids,'pdf:'+bookId]){
      const req=s.get(id);
      req.onsuccess=()=>{
        if(!confirmed()||(req.result&&req.result.bookId!==bookId)){s.transaction.abort();return;}
        if(req.result)s.delete(id);
      };
    }
    return ()=>undefined;
  });
}
