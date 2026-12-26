'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
async function study(mode){
 const {rolldown}=await import('rolldown');
 const bundle=await rolldown({cwd:path.resolve(__dirname,'../..'),input:'personal-cards',
  transform:{define:{'import.meta.env':JSON.stringify({MODE:mode})}},
  plugins:[{
   name:'personal-cards',resolveId(id){if(id==='personal-cards')return '\0personal-cards';},
   load(id){if(id==='\0personal-cards')return ['flashcards','study-storage','study-pack','study']
    .map(name=>"export * from './src/core/"+name+".ts'").join(';');},
  }]});
 const {output}=await bundle.generate({format:'esm'});await bundle.close();
 return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
}
class Store extends Map{
 getItem(key){return this.get(key)??null;}
 failKey='';
 setItem(key,value){
  if(this.failKey===key)throw new DOMException('quota','QuotaExceededError');
  this.set(key,value);
 }
 removeItem(key){this.delete(key);}
}
const card=(i,answer='ответ '.repeat(39))=>({
 id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),
 sourceId:'slovar:manual:en',sourceName:'Book',deck:'Words',heading:'word '+i,
 front:'word '+i,back:answer,createdAt:1,interval:0,reviews:0,due:1,
});
const archive=cards=>JSON.stringify({format:'platinum-study',version:1,cards});
const desktop=study('desktop');

test('desktop · v1 profile over 4,000 cards and 2 MiB, new reviews, lesson packs and backup round trips',async()=>{
 const m=await desktop,store=new Store(),now=Date.now();
 const cards=Array.from({length:4200},(_,i)=>card(i));
 const old=cards.slice(0,4000).map(c=>({...c,back:'answer'}));
 store.set(m.CARD_KEY,JSON.stringify(old));
 const first=m.reviewCard(old[0],'easy',now);
 m.updateStudy(store,first.id,first,old[0]);
 m.updateStudy(store,cards[4000].id,cards[4000],null);
 assert.equal(m.readStudy(store).length,4001);
 const collection=new Store();
 const imported=m.planStudyImport(collection,archive(cards));
 assert.equal(imported.added,cards.length);
 imported.apply();
 assert.ok(Buffer.byteLength(collection.get(m.CARD_KEY))>2*1024*1024);
 const last=cards.at(-1),review=m.reviewCard(m.reviewCard(last,'good',now),'hard',now,'reverse');
 m.updateStudy(collection,last.id,review,last);
 cards[cards.length-1]=review;
 assert.deepEqual(m.readStudy(collection),cards);
 const saved=m.exportStudy(collection);
 const restored=new Store();
 m.planStudyImport(restored,saved).apply();
 assert.deepEqual(m.readStudy(restored),cards);
 assert.equal(m.planStudyImport(restored,saved).skipped,cards.length);
 const lesson=m.exportLesson(cards,'Words');
 assert.ok(Buffer.byteLength(lesson)>1024*1024);
 assert.equal(m.planLesson(new Store(),m.parseLesson(lesson)).added,cards.length);
 const pack=m.pasteLesson(cards.map(c=>c.front+'\t'+c.back).join('\n'),'en','Words');
 assert.equal(pack.cards.length,cards.length);
 assert.equal(m.planLesson(restored,pack).skipped,cards.length);
});
test('desktop · quota rollback preserves both FSRS directions, including after a failed merge',async()=>{
 const m=await desktop,store=new Store(),now=Date.now();
 const cards=Array.from({length:4010},(_,i)=>card(i,'ok'));
 cards[0]=m.reviewCard(cards[0],'hard',now);
 m.planStudyImport(store,archive(cards)).apply();
 const before=new Map(store);
 store.failKey=m.CARD_KEY;
 const next=m.reviewCard(cards[0],'again',now,'reverse');
 assert.throws(()=>m.updateStudy(store,next.id,next,cards[0]),{name:'QuotaExceededError'});
 assert.deepEqual(new Map(store),before);
 const incoming=m.reviewCard(card(5000),'good',now);
 const plan=m.planStudyImport(store,archive([incoming]));
 assert.throws(plan.apply,{name:'QuotaExceededError'});
 assert.deepEqual(new Map(store),before);
 store.failKey='';
 plan.apply();
 assert.deepEqual(m.readStudy(store),[...cards,incoming]);
});
test('desktop · individually valid imports cannot merge into a collection too big to restore',async()=>{
 const m=await desktop,store=new Store();
 const first=Array.from({length:3200},(_,i)=>card(i,'я'.repeat(1200)));
 m.planStudyImport(store,archive(first)).apply();
 const before=new Map(store);
 // Each half fits. The primary rows alone fit together, but adding FSRS
 // directions crosses the backup boundary.
 const more=Array.from({length:3080},(_,i)=>m.reviewCard(card(i+3200,'я'.repeat(1200)),'good',Date.now()));
 const combined=[...first,...more];
 assert.ok(Buffer.byteLength(archive(combined))>m.archiveLimit);
 assert.ok(Buffer.byteLength(m.encodeCards(combined.map(m.legacyCard)))<m.archiveLimit);
 assert.throws(()=>m.planStudyImport(store,archive(more)),/Archive too large/);
 assert.deepEqual(new Map(store),before);
});
test('desktop · merge rechecks skipped lessons and unmodified FSRS data before writing',async()=>{
 const m=await desktop,store=new Store(),now=Date.now();
 const initial=m.reviewCard(card(1),'good',now);
 const lesson=m.reviewCard(m.lessonCards(m.lessons[0],now)[0],'good',now);
 m.planStudyImport(store,archive([initial,lesson])).apply();
 const incoming=archive([card(1,'old answer'),lesson,card(2)]);
 const plan=m.planStudyImport(store,incoming);
 assert.equal(plan.added,1);
 assert.equal(plan.skipped,2);
 m.updateStudy(store,lesson.id,null,lesson);
 const afterDelete=new Map(store);
 assert.throws(plan.apply,m.StudyConflict);
 assert.deepEqual(new Map(store),afterDelete);
 m.updateStudy(store,lesson.id,lesson,null);
 const memoryOnly=m.planStudyImport(store,incoming);
 const extra='study-memory-v1:'+m.CARD_KEY;
 const trace=store.getItem(extra);
 assert.ok(trace);
 store.removeItem(extra);
 const changed=new Map(store);
 assert.throws(memoryOnly.apply,m.StudyConflict);
 assert.deepEqual(new Map(store),changed);
 store.setItem(extra,trace);
 m.planStudyImport(store,incoming).apply();
 assert.deepEqual(m.readStudy(store).find(c=>c.id===initial.id),initial);
 assert.equal(store.getItem(extra),trace);
 assert.equal(m.planStudyImport(store,incoming).added,0);
});
test('web · preserves hosted v1 size and count limits',async()=>{
 const m=await study('production'),store=new Store();
 assert.equal(m.CARD_LIMIT,1000);
 assert.equal(m.CARD_BYTES,512*1024);
 assert.equal(m.lessonBytes,1024*1024);
 assert.throws(()=>m.planStudyImport(store,archive(Array.from({length:1001},(_,i)=>card(i,'ok')))));
 assert.equal(store.size,0);
});
