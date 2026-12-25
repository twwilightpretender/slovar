import {recoverReaderProfile} from './reader-storage';

export const bookDatabase={name:'slovar-reader-books-v1',store:'sections'};
export const noteDatabase={name:'slovar-reader-research-v1',store:'notes'};
export function createReaderStore(db:IDBDatabase,store:string){
  const table=db.createObjectStore(store,{keyPath:'id'});
  if(store===noteDatabase.store)table.createIndex('documentId','documentId');
}
export const recoverReaderArchive=()=>recoverReaderProfile([bookDatabase.name,noteDatabase.name]);

// Only an unpublished generation is written. Closing both connections before
// activation also makes immediate cleanup possible after a failed transfer.
export async function fillArchiveStore(base:string,schema:typeof bookDatabase,write:(db:IDBDatabase)=>Promise<void>){
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(base+schema.name,1);
    let created=false;
    req.onupgradeneeded=()=>{createReaderStore(req.result,schema.store);created=true;};
    req.onsuccess=()=>{
      if(!created){req.result.close();reject(Error('Duplicate reader database'));return;}
      resolve(req.result);
    };
    req.onerror=()=>reject(req.error);
  });
  try{await write(db);}finally{db.close();}
}

export function addArchiveRows(db:IDBDatabase,store:string,rows:object[]){
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(store,'readwrite',{durability:'strict'}),table=tx.objectStore(store);
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??Error('Archive write aborted'));
    try{for(const row of rows)table.add(row);}catch(error){tx.abort();reject(error);}
  });
}
