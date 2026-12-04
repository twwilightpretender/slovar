// Reader annotations are separate from dictionary caches and legacy reader text.
export interface ReaderNote {
  id:string; documentId:string; title:string; language:string; author?:string; source?:string;
  bookId?:string; chapter?:string; path?:string; page?:number; pageLabel?:string; part?:number;
  start:number; end:number; quote:string; before:string; after:string;
  comment:string; created:string; updated:string;
}
const DB='slovar-reader-research-v1', STORE='notes';
let connection:Promise<IDBDatabase>|undefined;
function db(){
  return connection??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>{
      const store=req.result.createObjectStore(STORE,{keyPath:'id'});
      store.createIndex('documentId','documentId');
    };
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
export const allNotes=()=>run<ReaderNote[]>('readonly',s=>s.getAll());
export const putNote=(note:ReaderNote)=>run('readwrite',s=>s.put(note));
export const deleteNote=(id:string)=>run('readwrite',s=>s.delete(id));
export function anchorMatches(text:string,n:ReaderNote){
  return n.start>=0&&n.end<=text.length&&n.end>n.start&&text.slice(n.start,n.end)===n.quote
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
