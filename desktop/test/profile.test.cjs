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
test('the profile carries tutor progress without any extra properties or book text',async()=>{
 const {packProfile,unpackProfile,profileSettings}=await api;
 const {store}=memory();
 const state={minutes:30,sessions:4,misses:[['fr:parler',2]],courses:[
  {book:'sample',language:'fr',last:'c1',read:['c1'],passed:['c1','c2'],text:'private chapter text'}]};
 store.setItem('pd-tutor-v1',JSON.stringify(state));
 const copy=await unpackProfile(packProfile(profileSettings(store),'{}',new Blob(['SLVRAR01',Buffer.from([1,0,254,255])])));
 const tutor=JSON.parse(new Map(copy.settings).get('pd-tutor-v1'));
 assert.equal(tutor.minutes,30);
 assert.equal(tutor.sessions,4);
 assert.deepEqual(tutor.misses,state.misses);
 assert.deepEqual(tutor.courses[0].passed,['c1']);
 assert.equal(tutor.courses[0].text,undefined);
});
test('full restore protects tutor sessions even without cards and rechecks after preview',async()=>{
 const {commitProfile,tutorConflict,profileSettings}=await api;
 const {store,state}=memory(),key='pd-tutor-v1';
 const source=memory().store;
 source.setItem(key,JSON.stringify({sessions:5}));
 const settings=profileSettings(source);
 store.setItem(key,JSON.stringify({minutes:30}));
 assert.equal(tutorConflict(store,settings),false);
 for(const raw of ['{','[1]',...[{sessions:1},{exams:2},{perfect:3},{misses:[['fr:venir',2]]},
  {courses:[{book:':sample',language:'de',read:['page1']}]}].map(v=>JSON.stringify(v))]){
  store.setItem(key,raw);
  const before=new Map(state);
  assert.equal(tutorConflict(store,settings),true);
  assert.throws(()=>commitProfile(store,k=>k==='cards',new Map([['cards','new']]),settings,()=>assert.fail()),/Occupied tutor/);
  assert.deepEqual(state,before);
 }
 // Older backups that omit the tutor must not prevent a restore.
 const last=store.getItem(key);
 commitProfile(store,()=>false,new Map(),[['pd-new-limit','40']]);
 assert.equal(store.getItem(key),last);
 store.setItem(key,'{');
 assert.throws(()=>profileSettings(store));
 store.setItem(key,JSON.stringify({minutes:15}));
 commitProfile(store,()=>false,new Map(),settings);
 assert.equal(JSON.parse(store.getItem(key)).sessions,5);
 assert.equal(tutorConflict(store,settings),false);
});
test('a permanently unwritable setting is retained during rollback, including a retry',async()=>{
 const {commitProfile,recoverProfile}=await api;
 const {state,store}=memory();
 state.set('cards','[]');
 state.set('pd-cat-name','Марс');
 const prior=new Map(state),isStudy=k=>k==='cards';
 const writes=new Map([['cards','abc']]),settings=[['pd-cat-name','Март'],['pd-new-limit','40']];
 const save=store.setItem;
 store.setItem=(key,value)=>{
  if(key==='pd-new-limit')throw Error('quota');
  save(key,value);
 };
 assert.throws(()=>commitProfile(store,isStudy,writes,settings),/quota/);
 assert.deepEqual(state,prior);
 recoverProfile(store,isStudy,false);
 assert.deepEqual(state,prior);
 store.setItem=save;
 commitProfile(store,isStudy,writes,settings);
 assert.equal(state.get('cards'),'abc');
 assert.equal(state.get('pd-cat-name'),'Март');
});
test('older partial tutor records survive but corrupt progress is never exported as empty',async()=>{
 const {profileSettings,tutorConflict}=await api;
 const {store}=memory(),key='pd-tutor-v1';
 store.setItem(key,JSON.stringify({sessions:3}));
 const settings=profileSettings(store);
 assert.equal(JSON.parse(new Map(settings).get(key)).sessions,3);
 for(const damaged of [{sessions:'3'},{exams:-1},{perfect:null},{misses:[['fr:venir','3']]},
    {courses:[{book:'book',language:'fr',read:'broken'}]},{courses:[{book:'book',language:'?'}]}]){
  store.setItem(key,JSON.stringify(damaged));
  assert.equal(tutorConflict(store,settings),true);
  assert.throws(()=>profileSettings(store),/Invalid tutor/);
 }
});
