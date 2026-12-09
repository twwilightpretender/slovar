import assert from 'node:assert/strict';
import {mdxFixture} from './mdx-fixture.js';
export async function checkPerfCache({evaluate}){
 const mdx1=[...mdxFixture([['alias','@@@LINK=concept'],['concept','definition']]).bytes];
 const mdx2=[...mdxFixture([['alias','@@@LINK=conceptual'],['conceptual','definition']]).bytes];
 const same1=[...mdxFixture([['alpha','body']]).bytes],same2=[...mdxFixture([['delta','body']]).bytes];
 assert.equal(same1.length,same2.length);
 const result=await evaluate(async(mdx1,mdx2,same1,same2)=>{
  const dbg=window.__dbg,call=m=>dbg.call(m),sleep=ms=>new Promise(r=>setTimeout(r,ms));
  function gls(id,entries,mtime=123){return {id,format:'gls',folder:'',main:new File(['### Glossary section:\n',...entries],id,{lastModified:mtime}),mdd:[],aux:{},res:{}};}
  const mdx=(bytes,mtime)=>({id:'redirect.mdx',format:'mdx',folder:'',main:new File([new Uint8Array(bytes)],'redirect.mdx',{lastModified:mtime}),mdd:[],aux:{},res:{}});
  const data=Array.from({length:250003},(_,i)=>'word'+String(i).padStart(6,'0')+'\nbody\n\n');
  data.push('conceptual\nfirst\n\n');
  const normal=[gls('big.gls',data),gls('duplicate.gls',['conceptual\nsecond\n\n','conception\nother\n\n'])];
  const open=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('slovar-merged',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  async function get(key){const db=await open();try{return await new Promise((ok,no)=>{const r=db.transaction('m').objectStore('m').get(key);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}finally{db.close();}}
  async function replace(fn){const db=await open();try{await new Promise((ok,no)=>{const t=db.transaction('m','readwrite');t.oncomplete=ok;t.onabort=t.onerror=()=>no(t.error);fn(t.objectStore('m'));});}finally{db.close();}}
  async function waitManifest(pred){for(let i=0;i<100;i++){const m=await get('manifest');if(m&&pred(m))return m;await sleep(50);}throw Error('manifest timeout');}
  const load=sources=>call({t:'load',sources});
  const first=await load(normal);
  if(first.total!==250006||first.phases.merged!==undefined)throw Error('unexpected initial total');
  const manifest=await waitManifest(m=>m.total===first.total);
  const a=await get('data:0'),b=await get('data:1');
  if(a.o.length!==250000||b.o.length!==6)throw Error('chunk lengths');
  const search=enabled=>call({t:'search',q:'conxeptual',enabled});
  const both=await search([true,true]),second=await search([false,true]);
  const all=both.items.find(i=>i.h==='conceptual'),only=second.items.find(i=>i.h==='conceptual');
  if(!both.fuzzy||!second.fuzzy||!all||all.dicts.length!==2||!only||only.dicts.length!==1||only.dicts[0]!==1)throw Error('dedup/mask regression');
  const warm=await load(normal);
  if(warm.phases.merged===undefined)throw Error('chunk restore missed');
  function combine(x,y){const z=new x.constructor(x.length+y.length);z.set(x);z.set(y,x.length);return z;}
  const legacy={k:a.k+'\u0001'+b.k,o:combine(a.o,b.o),d:combine(a.d,b.d),e:combine(a.e,b.e),c:combine(a.c,b.c)};
  await replace(s=>{s.clear();s.put(manifest.sig,'sig');s.put(legacy,'data');});
  const fromLegacy=await load(normal);
  if(fromLegacy.phases.merged===undefined)throw Error('legacy restore missed');
  await replace(s=>{s.clear();s.put(manifest.sig,'sig');s.put(manifest,'manifest');s.put(a,'data:0');});
  const recovered=await load(normal);
  if(recovered.phases.merged!==undefined)throw Error('incomplete cache accepted');
  await waitManifest(m=>m.sig===manifest.sig);
  for(let i=0;i<100&&!(await get('data:1'));i++)await sleep(50);
  if(!(await get('data:1')))throw Error('cache not rebuilt');
  await load([gls('bad.gls',['bad\u0001key\nbody\n\n'])]);
  await sleep(350);
  if((await get('manifest'))?.sig!==manifest.sig)throw Error('aborted replacement lost prior cache');
  const afterAbort=await load(normal);
  if(afterAbort.phases.merged===undefined)throw Error('prior cache unavailable');
  await load([mdx(mdx1,100)]);
  const redirect=async()=>{const r=await call({t:'search',q:'alias',enabled:[true]});return r.items.map(i=>i.h);};
  if(!(await redirect()).includes('concept')||!(await redirect()).includes('concept'))throw Error('redirect cache');
  await load([mdx(mdx2,101)]);
  const changed=await redirect();if(!changed.includes('conceptual')||changed.includes('concept'))throw Error('stale redirect cache');
  await load([mdx(same1,101)]);const aSearch=await call({t:'search',q:'alpha',enabled:[true]});if(!aSearch.items.some(x=>x.h==='alpha'))throw Error('MDX original');
  const sameChanged=await load([mdx(same2,101)]);if(sameChanged.phases.merged!==undefined||!(await call({t:'search',q:'delta',enabled:[true]})).items.some(x=>x.h==='delta'))throw Error('same-size/mtime MDX not invalidated');
  await load(normal);
  const old=call({t:'search',q:'wordxxxxxx',enabled:[true,true]});
  const newer=call({t:'search',q:'conceptual',enabled:[true,true]});
  const latest=await newer;await old;
  if(!latest.items.some(x=>x.h==='conceptual'))throw Error('latest search was lost');
  return {sameSizeMtimeMDX:true,latestSearch:true,total:first.total,chunks:2,warm:!!warm.phases.merged||warm.phases.merged===0,legacy:fromLegacy.phases.merged!==undefined,recovery:recovered.phases.merged===undefined,rollback:afterAbort.phases.merged!==undefined};
 },mdx1,mdx2,same1,same2);
 assert.equal(result.total,250006);console.log('Merged index + search regression',JSON.stringify(result));
}
