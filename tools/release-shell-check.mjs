// Exercise the shipped service worker handlers with an isolated CacheStorage
// model. Browser scheduling, quota and process termination need the CDP test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';
const prior=execFileSync('git',['show','3815c1d:public/sw.js'],{encoding:'utf8'});
const current=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
const scope='https://fixture.invalid/dict/',db=new Map();
let rejectInstall=false,rejectClaim=false;
const caches={
  keys:async()=>[...db.keys()],delete:async key=>db.delete(key),
  async match(input,{cacheName}){
    const hit=db.get(cacheName)?.get(input.url??input);
    return hit instanceof Response?hit.clone():hit;
  },
  async open(key){
    if(!db.has(key))db.set(key,new Map());
    const files=db.get(key);
    return {
      async addAll(requests){
        if(rejectInstall)throw Error('interrupted shell download');
        for(const r of requests)files.set(r.url,key);
      },
      match:async input=>files.get(input.url??input),
      put:async(input,response)=>files.set(input.url??input,response.clone()),
    };
  },
};
function worker(source,version){
  const events=new Map(),fixture=source.replace("'slovar-shell-build'",JSON.stringify(version))
    .replace('/* build shell */ []',JSON.stringify(['index.html','assets/'+version+'.js']));
  runInNewContext(fixture,{URL,Request,Response,caches,fetch:()=>{throw Error('offline');},
    self:{registration:{scope},clients:{claim:async()=>{if(rejectClaim)throw Error('claim failed');}},addEventListener:(event,fn)=>events.set(event,fn)}});
  function dispatch(type,extra={}){
    let result;
    events.get(type)({...extra,waitUntil:p=>{result=p;},respondWith:p=>{result=p;}});
    return result;
  }
  return {install:()=>dispatch('install'),activate:()=>dispatch('activate'),
    asset:v=>dispatch('fetch',{request:new Request(scope+'assets/'+v+'.js')}),
    page:()=>dispatch('fetch',{request:{mode:'navigate',method:'GET',url:scope}})};
}
const foreign='slovar-scoped-shell:other:keep',pack='slovar-fr-fixture';
await caches.open(foreign);await caches.open(pack);
const a=worker(prior,'published'),b=worker(prior,'incomplete'),c=worker(current,'candidate');
await a.install();await a.activate();
const previous=await a.page();
rejectInstall=true;
await assert.rejects(b.install(),/interrupted/);
assert.equal(await a.asset('published'),previous);
rejectInstall=false;
await c.install();await c.activate();
assert.match(await c.page(),/candidate$/);
assert.equal(await c.asset('published'),previous,'previous complete shell must still serve its lazy asset');
assert.ok(db.has(foreign)&&db.has(pack));
assert.ok(![...db.keys()].some(k=>k.endsWith(':incomplete')));
await a.install();await a.activate();
assert.equal(await a.page(),previous);
assert.match(await a.asset('candidate'),/candidate$/);
console.log('PASS published shell, failed install, offline lazy asset after upgrade, rollback and unrelated caches');

db.clear();await caches.open(foreign);await caches.open(pack);
const A=worker(current,'A'),B=worker(current,'B'),C=worker(current,'C');
await A.install();await A.activate();
await B.install();await B.activate();
assert.match(await B.asset('A'),/:A$/);
await A.install();await A.activate();
assert.match(await A.page(),/:A$/);
assert.match(await A.asset('B'),/:B$/);
const failed=worker(current,'failed');
await failed.install();
rejectClaim=true;
await assert.rejects(failed.activate(),/claim failed/);
rejectClaim=false;
assert.match(await A.asset('B'),/:B$/);
await assert.rejects(A.asset('failed'),/offline/);
await C.install();await C.activate();
const restarted=worker(current,'C');
assert.match(await restarted.page(),/:C$/);
assert.match(await restarted.asset('A'),/:A$/,'retain the last activated shell after A → B → A → C');
await assert.rejects(restarted.asset('B'),/offline/);
assert.ok(db.has(foreign)&&db.has(pack));
assert.ok(![...db.keys()].some(k=>k.endsWith(':failed')||k.endsWith(':B')));
console.log('PASS activation order across A → B → A → C, failed activation and offline worker restart');
