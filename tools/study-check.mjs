import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const bundle=await rolldown({input:'src/core/study.ts'});
const {output}=await bundle.generate({format:'esm'});
await bundle.close();
const {tracks,lessons,lessonCards,sessionFor,advance,dueBatch,milestones,newToday,restoreProgress}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
import {decodeProgress,toProgress,progressKey,CARD_BYTES} from '../src/core/flashcards.ts';
import {validCard,reviewCard,encodeCards,decodeCards,manualLanguage} from '../src/core/flashcards.ts';

const now=Date.now();
const cards=lessons.flatMap(l=>lessonCards(l,now));
assert.equal(cards.length,3050);
assert.equal(lessons.length,155);
assert.equal(cards[0].id,'f1a5ca4d-0100-5000-8001-000000000001');
assert.equal(cards[149].id,'f1a5ca4d-0100-5000-8015-000000000010');
for(const lang of tracks){
 const own=lessons.filter(l=>l.language===lang),seen=new Set();
 for(const grammar of [false,true]){
  const subset=own.filter(l=>l.grammar===grammar);
  assert.equal(subset.flatMap(l=>l.items).length,grammar?70:540);
  assert.deepEqual([...new Set(subset.map(l=>l.level))].sort(),[1,2,3]);
  for(const l of subset)for(const [front,back] of l.items){
   const norm=front.normalize('NFC').trim().toLowerCase();
   assert.ok(!seen.has(norm),lang+' duplicate '+front);
   seen.add(norm);
   assert.equal(front,front.trim());
   assert.equal(back,back.trim());
   assert.ok(lang==='grc'?/\p{Script=Greek}/u.test(front):/\p{Script=Latin}/u.test(front)&&!/\p{Script=Greek}/u.test(front),front);
   assert.match(back,grammar?(lang==='grc'?/\p{Script=Greek}/u:/\p{Script=Latin}/u):/\p{Script=Cyrillic}/u);
  }
 }
 const set=own.flatMap(l=>lessonCards(l,now));
 const graded=set.filter(c=>progressKey(c.id)).map(c=>reviewCard(c,'good',now));
 assert.equal(graded.length,580);
 const saved=JSON.stringify(graded.map(toProgress));
 assert.ok(Buffer.byteLength(saved)<CARD_BYTES);
 assert.deepEqual(decodeProgress(progressKey(graded[0].id),saved).map(restoreProgress),graded);
 assert.deepEqual(decodeCards(encodeCards(set)),set);
 if(process.env.STUDY_SAMPLE) console.log(lang,set.filter((_,i)=>i%31===3).map(c=>c.front+' / '+c.back).join(' · '));
}
assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);
for(const c of cards){
 assert.ok(validCard(c)&&manualLanguage(c.sourceId));
 assert.ok(c.front.trim()&&c.back.trim()&&c.front!==c.back);
}
assert.throws(()=>encodeCards(cards),/storage limit/);
const due=reviewCard(cards[9],'good',now-86400000);
const queue=dueBatch([...cards.slice(0,8),due],now);
assert.deepEqual(dueBatch([cards[0],due],now,5,0),[due]);
assert.equal(queue.length,6);assert.equal(queue[0],due);
let round=sessionFor(queue);
for(const c of queue)round=advance(round,c.id,c===due);
assert.equal(round.total,6);assert.equal(round.answered,6);
assert.ok(round.replay);assert.deepEqual(round.queue,[due.id]);
round=advance(round,due.id,false);
assert.equal(round.queue.length,0);assert.equal(round.answered,6);
assert.throws(()=>advance(round,due.id,false));
const missed=reviewCard(due,'again',now);
assert.equal(reviewCard(missed,'good',missed.due).interval,60);
assert.equal(reviewCard(due,'good',now).interval,2880);
assert.equal(reviewCard(due,'good',now+10*86400000).interval,3600);
assert.equal(reviewCard(due,'good',now-80000000).interval,1440);
const done=cards.slice(-10).map(c=>reviewCard(c,'good',now));
assert.equal(milestones(done).filter(m=>m.count>=m.goal).length,2);
assert.equal(milestones(cards).filter(m=>m.count>=m.goal).length,0);
assert.equal(newToday(done,now),10);
assert.equal(newToday(done,now+86400000*2),0);
console.log('5 × (540 words + 70 exercises), IDs, grading, scheduling, replay and milestones OK');
