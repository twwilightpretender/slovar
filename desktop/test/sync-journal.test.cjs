const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=import('../../src/core/sync-journal.ts');
const key='platinum-sync-undo-v1';
const study=k=>k==='cards'||k==='fsrs';
function storage(){
 const data=new Map();
 return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
async function mixed(){
 const {stageSync}=await api;
 const store=storage(),reader=storage();
 const rows=[[store,'cards','old','new'],[store,'fsrs',null,'trace'],[reader,'pd-cat-name','Old','New']];
 for(const [s,k,v] of rows)if(v!==null)s.setItem(k,v);
 const {batch,rollback}=stageSync(store,reader,study,rows,true);
 assert.ok(batch);
 for(const [s,k,,v] of rows)s.setItem(k,v);
 function check(committed){
  assert.equal(store.getItem(key),null);
  for(const [s,k,old,next] of rows)assert.equal(s.getItem(k),committed?next:old);
 }
 return {store,reader,batch,check,rollback};
}
test('mixed sync · a committed note batch keeps both changes and a stale receipt restores both old values',async()=>{
 const {recoverSync}=await api;
 for(const done of [false,true]){
  const {store,reader,batch,check}=await mixed();
  const receipt=done?batch:crypto.randomUUID();
  await recoverSync(store,reader,study,async id=>id===receipt);
  check(done);
  await recoverSync(store,reader,study,async()=>assert.fail());
  check(done);
 }
});
test('mixed sync · database errors keep the journal for a retry, an aborted transaction rolls back immediately',async()=>{
 const {recoverSync}=await api;
 const {store,reader,check,rollback}=await mixed();
 const journal=store.getItem(key);
 await assert.rejects(recoverSync(store,reader,study,async()=>{throw Error('offline');}),/offline/);
 assert.equal(store.getItem(key),journal);
 assert.equal(store.getItem('cards'),'new');
 rollback();
 check(false);
});
test('mixed sync · a notes-only exchange does not create an undo journal or require a receipt',async()=>{
 const {stageSync}=await api;
 const store=storage(),reader=storage();
 assert.equal(stageSync(store,reader,study,[],true).batch,undefined);
 assert.equal(store.getItem(key),null);
});
