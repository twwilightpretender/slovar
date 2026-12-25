'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {registerHooks}=require('node:module');
const room=import('../../src/core/room-record.ts');
const backup=import('../../src/core/profile-copy.ts');

test('volumes unlock exactly at word thresholds and fill successive shelves in order',async()=>{
 const {milestones,libraryProgress}=await room;
 const {maxBooks}=await import('../../src/ui/word-shelf.ts');
 assert.equal(milestones.length,maxBooks);
 assert.equal(milestones[0],1);
 assert.equal(milestones.at(-1),1000);
 const goals=[...milestones,...Array.from({length:maxBooks+1},(_,i)=>1050+i*50)];
 for(const [i,target] of goals.entries()){
  const before=libraryProgress(target-1,0),now=libraryProgress(target,0);
  assert.deepEqual([before.books,before.next,before.remaining],[i,target,1]);
  assert.equal(now.books,i+1);
  assert.equal(now.next,goals[i+1]??target+50);
  assert.equal(now.shelves,Math.floor(i/maxBooks)+1);
  for(let page=1;page<now.shelves;page++)assert.equal(now.onShelf(page),maxBooks);
  assert.equal(now.onShelf(now.shelves),1+i%maxBooks);
  assert.equal(now.onShelf(now.shelves+1),0);
 }
 const blank=libraryProgress(0,0);
 assert.deepEqual([blank.books,blank.shelves,blank.onShelf(1),blank.remaining],[0,1,0,1]);
});

test('the vocabulary counter combines reader marks with repeated recall, while a later lapse keeps the earned volume',async()=>{
 const {vocabularyCount}=await import('../../src/ui/platinum-progress-model.ts');
 const {libraryProgress}=await room;
 const marks=[['en',['the cat','Cat','gift']],['de',['das Gift']],['fr',['e\u0301te\u0301','été']]];
 const card=(front,remembered=2,last='good')=>({front,stats:{remembered,last}});
 const cards=[card('a cat'),card('a long phrase'),card('window',1),card('tree',4,'again'),card('the book')];
 const count=()=>vocabularyCount(cards,marks,()=> 'en');
 assert.equal(count(),5);
 const earned=libraryProgress(count(),0);
 cards.at(-1).stats.last='again';
 const after=libraryProgress(count(),earned.peak);
 assert.deepEqual([after.current,after.peak,after.books,after.next,after.remaining],[4,5,2,10,6]);
 assert.equal(libraryProgress(10,after.peak).books,3);
});

test('the peak is a bounded decimal and both language counters handle plural forms',async()=>{
 const {readRecord,libraryProgress,wordCount}=await room;
 for(const raw of [null,'',' 2','2\n','-1','1.5','001','1e3','100000000','NaN','[99]'])assert.equal(readRecord(raw),0);
 assert.equal(readRecord('99999999'),99999999);
 for(const n of [-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
  const p=libraryProgress(n,n);
  assert.deepEqual([p.current,p.peak,p.books,p.remaining],[0,0,0,1]);
 }
 for(const [n,unit] of [[0,'слов'],[1,'слово'],[2,'слова'],[5,'слов'],[11,'слов'],[14,'слов'],[21,'слово'],[22,'слова'],[111,'слов'],[114,'слов'],[124,'слова']]){
  assert.equal(wordCount(n,false),n+' '+unit);
  assert.equal(wordCount(n,true),n+(n===1?' word':' words'));
 }
});

test('all displayed coats, decorations and reward sprites survive design validation',async()=>{
 const {readDesign,fabrics,interiors,finishes,availableFinish}=await room;
 // Vite normally supplies this raw string. Import the real catalogue in Node
 // without loading a browser, duplicating coat IDs or parsing TypeScript.
 const raw=registerHooks({load(url,ctx,next){
  if(url.endsWith('/platinum-desk.svg?raw'))return {format:'module',source:'export default ""',shortCircuit:true};
  return next(url,ctx);
 }});
 const {coats}=await import('../../src/ui/cat-coat.ts').finally(()=>raw.deregister());
 const ids=['platinum-desk','room-prizes','cat-life'].flatMap(file=>{
  const svg=readFileSync(join(__dirname,'../../src/ui',file+'.svg'),'utf8');
  return Array.from(svg.matchAll(/data-(?:piece|prize|gift)="([^"]+)"/g),m=>m[1]);
 });
 assert.equal(ids.length,18);
 assert.equal(new Set(ids).size,18);
 assert.equal(new Set(coats.map(([id])=>id)).size,6);
 const hidden=[...ids,'constructor','not-an-item',...ids];
 for(const [coat] of coats)for(const [fabric] of fabrics)for(const [interior] of interiors){
  const design=readDesign(JSON.stringify({coat,fabric,interior,hidden,shelf:false}));
  assert.deepEqual([design.coat,design.fabric,design.interior,design.shelf],[coat,fabric,interior,false]);
  assert.deepEqual([...design.hidden].sort(),[...ids].sort());
 }
 for(const [index,[threshold]] of finishes.entries()){
  assert.equal(availableFinish(index,threshold-1),0);
  assert.equal(availableFinish(index,threshold),index);
 }
 for(const index of [NaN,-1,0.5,finishes.length])assert.equal(availableFinish(index,12),0);
});

test('bad design fields default independently and cannot inject extra keys',async()=>{
 const {readDesign}=await room;
 const defaults={coat:'ginger',fabric:'auto',interior:'auto',hidden:[],shelf:true};
 for(const value of [null,'{','[]','"coat"','{"coat":"silver"}'+' '.repeat(2048)])
   assert.deepEqual(readDesign(value),defaults);
 const damaged={coat:'constructor',fabric:{},interior:'winter',shelf:'false',hidden:['moon',null,'moon','bad'],extra:1};
 assert.deepEqual(readDesign(JSON.stringify(damaged)),{...defaults,interior:'winter',hidden:['moon']});
});

test('profile copies preserve the design and peak, skip unrelated data and undo both changes on a failed activation',async()=>{
 const {designKey,recordKey,woodKey,readDesign}=await room;
 const {profileSettings,packProfile,unpackProfile,commitProfile}=await backup;
 const design={coat:'siamese',fabric:'berry',interior:'winter',hidden:['globe','moon'],shelf:false};
 const original=new Map([[designKey,JSON.stringify(design)],[recordKey,'1050'],[woodKey,'3'],['reader-known-v1:en','["private"]']]);
 const prefs=profileSettings({getItem:key=>original.get(key)??null});
 const file=packProfile(prefs,'{}',new Blob(['SLVRAR01',new Uint8Array(4)]));
 const {settings}=await unpackProfile(file);
 assert.deepEqual(new Map(settings),new Map([[designKey,JSON.stringify(design)],[recordKey,'1050'],[woodKey,'3']]));
 const target=new Map([[recordKey,'5'],[designKey,'{}']]),prior=new Map(target);
 const storage={getItem:k=>target.get(k)??null,setItem:(k,v)=>target.set(k,v),removeItem:k=>target.delete(k)};
 const apply=activate=>commitProfile(storage,()=>false,new Map(),settings,activate);
 assert.throws(()=>apply(()=>{throw Error('interrupted');}),/interrupted/);
 assert.deepEqual(target,prior);
 apply(()=>{});
 assert.deepEqual(readDesign(target.get(designKey)),design);
 assert.equal(target.get(recordKey),'1050');
 assert.equal(target.get(woodKey),'3');
 const reset=profileSettings({getItem:k=>k===designKey?'{"coat":"unknown"}':k===recordKey?'1e5':null});
 assert.deepEqual(new Map(reset),new Map([[designKey,JSON.stringify(readDesign(null))],[recordKey,'0']]));
});

test('record retries a quota failure, avoids duplicate writes and respects a replacement profile',async()=>{
 const {trackLibrary,recordKey}=await room;
 let stored=null,blocked=true,writes=0;
 const read=trackLibrary({
  getItem(key){assert.equal(key,recordKey);return stored;},
  setItem(key,value){assert.equal(key,recordKey);writes++;if(blocked)throw Error('quota');stored=value;}
 });
 assert.equal(read(1050).books,25);
 assert.equal(stored,null);
 blocked=false;
 assert.equal(read(1).books,25);
 assert.equal(stored,'1050');
 assert.equal(read(1050).books,25);
 assert.equal(writes,2);
 stored='5';
 assert.equal(read(0).books,2);
 stored=null;
 assert.equal(read(0).books,0);
 assert.equal(writes,2);
});

test('studio save rolls back both a new and an existing design if its wood finish cannot be written',async()=>{
 const {designKey,woodKey,saveDesign,readDesign}=await room;
 for(const initial of [[],[[designKey,'{"coat":"ginger"}'],[woodKey,'0']]]){
  const values=new Map(initial);
  const store={getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k),
   setItem(k,v){if(k===woodKey)throw Error('quota');values.set(k,v);}};
  assert.throws(()=>saveDesign(store,readDesign('{"coat":"calico"}'),1),/quota/);
  assert.deepEqual([...values],initial);
 }
});

// Compile the real Vite guards and reader storage with independent profile
// lifetimes, sharing the same browser origin. No server or UI is required.
async function roomClient(mode,flag){
 const {rolldown}=await import('rolldown');
 const bundle=await rolldown({cwd:join(__dirname,'../..'),input:'test-room',
  transform:{define:{'import.meta.env':JSON.stringify({MODE:mode,VITE_PLATINUM_ROOM:flag})}},
  plugins:[{
   name:'room-profile',
   resolveId(id){
    if(id==='test-room'||id==='../private/profile-storage')return '\0'+id;
   },
   load(id){
    if(id==='\0test-room')return [
     "export * from './src/ui/room-mode.ts'","export * from './src/ui/reader-storage.ts'",
     "export * from '../private/profile-storage'"
    ].join(';');
    if(id==='\0../private/profile-storage')return `
     let name='',cards=false;
     export function signIn(id,allowed){name=id;cards=allowed;}
     export function authenticatedProfileIdentity(){return name;}
     export function flashcardsAvailable(){return cards;}
    `;
   }
  }]});
 try{
  const {output}=await bundle.generate({format:'esm'});
  return await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64')+'#'+crypto.randomUUID());
 }finally{await bundle.close();}
}

test('studio is opt-out on public Platinum and desktop, but requires a signed-in study profile on the unified site',async()=>{
 for(const mode of ['production','development','desktop']){
  assert.equal((await roomClient(mode)).studioEnabled(),true);
  assert.equal((await roomClient(mode,'0')).studioEnabled(),false);
 }
 for(const mode of ['private','test']){
  const client=await roomClient(mode,'1');
  client.signIn('person',true);
  assert.equal(client.studioEnabled(),false);
 }
 const privateClient=await roomClient('private-unified');
 assert.equal(privateClient.studioEnabled(),false);
 privateClient.signIn('',true);
 assert.equal(privateClient.studioEnabled(),false);
 privateClient.signIn('person',false);
 assert.equal(privateClient.studioEnabled(),false);
 privateClient.signIn('person',true);
 assert.equal(privateClient.studioEnabled(),true);
 const disabled=await roomClient('private-unified','0');
 disabled.signIn('person',true);
 assert.equal(disabled.studioEnabled(),false);
});

test('studio appearance and high score stay with their account and preserve public keys',async t=>{
 const {readDesign,saveDesign,trackLibrary,designKey,recordKey,woodKey}=await room;
 const data=new Map(),original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)
 }});
 t.after(()=>{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage;});
 const pub=await roomClient('production'),a=await roomClient('private-unified'),b=await roomClient('private-unified');
 saveDesign(pub.readerStorage,readDesign('{"coat":"calico"}'),2);
 trackLibrary(pub.readerStorage)(5);
 assert.equal(data.get(woodKey),'2');
 assert.equal(data.get(recordKey),'5');
 assert.throws(()=>a.readerStorage.getItem(designKey),/profile unavailable/);
 a.configureReaderStorage('a:b');b.configureReaderStorage('a');
 assert.equal(a.readerStorage.getItem(designKey),null);
 saveDesign(a.readerStorage,readDesign('{"coat":"silver"}'),3);
 trackLibrary(a.readerStorage)(1050);
 for(const key of [designKey,woodKey,recordKey]){
  assert.equal(b.readerStorage.getItem(key),null);
  const name='reader-private-v1:a%3Ab:'+key;
  assert.equal(a.isProfileStorageEvent(name,key),true);
  assert.equal(b.isProfileStorageEvent(name,key),false);
  assert.equal(pub.isProfileStorageEvent(name,key),false);
 }
 assert.equal(trackLibrary(b.readerStorage)(0).books,0);
 assert.equal(trackLibrary(a.readerStorage)(0).books,25);
 assert.equal(trackLibrary(pub.readerStorage)(0).books,2);
 assert.equal(readDesign(pub.readerStorage.getItem(designKey)).coat,'calico');
 assert.equal(readDesign(a.readerStorage.getItem(designKey)).coat,'silver');
 assert.throws(()=>a.configureReaderStorage('a'),/Reload/);
});
