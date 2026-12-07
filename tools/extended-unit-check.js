import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {rolldown} from 'rolldown';
import {mdxFixture} from './mdx-fixture.js';
const tmp=await mkdtemp(path.join(tmpdir(),'slovar-extended-unit-'));
try{
 const bundle=await rolldown({input:{mdx:'src/readers/mdx.ts',order:'src/worker/article-order.ts'}});
 await bundle.write({dir:tmp,format:'esm',entryFileNames:'[name].mjs',chunkFileNames:'[name]-[hash].mjs'});await bundle.close();
 const {mdx}=await import(pathToFileURL(path.join(tmp,'mdx.mjs')));
 const {orderedArticles}=await import(pathToFileURL(path.join(tmp,'order.mjs')));
 const reference=offsets=>{const m=new Map();offsets.forEach((v,i)=>{if(!m.has(v))m.set(v,i);});return [...m].sort((a,b)=>a[0]-b[0]).map(x=>x[1]);};
 let seed=123456;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
 for(const a of [[],[0],[0,0,1,1,8],[9,9,2,7,2,0],[1e12,0,1e12],Array.from({length:50000},()=>random()%23000),Array.from({length:50000},(_,i)=>i>>2)]){
  assert.deepEqual([...orderedArticles(a.length,i=>a[i])],reference(a));}
 assert.deepEqual([...orderedArticles(5)],[0,1,2,3,4]);
 const huge=Array.from({length:2810126},(_,i)=>i>>1);
 const t=performance.now();const fast=orderedArticles(huge.length,i=>huge[i]);const fastMs=performance.now()-t;
 const t2=performance.now();const slow=reference(huge);const referenceMs=performance.now()-t2;
 assert.equal(fast.length,slow.length);for(let i=0;i<fast.length;i++)assert.equal(fast[i],slow[i]);
 console.log('ARTICLE ORDER',JSON.stringify({entries:huge.length,unique:fast.length,fastMs,referenceMs}));
 function volume(entries,name){
  const fixture=mdxFixture(entries,{mdd:true});let opens=0,fail=false;
  class Counted extends File{slice(start,end,type){if(start===0&&end===4){opens++;if(fail){fail=false;throw Error('fixture transient');}}return super.slice(start,end,type);}}
  return {file:new Counted([fixture.bytes],name),opens:()=>opens,fail:()=>{fail=true;}};
 }
 const first=volume([['/a.png',[1]],['/dir/shared.png',[2]],['/first/only.png',[3]],['/dup.png',[4]]],'fixture.mdd');
 const second=volume([['/shared.png',[5]],['/dup.png',[6]],['/second/only.png',[7]]],'fixture.1.mdd');
 const third=volume([['/last.png',[8]]],'fixture.2.mdd');
 const src={id:'fixture',format:'mdx',folder:'',main:new File([mdxFixture([['word','body']]).bytes],'fixture.mdx'),mdd:[first.file,second.file,third.file],aux:{},res:{}};
 const {reader}=await mdx.open(src,undefined,()=>{});
 const read=async n=>[...(await reader.resource(n)).data];
 assert.deepEqual(await Promise.all([read('a.png'),read('dup.png')]),[[1],[4]]);
 assert.equal(first.opens(),1);assert.equal(second.opens(),0);assert.equal(third.opens(),0);
 assert.deepEqual(await read('shared.png'),[5]);assert.equal(second.opens(),1);assert.equal(third.opens(),0);
 assert.deepEqual(await read('only.png'),[3]);assert.equal(third.opens(),1);
 assert.deepEqual(await read('last.png'),[8]);assert.equal(await reader.resource('missing.png'),null);
 const retry=volume([['/retry.png',[9]]],'retry.mdd');retry.fail();
 const {reader:r}=await mdx.open({...src,mdd:[retry.file]},undefined,()=>{});
 await assert.rejects(()=>r.resource('retry.png'),/transient/);
 assert.deepEqual([...(await r.resource('retry.png')).data],[9]);assert.equal(retry.opens(),2);
 console.log('MDD multi-volume: exact priority, basename fallback, duplicate precedence, concurrent lazy reads, retry OK');
}finally{await rm(tmp,{recursive:true,force:true});}
