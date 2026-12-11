// Exercise the shipped service worker handlers with an isolated CacheStorage
// model. Browser scheduling, quota and process termination need the CDP test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';
const prior=execFileSync('git',['show','3815c1d:public/sw.js'],{encoding:'utf8'});
const current=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
const scope='https://fixture.invalid/dict/',db=new Map();
let rejectInstall=false;
const caches={
  keys:async()=>[...db.keys()],delete:async key=>db.delete(key),
  async open(key){
    if(!db.has(key))db.set(key,new Map());
    const files=db.get(key);
    return {
      async addAll(requests){
        if(rejectInstall)throw Error('interrupted shell download');
        for(const r of requests)files.set(r.url,key);
      },
      match:async input=>files.get(input.url??input),
    };
  },
};
function worker(source,version){
  const events=new Map(),fixture=source.replace("'slovar-shell-build'",JSON.stringify(version))
    .replace('/* build shell */ []',JSON.stringify(['index.html','assets/'+version+'.js']));
  runInNewContext(fixture,{URL,Request,caches,fetch:()=>{throw Error('offline');},
    self:{registration:{scope},clients:{claim:async()=>{}},addEventListener:(event,fn)=>events.set(event,fn)}});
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
