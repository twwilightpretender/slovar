// Serialized into the existing CDP runner's fresh profile. Only the seed phase
// creates records. Verification must also detect a missing DB, store or file.
export async function releaseProfile(seed){
  const bookId='00000000-0000-4000-8000-000000000001',docId='00000000-0000-4000-8000-000000000002';
  const name='Synthetic.gls',link='https://disk.yandex.ru/d/release_fixture';
  const body='### Glossary section:\nécole\nSynthetic article.\n\n';
  const text='École · чтение · 日本語';
  const chapter={id:docId,title:text,book:{id:bookId,title:text,chapter:'Part I',path:'one.xhtml',part:1,totalParts:1,number:1,total:1,format:'epub'}};
  const txtId='00000000-0000-4000-8000-000000000003';
  const prefs={
    'reader-library-v1':JSON.stringify({active:docId,documents:[{id:txtId,title:'TXT'},chapter]}),
    ['reader-text-v1:'+txtId]:text,['reader-view-v1:'+txtId]:JSON.stringify({caret:4,editing:true}),
    ['reader-bookmarks-v1:'+bookId]:JSON.stringify([{id:docId,documentId:docId,offset:0,title:text,created:'2026-01-03'}]),
    'flashcards-v1':JSON.stringify([{id:bookId,sourceId:name,sourceName:name,heading:'école',front:'école',back:'школа',deck:text,createdAt:1,interval:0,due:1,reviews:0}]),
    recent:JSON.stringify(['école']),fav:JSON.stringify([name]),theme:'dark',src:'cloud',cloudlink:link,
  };
  const root=await navigator.storage.getDirectory();
  const cloud=await root.getDirectoryHandle('cloud',{create:seed});
  const dir=await cloud.getDirectoryHandle('d_release_fixture',{create:seed});
  const manifest=JSON.stringify({name:'Fixture',link,items:{[name]:{path:name,stored:'fa_0',size:new Blob([body]).size,md5:'',modified:'2026-01-01'}}});
  for(const [key,value] of Object.entries(prefs))if(seed)localStorage.setItem(key,value);
  for(const [filename,content] of [['fa_0',body],['manifest.json',manifest]]){
    const handle=await dir.getFileHandle(filename,{create:seed});
    if(seed){const w=await handle.createWritable();await w.write(content);await w.close();}
    if(await (await handle.getFile()).text()!==content)throw Error('OPFS changed: '+filename);
  }
  async function record(dbName,storeName,value){
    const db=await new Promise((ok,no)=>{
      const r=indexedDB.open(dbName,1);
      r.onupgradeneeded=()=>{
        if(!seed){r.transaction.abort();return;}
        const store=r.result.createObjectStore(storeName,{keyPath:'id'});
        if(storeName==='notes')store.createIndex('documentId','documentId');
      };
      r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
    });
    try{return await new Promise((ok,no)=>{
      const tx=db.transaction(storeName,seed?'readwrite':'readonly'),store=tx.objectStore(storeName);
      if(seed)store.add(value);
      const req=store.get(value.id);
      tx.oncomplete=()=>ok(req.result);tx.onabort=()=>no(tx.error);
    });}finally{db.close();}
  }
  const section=await record('slovar-reader-books-v1','sections',{id:docId,bookId,text});
  const note=await record('slovar-reader-research-v1','notes',{id:bookId,documentId:docId,bookId,title:text,
    language:'fr',start:0,end:5,quote:'École',before:'',after:text.slice(5),comment:text,created:'2026-01-03',updated:'2026-01-03'});
  return {prefs:Object.fromEntries(Object.keys(prefs).map(k=>[k,localStorage.getItem(k)])),section,note};
}
