import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const b=await rolldown({input:'fixture',plugins:[{
 name:'fixture',resolveId(id){if(id==='fixture')return '\0fixture'},
 load(id){if(id==='\0fixture')return ['study','flashcards','study-collection'].map(n=>"export * from './src/core/"+n+".ts'").join(';')},
}]});
const {output}=await b.generate({format:'esm'});await b.close();
const m=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
const now=Date.now(),items=m.lessons.flatMap(l=>m.lessonCards(l,now));
const count=(cards,notes=0)=>m.studyCollection(cards,notes).filter(m.collected).length;
assert.equal(count(items),0);
assert.equal(count([],null),0);
assert.equal(count([],1),1);
const batch=items.slice(0,5).map(c=>m.reviewCard(c,'good',now));
assert.equal(count(batch),2);
const both=batch.map(c=>m.reviewCard(c,'good',now,'reverse'));
assert.equal(count(both),3);
assert.equal(count(both.slice(0,-1)),1,'undo recomputes rewards');
const old=items.slice(0,600).map(c=>m.reviewCard(c,'hard',now));
const later=old.map(c=>m.reviewCard(c,'good',now+86400000));
assert.equal(count(later),count(old)+1);
const scattered=Array.from({length:7},(_,i)=>m.reviewCard(items[i],'good',now+i*14*86400000));
assert.equal(count(scattered),3,'no streak required');
const mine=both.map((c,i)=>({...c,sourceId:'dictionary.gls',id:c.id.replace(/^f1a5/,'02d2'),heading:'word '+i}));
assert.equal(count(mine),5);
assert.equal(count(mine.map(c=>({...c,heading:'same article'}))),4);
assert.ok(m.studyCollection(mine,0,true).every(v=>!v.title.includes('Mirror')));
assert.equal(count([...later,...mine,...scattered],1),12);
console.log('PASS 12 book awards · empty, fresh, reverse, private, return, seven separate days, undo');
