const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=import('../../src/core/profile-copy.ts');
function memory(){
 const state=new Map([['pd-new-limit','20'],['gkey','not for export'],['beta-options','private']]);
 return {state,store:{getItem:k=>state.get(k)??null,setItem:(k,v)=>state.set(k,v),removeItem:k=>state.delete(k)}};
}
test('profile envelope preserves binary slices and only imports allowed choices',async()=>{
 const {packProfile,unpackProfile,profileSettings}=await api;
 const {store}=memory();
 const settings=profileSettings(store);
 assert.deepEqual(settings,[['pd-new-limit','20']]);
 const library=new Blob(['SLVRAR01',Buffer.from([1,0,254,255])]);
 const study='{"text":"été — цитата"}';
 const file=packProfile(settings,study,library);
 const copy=await unpackProfile(file);
 assert.deepEqual(copy.settings,settings);
 assert.equal(copy.study,study);
 assert.deepEqual(await copy.library.bytes(),await library.bytes());
 await assert.rejects(unpackProfile(file.slice(0,14)));
 await assert.rejects(unpackProfile(file.slice(0,-1)));
 const changed=await file.bytes();
 new DataView(changed.buffer).setUint32(8,0xffffffff);
 await assert.rejects(unpackProfile(new Blob([changed])));
 for(const pref of [['pd-new-limit','-1'],['gkey','key'],['beta-options','yes'],['__proto__','z']])
   assert.throws(()=>packProfile([pref],study,library));
 assert.throws(()=>packProfile([...settings,...settings],study,library));
});
test('recovery after interruption on both sides of profile activation',async()=>{
 const {recoverProfile,commitProfile}=await api;
 const isStudy=k=>k==='cards'||k==='progress';
 for(const active of [false,true]){
  const {state,store}=memory(),prior=new Map(state);
  let interrupted;
  commitProfile(store,isStudy,new Map([['cards','c'],['progress','p']]),[['pd-new-limit','40']],()=>{
   interrupted=new Map(state);
  });
  const saved=new Map(state);
  state.clear();
  for(const [k,v] of interrupted)state.set(k,v);
  recoverProfile(store,isStudy,active);
  recoverProfile(store,isStudy,active);
  assert.deepEqual(state,active?saved:prior);
 }
});
test('a failed write restores original choices and never replaces an occupied study slot',async()=>{
 const {commitProfile}=await api;
 const {state,store}=memory(),prior=new Map(state);
 const isStudy=k=>k==='cards';
 const plan=()=>commitProfile(store,isStudy,new Map([['cards','c']]),[['pd-new-limit','40']],()=>assert.fail());
 store.setItem=(k,v)=>{if(v==='40')throw Error('quota');state.set(k,v);};
 assert.throws(plan,/quota/);
 assert.deepEqual(state,prior);
 state.set('cards','existing');
 assert.throws(plan,/Occupied/);
 assert.equal(store.getItem('cards'),'existing');
});
