// Public reader retains its existing storage names. Private reader separates the
// local library by authenticated account, without sending books to the server.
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
export const readerStorage={
 getItem:(key:string)=>localStorage.getItem(scope()+key),
 setItem:(key:string,value:string)=>localStorage.setItem(scope()+key,value),
 removeItem:(key:string)=>localStorage.removeItem(scope()+key),
 keys:()=>{const p=scope();return Object.keys(localStorage).filter(k=>k.startsWith(p)).map(k=>k.slice(p.length));}
};
export const readerResourceName=(name:string)=>scope()+name;
export function isReaderStorageEvent(key:string|null){return prefix!==undefined&&(key===null||key.startsWith(prefix+'reader-'));}
