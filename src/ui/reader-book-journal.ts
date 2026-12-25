import {tr} from './locale';
import {readerStorage,readerResourceName} from './reader-storage';
import {libraryKey,parseReaderLibrary} from './reader-files';
import {removeJournalRecords} from './reader-book-store';
import {recoverReaderArchive} from './reader-archive-database';

const prefix='reader-book-operation-v1:';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export interface BookOperation {version:1; kind:'import'|'delete'; bookId:string; ids:string[]}
export function validateOperation(value:unknown):BookOperation{
  const v=value as BookOperation;
  if(!v||Object.keys(v).sort().join()!=='bookId,ids,kind,version'||v.version!==1||
    !['import','delete'].includes(v.kind)||!uuid.test(v.bookId)||!Array.isArray(v.ids)||
    !v.ids.length||v.ids.length>20000||!v.ids.every(id=>typeof id==='string'&&uuid.test(id))||
    new Set(v.ids).size!==v.ids.length)throw new Error(tr('Повреждён журнал операций с книгами. Очистка остановлена.'));
  return v;
}
export function beginBookOperation(kind:BookOperation['kind'],bookId:string,ids:string[]){
  const value=validateOperation({version:1,kind,bookId,ids});
  const key=prefix+bookId;
  if(readerStorage.getItem(key)!==null)throw new Error(tr('Для этой книги уже есть незавершённая операция.'));
  readerStorage.setItem(key,JSON.stringify(value));
}
let releaseSession:(()=>void)|undefined,sessionStarting:Promise<void>|undefined,sessionRequest:Promise<unknown>|undefined,operating=false;
export function startReaderSession():Promise<void>{
  if(releaseSession)return Promise.resolve();
  if(!navigator.locks)return Promise.reject(new Error(tr('Блокировка вкладок недоступна.')));
  return sessionStarting??=new Promise<void>((resolve,reject)=>{
    sessionRequest=navigator.locks.request(readerResourceName('slovar-reader-session-v1'),{mode:'shared'},async()=>{
      await recoverReaderArchive();
      await new Promise<void>(release=>{releaseSession=release;sessionStarting=undefined;resolve();});
    });
    void sessionRequest.catch(reject);
  });
}
export async function withBookOperationLock<T>(run:()=>Promise<T>):Promise<T>{
  if(!navigator.locks)throw new Error(tr('Без блокировки вкладок операции с книгами недоступны.'));
  if(operating)throw new Error(tr('Дождитесь завершения операции с книгой.'));
  operating=true;
  const hadSession=!!releaseSession,previous=sessionRequest;releaseSession?.();releaseSession=undefined;
  try{
    if(hadSession)await previous;
    return await navigator.locks.request(readerResourceName('slovar-reader-session-v1'),{mode:'exclusive',ifAvailable:true},lock=>{
      if(!lock)throw new Error(tr('Закройте другие вкладки читалки и повторите операцию с книгой.'));
      return run();
    });
  }finally{
    // Reacquire only after the exclusive callback has returned, never inside it.
    try{if(hadSession)await startReaderSession();}finally{operating=false;}
  }
}
export async function reconcileBookOperations(){
  // Caller holds the same exclusive lock as import/delete. A damaged catalog is
  // never treated as empty. No IDs are inferred from the contents database.
  const keys=readerStorage.keys().filter(k=>k.startsWith(prefix));
  if(keys.length>100)throw new Error(tr('Слишком много незавершённых операций. Очистка остановлена.'));
  for(const key of keys){
    const journalRaw=readerStorage.getItem(key)!;
    const op=validateOperation(JSON.parse(journalRaw));
    if(key!==prefix+op.bookId)throw new Error(tr('Некорректный ключ журнала.'));
    const raw=readerStorage.getItem(libraryKey);
    if(raw===null)throw new Error(tr('Каталог отсутствует: автоматическая очистка запрещена.'));
    const library=parseReaderLibrary(raw);
    const linked=library.documents.filter(d=>d.book?.id===op.bookId||op.ids.includes(d.id));
    if(linked.length){
      // A fully linked import is complete; a fully linked delete was not committed.
      // Clear only the journal, never referenced data. Partial linkage remains for inspection.
      if(linked.length===op.ids.length&&linked.every(d=>d.book?.id===op.bookId&&op.ids.includes(d.id))){
        if(readerStorage.getItem(key)===journalRaw)readerStorage.removeItem(key);
      }
      continue;
    }
    const confirmed=()=>readerStorage.getItem(libraryKey)===raw&&readerStorage.getItem(key)===journalRaw;
    await removeJournalRecords(op.ids,op.bookId,confirmed);
    if(!confirmed())throw new Error(tr('Каталог изменился: сверка остановлена.'));
    readerStorage.removeItem(key);
  }
}
