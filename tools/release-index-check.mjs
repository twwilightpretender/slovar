// Test worker cache formats using disposable Maps. This adapter implements
// only the keyed requests the worker uses. Native IDB is tested by PERF_CACHE.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {syntheticWorker} from './synthetic-worker.mjs';

const stores={'slovar-index':new Map(),'slovar-merged':new Map()};
function transaction(name,mode){
  const writable=mode==='readwrite',snapshot=new Map(stores[name]);
  let pending=0,aborted=false;
  const tx={abort(){aborted=true;tx.onabort?.();},objectStore(){return {
    get:key=>request(()=>snapshot.get(key)),
    put:(value,key)=>request(()=>{assert.ok(writable);snapshot.set(key,structuredClone(value));}),
    clear:()=>request(()=>{assert.ok(writable);snapshot.clear();}),
  };}};
  function request(action){
    const req={};pending++;
    queueMicrotask(()=>{
      if(aborted)return;
      req.result=structuredClone(action());req.onsuccess?.();
      if(--pending===0&&!aborted){
        if(writable)stores[name]=snapshot;
        tx.oncomplete?.();
      }
    });
    return req;
  }
  return tx;
}
globalThis.indexedDB={open(name,version){
  assert.ok(Object.hasOwn(stores,name));assert.equal(version,1);
  const req={result:{transaction:(store,mode)=>{
    assert.equal(store,name==='slovar-index'?'idx':'m');
    return transaction(name,mode);
  }}};
  queueMicrotask(()=>req.onsuccess());return req;
}};
const name='Fixture.gls',file=new File(['### Glossary section:\nécole\nsynthetic\n\nété\nsummer\n'],name,{lastModified:1});
const sources=[{id:name,format:'gls',folder:'',main:file,mdd:[],aux:{},res:{}}];
const load=worker=>worker.call({t:'load',sources});
async function committed(){
  for(let i=0;i<100;i++){
    if(stores['slovar-merged'].has('data:0'))return;
    await delay(10);
  }
  throw Error('Timed out waiting for merged cache');
}
const old=await syntheticWorker(true);
assert.equal((await load(old)).total,2);
await committed();
const current=await syntheticWorker();
assert.notEqual((await load(current)).phases.merged,undefined);
const merged=stores['slovar-merged'],part=merged.get('data:0'),manifest=merged.get('manifest');
stores['slovar-merged']=new Map([['data',part],['sig',manifest.sig]]);
assert.notEqual((await load(current)).phases.merged,undefined,'single-record legacy cache');
stores['slovar-merged']=new Map([['manifest',manifest]]);
const readerCache=stores['slovar-index'].get(name);
assert.ok(readerCache);
stores['slovar-index'].set(name,{...readerCache,v:readerCache.v-1,cache:{}});
assert.equal((await load(current)).phases.merged,undefined,'incomplete manifest must be rebuilt');
await committed();
assert.equal(stores['slovar-index'].get(name).v,readerCache.v);
assert.notEqual((await load(current)).phases.merged,undefined,'rebuilt cache is reusable');
const hit=await current.call({t:'search',q:'ecole',enabled:[true]});
assert.equal(hit.items[0].h,'école');
console.log('PASS published worker cache, legacy single record, stale reader version, absent merged chunk, warm reopen and accented lookup (modeled stores)');
