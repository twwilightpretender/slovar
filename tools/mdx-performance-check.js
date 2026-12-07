import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {rolldown} from 'rolldown';
import {mdxFixture} from './mdx-fixture.js';
const tmp=await mkdtemp(path.join(tmpdir(),'slovar-mdx-perf-'));
try{
 const bundle=await rolldown({input:'src/readers/mdx.ts'});const out=path.join(tmp,'mdx.mjs');await bundle.write({file:out,format:'esm'});await bundle.close();
 const {mdx}=await import(pathToFileURL(out));
 const entries=Array.from({length:19},(_,i)=>['word'+String(i).padStart(2,'0'),'body '+i]);
 const fixture=mdxFixture(entries);
 const resources=mdxFixture([['/a.png',Buffer.from([1,2,3])],['/b.png',Buffer.from([4,5])]],{mdd:true});
 function counted(data,name){
  let reads=0,fail=false;
  class Counted extends File{slice(start,end,type){if(start===data.recordStart){reads++;if(fail){fail=false;throw Error('synthetic read failure');}}return super.slice(start,end,type);}}
  return {file:new Counted([data.bytes],name),reads:()=>reads,fail:()=>{fail=true;}};
 }
 const main=counted(fixture,'fixture.mdx'),mdd=counted(resources,'fixture.mdd');
 const src={id:'fixture',format:'mdx',folder:'',main:main.file,mdd:[mdd.file],aux:{},res:{}};
 const {reader,cache}=await mdx.open(src,undefined,()=>{});
 assert.deepEqual(reader.headwords,entries.map(e=>e[0]));assert.equal(reader.headwords.length,19);
 assert.deepEqual(await Promise.all(entries.map((_,i)=>reader.read(i))),entries.map(e=>e[1]));
 assert.equal(main.reads(),1,'one shared in-flight record read');
 assert.deepEqual(await Promise.all([reader.resource('a.png'),reader.resource('b.png')]).then(a=>a.map(x=>[...x.data])),[[1,2,3],[4,5]]);
 assert.equal(mdd.reads(),1,'one shared MDD record read');
 const retry=counted(fixture,'retry.mdx');const {reader:r}=await mdx.open({...src,main:retry.file},cache,()=>{});retry.fail();
 const failed=await Promise.allSettled([r.read(0),r.read(1)]);assert.ok(failed.every(x=>x.status==='rejected'));assert.equal(retry.reads(),1);
 assert.equal(await r.read(1),'body 1');assert.equal(retry.reads(),2,'failed in-flight entry is retryable');
 console.log('MDX/MDD performance: ordered mixed key blocks, concurrent record/resource reads, warm cache, and retry after failed block OK');
}finally{await rm(tmp,{recursive:true,force:true});}
