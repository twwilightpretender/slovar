// Legacy profiles retain their original keys. The private site scopes all
// generations, including the recovery journal and the session lock, by account.
const privateMode=import.meta.env?.MODE==='private-unified';
let prefix:string|undefined=privateMode?undefined:'';
export function configureReaderStorage(identity:string){
 if(!privateMode)return;
 if(!identity)throw Error('Reader requires an authenticated profile');
 const next='reader-private-v1:'+encodeURIComponent(identity)+':';
 if(prefix!==undefined&&prefix!==next)throw Error('Reload before changing reader account');
 prefix=next;
}
function scope(){if(prefix===undefined)throw Error('Reader profile unavailable');return prefix;}
const active='reader-archive-active-v1',pending='reader-archive-pending-v1';
const generationPrefix='reader-archive-data-v1:';
const token=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function generation(id:string){
 if(!token.test(id))throw Error('Invalid reader profile');
 return scope()+generationPrefix+id+':';
}
// Pin the tab to its original generation. The old reader's pagehide handler
// must never replace a newly imported position during the final reload.
let bound:string|undefined;
function readerPrefix(){
 if(bound===undefined){
  const id=localStorage.getItem(scope()+active);
  bound=id===null?scope():generation(id);
 }
 return bound;
}
const keyFor=(key:string)=>(key.startsWith('reader-')?readerPrefix():scope())+key;
// A sync preview can replace positions just before reload. Prevent stale
// pagehide callbacks of the outgoing document from overwriting them.
let leaving=false;
export function finishSyncedReader(){leaving=true;}
function notifySync(key:string){
 if(import.meta.env?.MODE==='desktop'&&import.meta.env?.VITE_PLATINUM_BETA==='1'&&
    /^(pd-(cat-|tutor-|room-design-|word-peak-|study-room)|reader-(known-|bookmarks-))/.test(key))
   window.dispatchEvent(new Event('platinum-sync-dirty'));
}
export const readerStorage={
 getItem:(key:string)=>localStorage.getItem(keyFor(key)),
 setItem:(key:string,value:string)=>{if(!leaving){localStorage.setItem(keyFor(key),value);notifySync(key);}},
 removeItem:(key:string)=>{if(!leaving){localStorage.removeItem(keyFor(key));notifySync(key);}},
 keys:()=>{
  const p=readerPrefix(),staged=scope()+generationPrefix;
  return Object.keys(localStorage).filter(k=>k.startsWith(p)&&(p!==scope()||!k.startsWith(staged))).map(k=>k.slice(p.length));
 }
};
// The lock spans all generations, even during activation.
export const readerResourceName=(name:string)=>(name==='slovar-reader-session-v1'?scope():readerPrefix())+name;
// Account-scoped preferences (non-reader keys) survive reader generation changes.
export function isProfileStorageEvent(key:string|null,...names:string[]){
 return prefix!==undefined&&(key===null||names.some(name=>key===prefix+name));
}
export function isReaderStorageEvent(key:string|null){return prefix!==undefined&&(key===null||key.startsWith(prefix+'reader-'));}

export function hasRestoredReader(){return localStorage.getItem(scope()+active)!==null;}
export function stageReaderProfile(){
 const journal=scope()+pending;
 if(hasRestoredReader()||localStorage.getItem(journal)!==null)throw Error('Reader profile unavailable');
 const id=crypto.randomUUID(),base=generation(id);
 localStorage.setItem(journal,id);
 return {
  base,
  activate(){
   if(hasRestoredReader()||localStorage.getItem(journal)!==id)throw Error('Reader profile changed');
   // The only commit point. Failure before here leaves the old profile active.
   localStorage.setItem(scope()+active,id);
   try{localStorage.removeItem(journal);}catch{/* Startup finishes this step. */}
  }
 };
}
// Only called under the account's Web Lock. Never infer ownership by scanning
// existing libraries, and never delete a generation whose activation succeeded.
export async function recoverReaderProfile(databases:string[]){
 const journal=scope()+pending,id=localStorage.getItem(journal);
 if(id===null)return;
 const base=generation(id);
 if(localStorage.getItem(scope()+active)!==id){
  for(const name of databases)await new Promise<void>((resolve,reject)=>{
   const req=indexedDB.deleteDatabase(base+name);
   req.onsuccess=()=>resolve();
   req.onerror=()=>reject(req.error);
   req.onblocked=()=>reject(Error('Reader profile is still open'));
  });
  for(const key of Object.keys(localStorage))if(key.startsWith(base))localStorage.removeItem(key);
 }
 if(localStorage.getItem(journal)===id)localStorage.removeItem(journal);
}
