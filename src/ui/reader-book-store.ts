import {tr} from './locale';
import {readerResourceName} from './reader-storage';
// Separate immutable book sections from legacy editable TXT and annotation storage.
const DB='slovar-reader-books-v1', STORE='sections';
export interface StoredBookSection { id:string; bookId:string; text:string }
let connection:Promise<IDBDatabase>|undefined;
function db(){
  return connection??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(readerResourceName(DB),1);
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'id'});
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
export async function putBookSections(sections:StoredBookSection[],original?:Blob){
  if(!sections.length||new Set(sections.map(s=>s.id)).size!==sections.length)throw new Error(tr('Некорректные разделы книги.'));
  await transaction('readwrite',s=>{for(const section of sections)s.add(section);if(original)s.add({id:'pdf:'+sections[0].bookId,bookId:sections[0].bookId,blob:original});return ()=>undefined;});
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

export async function readPdfOriginal(bookId:string):Promise<Blob|undefined>{
  return transaction('readonly',s=>{const req=s.get('pdf:'+bookId);return ()=>{const v=req.result;return v?.bookId===bookId&&v.blob instanceof Blob?v.blob:undefined;};});
}
export async function putPdfOriginal(bookId:string,blob:Blob){
  await transaction('readwrite',s=>{s.put({id:'pdf:'+bookId,bookId,blob});return ()=>undefined;});
}

export interface BookRecord { id:string; bookId:string; text?:string; blob?:Blob }
export async function allBookRecords():Promise<BookRecord[]>{
  return transaction('readonly',s=>{const req=s.getAll();return ()=>req.result;});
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
