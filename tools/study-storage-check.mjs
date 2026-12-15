import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const b=await rolldown({input:'fixture',plugins:[{
 name:'fixture',resolveId(id){if(id==='fixture')return '\0fixture'},
 load(id){if(id==='\0fixture')return ['study','flashcards','study-storage'].map(n=>"export * from './src/core/"+n+".ts'").join(';')},
}]});
const {output}=await b.generate({format:'esm'});await b.close();
const m=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
class Store extends Map{
 getItem(k){return this.get(k)??null;}
 places=Infinity;
 setItem(k,v){if(--this.places===0)throw Error('quota');this.set(k,v);}
 removeItem(k){this.delete(k);}
}
const old=new Store(),now=Date.now();
const card=m.lessonCards(m.lessons[0],now)[0],normal=m.reviewCard(card,'good',now);
const reverse=m.reviewCard(normal,'again',now+500,'reverse');
m.updateStudy(old,card.id,normal,null);
assert.deepEqual(m.readStudy(old),[normal]);
assert.equal(m.decodeCards(old.get(m.CARD_KEY))[0].memory,undefined);
m.updateStudy(old,card.id,reverse,normal);
assert.throws(()=>m.updateStudy(old,card.id,null,normal),m.StudyConflict);
assert.throws(()=>m.updateStudy(old,card.id,normal,null),m.StudyConflict);
assert.deepEqual(m.readStudy(old),[reverse]);
m.updateStudy(old,card.id,normal,reverse);
assert.deepEqual(m.readStudy(old),[normal]);
const frozen=new Map(old);
old.places=2;
assert.throws(()=>m.updateStudy(old,card.id,reverse,normal),/quota/);
assert.deepEqual(new Map(old),frozen,'partial save rolled back');
const changed=m.legacyCard(reverse);
old.set(m.CARD_KEY,JSON.stringify([changed]));
assert.deepEqual(m.readStudy(old),[changed],'a legacy edit invalidates stale FSRS memory');
old.set(m.CARD_KEY,'{');
assert.throws(()=>m.updateStudy(old,card.id,null));
assert.equal(old.get(m.CARD_KEY),'{');
// All 3,050 starter IDs, both directions, mixed storage, full round trip.
const cards=m.lessons.flatMap(l=>m.lessonCards(l,now)).map(c=>m.reviewCard(m.reviewCard(c,'hard',now),'easy',now,'reverse'));
const raw=JSON.stringify({format:'platinum-study',version:1,cards});
const dest=new Store();
const sorted=rows=>rows.toSorted((a,b)=>a.id.localeCompare(b.id));
const plan=m.planStudyImport(dest,raw);
assert.equal(plan.added,3050);assert.equal(dest.size,0);
dest.places=5;assert.throws(plan.apply,/quota/);assert.equal(dest.size,0);
plan.apply();
assert.deepEqual(sorted(m.readStudy(dest)),sorted(cards));
const copy=new Store();
const archive=m.exportStudy(dest);
m.planStudyImport(copy,archive).apply();
assert.deepEqual(m.readStudy(copy),m.readStudy(dest));
assert.equal(m.planStudyImport(copy,archive).skipped,cards.length);
m.updateStudy(copy,card.id,null,cards[0]);
const stale=m.planStudyImport(copy,archive);
m.updateStudy(copy,card.id,normal,null);
assert.throws(stale.apply,m.StudyConflict);
assert.deepEqual(m.readStudy(copy).find(c=>c.id===card.id),normal);
for(const invalid of ['null','{',JSON.stringify({format:'platinum-study',version:2,cards:[]}),
 JSON.stringify({format:'platinum-study',version:1,cards:[normal,normal]}),
 JSON.stringify({format:'platinum-study',version:1,cards:[{...normal,memory:[null,null]}]}),
 JSON.stringify({format:'platinum-study',version:1,cards:[{...cards.at(-1),back:'modified'}]})]){
 assert.throws(()=>m.planStudyImport(copy,invalid));
}
console.log('PASS 3050 cards · 6100 directions · merge conflicts, quota rollback, undo, old client and corrupt archives');
