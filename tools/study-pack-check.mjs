import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const b=await rolldown({input:'fixture',plugins:[{
 name:'fixture',resolveId(id){if(id==='fixture')return '\0fixture'},
 load(id){if(id==='\0fixture')return ['study-pack','flashcards','study-storage','reading-patterns'].map(n=>"export * from './src/core/"+n+".ts'").join(';')},
}]});
const {output}=await b.generate({format:'esm'});await b.close();
const m=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
class Store extends Map{
 getItem(k){return this.get(k)??null;}
 setItem(k,v){if(this.full)throw Error('quota');this.set(k,v);}
 removeItem(k){this.delete(k);}
}
const store=new Store(),now=Date.now()-1_000,title='Leçon · Чтение';
const original={
 id:crypto.randomUUID(),sourceId:'private/file.dsl',sourceName:'My private dictionary',entryId:710,
 heading:'private heading',front:'été',back:'лето',deck:title,createdAt:now,due:now,interval:0,reviews:0,
};
const learned=m.reviewCard(m.reviewCard(original,'good',now),'hard',now+1,'reverse');
const personal={...original,id:crypto.randomUUID(),...m.manualSource('grc','personal','hidden'),front:'λόγος',back:'слово\nречь'};
const other={...original,id:crypto.randomUUID(),deck:'Other',front:'private word'};
const resolve=id=>id===original.sourceId?'fr':'other';
const raw=m.exportLesson([learned,personal,other],title,resolve);
const a={language:'fr',front:'été',back:'лето'},bilingual={language:'grc',front:'λόγος',back:'слово\nречь'};
const pack={title,cards:[a,bilingual]};
assert.deepEqual(JSON.parse(raw),{format:'platinum-lesson',version:1,...pack});
assert.deepEqual(m.parseLesson(raw),pack);
assert.throws(()=>m.exportLesson([learned],''));
assert.equal(m.parseLesson(m.exportLesson([learned],title,()=>original.sourceId)).cards[0].language,'other');
assert.throws(()=>m.planStudyImport(store,raw));
assert.throws(()=>m.parseLesson(m.exportStudy(store)));
const examples=new Store();
for(const sample of m.readingPatterns){
 const preview=m.planLesson(examples,sample);
 assert.equal(preview.added,sample.cards.length);
 preview.apply();
 assert.deepEqual(m.parseLesson(m.exportLesson(m.readStudy(examples),sample.title)),sample);
}

// Preview alone writes nothing. Existing reviews, including reverse memory, are kept.
m.updateStudy(store,learned.id,learned,null);
const before=new Map(store);
const repeated={...a,front:a.front.normalize('NFD')};
const rows={title,cards:[a,repeated,bilingual,bilingual,{...a,language:'la'},{...a,back:'был'}]};
const plan=m.planLesson(store,rows,resolve);
assert.equal(plan.added,3);assert.equal(plan.skipped,3);
assert.deepEqual(new Map(store),before);
store.full=true;assert.throws(plan.apply,/quota/);assert.deepEqual(new Map(store),before);
store.full=false;plan.apply();
const [kept,...fresh]=m.readStudy(store);
assert.deepEqual(kept,learned);assert.equal(fresh.length,3);
for(const c of fresh){
 assert(m.validCard(c)&&m.isNew(c)&&m.isNew(c,'reverse')&&m.manualLanguage(c.sourceId));
 assert(![original.id,personal.id].includes(c.id));
 assert.equal(c.due,c.createdAt);assert.equal(c.reviews,0);assert.equal(c.interval,0);
 assert.equal(c.entryId,undefined);assert.equal(c.memory,undefined);assert.equal(c.stats,undefined);
}
assert.equal(m.planLesson(store,rows,resolve).added,0);
const renamed=m.planLesson(store,{...pack,title:'  Урок 2 '},resolve);
assert.equal(renamed.deck,'Урок 2');assert.equal(renamed.added,2);
m.updateStudy(store,other.id,other,null);
assert.throws(renamed.apply,m.StudyConflict);
assert.equal(m.readStudy(store).length,5);
const oversized={title,cards:Array.from({length:300},(_,i)=>({...a,front:String(i),back:'я'.repeat(1200)}))};
const snapshot=new Map(store);
assert.throws(()=>m.planLesson(store,oversized),/storage limit/);
assert.deepEqual(new Map(store),snapshot);

assert.deepEqual(m.pasteLesson(' été\tлето \r\n\r\nchat\tкот\n','fr',title),{title,cards:[a,{language:'fr',front:'chat',back:'кот'}]});
for(const line of ['','  ','chat кот','chat\t','\tкот','chat\tкот\tcat','chat\t\0']){
 assert.throws(()=>m.pasteLesson(line,'fr',title),m.LessonError);
}
assert.throws(()=>m.pasteLesson('chat\tкот\n\nmalformed','fr',title),{reason:'columns',row:3});
assert.throws(()=>m.parseLesson('я'.repeat(m.lessonBytes/2+1)),{reason:'size'});
for(const variant of [
 {title:''},{title:'x'.repeat(81)},{title:'a\nb'},{cards:[]},{version:2},{createdAt:now},
 {cards:Array(m.CARD_LIMIT+1).fill(a)},
 ...[null,{},[],{...a,front:' '},{...a,front:'x'.repeat(257)},{...a,back:'x'.repeat(1201)},
  {...a,language:'constructor'},{...a,language:[]},{...a,back:4},{...a,sourceId:'stowaway'}].map(c=>({cards:[a,c]})),
]){
 assert.throws(()=>m.parseLesson(JSON.stringify({...JSON.parse(raw),...variant})),m.LessonError);
}
console.log('PASS lesson packs · field allowlist, UTF-8, TSV, validation, duplicate handling, fresh schedules, quotas, conflicts');
