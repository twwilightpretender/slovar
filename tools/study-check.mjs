import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readingContext,gapPrompt} from '../src/core/reading-card.ts';
import {rolldown} from 'rolldown';
const bundle=await rolldown({input:'fixture',plugins:[{
 name:'study-contract',
 resolveId(id){if(id==='fixture')return id;},
 load(id){if(id==='fixture')return "export * from './src/core/study.ts';export * from './src/core/study-resume.ts';";}
}]});
const {output}=await bundle.generate({format:'esm'});
await bundle.close();
const {tracks,lessons,lessonCards,sessionFor,advance,dueBatch,milestones,newToday,restoreProgress,encodeCheckpoint,decodeCheckpoint,isGrammar}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
import {decodeProgress,toProgress,progressKey,CARD_BYTES} from '../src/core/flashcards.ts';
import {validCard,reviewCard,encodeCards,decodeCards,manualLanguage,readingSource,readingLocation,validMemory,schedule,studyStats,isNew,isDue,difficult} from '../src/core/flashcards.ts';

const now=new Date(2026,1,1,12).getTime(),day=86400000;
const stripMemory=({memory,...legacy})=>legacy;
const cards=lessons.flatMap(l=>lessonCards(l,now));
const linked={...cards[0],...readingSource('de','Philosophie','legacy',21,'dem Begriff')};
const paragraph='Vorwort. Mit dem Begriff verbinden wir andere Begriffe. Nächster Satz.';
const position=paragraph.indexOf('dem Begriff');
const context=readingContext(paragraph,position,position+'dem Begriff'.length);
assert.deepEqual(context,{before:'Mit ',after:' verbinden wir andere Begriffe.'});
assert.equal(gapPrompt(context.before,'dem Begriff',context.after),'Mit ___ verbinden wir andere Begriffe.');
assert.equal(gapPrompt('La ','conscience',' de la Conscience, inconscience.'),'La ___ de la ___, inconscience.');
assert.equal(gapPrompt('Un ','mot?',' Un mot?'),'Un ___ Un ___');
const longText='phrase entière '.repeat(21);
const fragment=readingContext(longText,120,126);
assert.match(fragment.before,/^… (?:phrase entière )+$/u);
assert.match(fragment.after,/^ entière(?: phrase entière)*(?: phrase)? …$/u);
const gap={...linked,front:'Mit ___ verbinden wir andere Begriffe.',back:'dem Begriff'};
assert.deepEqual(dueBatch([gap],now,5,5,'reverse'),[]);
assert.deepEqual(dueBatch([gap],now,5,5,'forward'),[gap]);
assert.equal(manualLanguage(linked.sourceId),'de');
assert.equal(readingLocation(linked.sourceId)?.documentId,'legacy');
assert.deepEqual(decodeCards(encodeCards([linked])),[linked]);
assert.equal(readingLocation('slovar:reader:de:../../foo'),undefined);
assert.equal(readingLocation('slovar:reader:xx:legacy'),undefined);
// Include the French and German expansions. New English lessons are appended
// after every existing card, including the sixteen syntax lessons.
const legacySlots=cards.slice(0,8162).map(c=>[c.id,c.front,c.back,c.deck,c.sourceId]);
assert.equal(createHash('sha256').update(JSON.stringify(legacySlots)).digest('hex'),
 '48c3a21385702d87cb2940467623bc030afe9118a2cc6a439fdce1ebd0065829');
assert.equal(cards.length,10622);
assert.equal(lessons.length,294);
assert.deepEqual(lessons.slice(253).map(l=>l.code),Array.from({length:41},(_,i)=>String(334+i)));
assert.equal(progressKey(cards[8162].id),'study-block-v2-3-0');
assert.equal(progressKey(cards.at(-1).id),'study-block-v2-3-5');
for(const code of [375,382,434,534])assert.equal(progressKey('f1a5ca4d-0100-5000-8'+code+'-000000000001'),undefined);
assert.equal(cards[0].id,'f1a5ca4d-0100-5000-8001-000000000001');
assert.equal(cards[149].id,'f1a5ca4d-0100-5000-8015-000000000010');
for(const lang of tracks){
 const own=lessons.filter(l=>l.language===lang),seen=new Set();
 const extraGrammar=lang==='fr'||lang==='de',expanded=extraGrammar||lang==='en';
 const headwords=new Set();
 for(const grammar of [false,true]){
  const subset=own.filter(l=>l.grammar===grammar);
  assert.equal(subset.flatMap(l=>l.items).length,grammar?(extraGrammar?166:70):(expanded?3000:540));
  assert.deepEqual([...new Set(subset.map(l=>l.level))].sort(),[1,2,3]);
  for(const l of subset)for(const [front,back] of l.items){
   const norm=front.normalize('NFC').trim().toLowerCase();
   assert.ok(!seen.has(norm),lang+' duplicate '+front);
   if(expanded&&!grammar){
    const word=lang==='en'?norm.replace(/^(?:a|an|the|to) /u,'').replace(/ \([^)]*\)$/u,''):
     norm.replace(lang==='fr'?/^(?:(?:le|la|les|un|une|se) |[ls]['’])/u:/^(?:der|die|das|sich) /u,'');
    if(l.code.length===3&&Number(l.code.slice(1))>=34)assert.ok(!headwords.has(word),lang+' duplicate headword '+front);
    headwords.add(word);
   }
   seen.add(norm);
   assert.equal(front,front.trim());
   assert.equal(back,back.trim());
   assert.ok(lang==='grc'?/\p{Script=Greek}/u.test(front):/\p{Script=Latin}/u.test(front)&&!/\p{Script=Greek}/u.test(front),front);
   assert.match(back,grammar?(lang==='grc'?/\p{Script=Greek}/u:/\p{Script=Latin}/u):/\p{Script=Cyrillic}/u);
  }
 }
 const set=own.flatMap(l=>lessonCards(l,now));
 const graded=set.filter(c=>progressKey(c.id)).map(c=>reviewCard(c,'good',now));
 assert.equal(graded.length,extraGrammar?3136:expanded?3040:580);
 for(const [key,group] of Map.groupBy(graded,c=>progressKey(c.id))){
  const saved=JSON.stringify(group.map(toProgress));
  assert.ok(Buffer.byteLength(saved)<CARD_BYTES);
  assert.deepEqual(decodeProgress(key,saved).map(restoreProgress),group.map(stripMemory));
  const both=group.map(c=>reviewCard(c,'hard',now,'reverse'));
  assert.ok(Buffer.byteLength(JSON.stringify(both.map(c=>[c.id,c.memory])))<CARD_BYTES);
 }
 assert.ok(graded.every(c=>validMemory(c.memory)));
 const restored=restoreProgress(toProgress(graded[0]));
 assert.equal(schedule(restored).due,graded[0].due);
 assert.ok(validCard(reviewCard(restored,'good',restored.due)));
 const personal=set.filter(c=>!progressKey(c.id));
 assert.equal(personal.length,30);
 assert.deepEqual(decodeCards(encodeCards(personal)),personal);
 for(const l of own.filter(l=>Number(l.code.slice(1))>=34&&l.code.length===3)){
  assert.equal(l.items.length,l.grammar?12:60);
  const bad='f1a5ca4d-0100-5000-8'+l.code+'-'+String(l.items.length+1).padStart(12,'0');
  assert.equal(progressKey(bad),undefined);
 }
 if(process.env.STUDY_SAMPLE) console.log(lang,set.filter((_,i)=>i%31===3).map(c=>c.front+' / '+c.back).join(' · '));
}
assert.equal(new Set(cards.map(c=>c.id)).size,cards.length);
for(const c of cards){
 assert.ok(validCard(c)&&manualLanguage(c.sourceId));
 assert.ok(c.front.trim()&&c.back.trim()&&c.front!==c.back);
}
assert.throws(()=>encodeCards(cards),/storage limit/);
const due=reviewCard({...cards[9],due:now-day,createdAt:now-day},'good',now-day);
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
// Grade previews are immutable, deterministic and actually use the selected FSRS steps.
const fresh=cards[0],snapshot=structuredClone(fresh);
const previews=['again','hard','good','easy'].map(r=>reviewCard(fresh,r,now));
assert.deepEqual(previews.map(c=>c.interval),[1,6,10,8*1440]);
assert.deepEqual(previews[2],reviewCard(fresh,'good',now));
assert.equal(reviewCard({...fresh,due:0,createdAt:0},'good',0).due,600000);
assert.deepEqual(fresh,snapshot);
assert.equal(studyStats([fresh,due],now).due,1);
assert.equal(studyStats([fresh,due],now).newCards,1);
assert.ok(!difficult(fresh)&&!isDue(fresh,now)&&isNew(fresh));
const [again,hard,good,easy]=previews;
assert.ok(difficult(again)&&difficult(hard)&&!difficult(good)&&!difficult(easy));
assert.equal(hard.stats.remembered,1);
assert.equal(again.stats.forgotten,1);
assert.throws(()=>reviewCard(good,'again',good.due-1),/not due/);
assert.ok(isDue(good,good.due));
const learned=reviewCard(good,'good',good.due);
assert.equal(learned.interval,2*1440);
const missed=reviewCard(learned,'again',learned.due);
assert.equal(missed.interval,10);
assert.equal(schedule(missed).lapses,1);
assert.ok(reviewCard(missed,'good',missed.due).interval>=1440);
assert.ok(reviewCard(learned,'good',learned.due+10*day).interval>reviewCard(learned,'good',learned.due).interval);

// Switching sides leaves both the previous grade and the original schedule intact.
const before=structuredClone(learned);
const both=reviewCard(learned,'again',learned.due,'reverse');
assert.deepEqual(learned,before);
assert.deepEqual(schedule(both),schedule(learned));
assert.ok(isNew(learned,'reverse')&&!isNew(both,'reverse'));
assert.ok(!difficult(both)&&difficult(both,'reverse'));
assert.ok(!isDue(both,learned.due,'reverse')&&isDue(both,learned.due));
assert.equal(schedule(both,'reverse').interval,1);
assert.ok(validCard(both));
assert.ok(!validCard({...both,due:0}));
assert.equal(studyStats([both],learned.due).accuracy,67);
assert.equal(newToday([both],now),1);
assert.deepEqual(dueBatch([learned,cards[1]],learned.due,5,0,'reverse'),[learned]);
assert.deepEqual(dueBatch([both,cards[1]],learned.due,5,0,'reverse'),[]);
const reverseFirst=reviewCard(fresh,'easy',now,'reverse');
assert.ok(isNew(reverseFirst)&&!isNew(reverseFirst,'reverse'));
assert.deepEqual(schedule(reviewCard(reverseFirst,'hard',now),'reverse'),schedule(reverseFirst,'reverse'));
const grammar=cards.find(c=>isGrammar(c.id));
assert.deepEqual(dueBatch([grammar],now,5,5,'reverse'),[]);
for(const invalid of [[],[null,null],['x',null],[[0,0,1,'hard',1,11,2,0,0],null]]){
 assert.equal(validMemory(invalid),false);
}
assert.throws(()=>decodeCards(JSON.stringify([both])));
assert.throws(()=>encodeCards([both]));

// A legacy personal card can have reviews but no statistics. No history is invented.
const legacy={...fresh,id:'00000000-0000-4000-8000-000000000001',interval:14400,reviews:12,due:now+10*day};
assert.deepEqual(decodeCards(encodeCards([legacy])),[legacy]);
assert.equal(schedule(legacy).stability,10);
const migrated=reviewCard(legacy,'hard',legacy.due);
assert.equal(migrated.reviews,13);
assert.equal(migrated.id,legacy.id);
assert.equal(migrated.stats.remembered,1);
assert.ok(validCard(migrated));

// Resume a lesson with unsaved drafts, a partially graded batch or a retry.
// Any changes since saving, invalid references, or a new day invalidate it.
const checkpoint={direction:'forward',index:0,round:sessionFor(cards.slice(0,2)),lessonCode:'01'};
const raw=encodeCheckpoint(checkpoint,now);
assert.deepEqual(decodeCheckpoint(raw,[],now),checkpoint);
assert.equal(decodeCheckpoint(raw,[good],now+day/4),undefined);
assert.equal(decodeCheckpoint(raw,[],now+day),undefined);
assert.equal(decodeCheckpoint('{',[],now),undefined);
const saved=data=>decodeCheckpoint(encodeCheckpoint(data,now),[again],now);
const uncertain={...checkpoint,round:advance(checkpoint.round,fresh.id,false,true)};
assert.equal(uncertain.round.hard,1);
assert.deepEqual(decodeCheckpoint(encodeCheckpoint(uncertain,now),[hard],now),uncertain);
assert.equal(saved({...uncertain,round:{...uncertain.round,hard:2}}),undefined);
const partial={...checkpoint,round:advance(checkpoint.round,fresh.id,true)};
assert.deepEqual(saved(partial),partial);
const replay={...partial,round:advance(partial.round,cards[1].id,false)};
assert.deepEqual(saved(replay),replay);
const later=reviewCard(again,'again',again.due);
assert.equal(decodeCheckpoint(encodeCheckpoint(replay,now),[later],later.due),undefined);
assert.equal(saved({...partial,index:2}),undefined);
assert.equal(saved({...partial,lessonCode:'02'}),undefined);
assert.equal(saved({...partial,round:{...partial.round,queue:[fresh.id]}}),undefined);
assert.equal(saved({...replay,round:{...replay.round,queue:[cards[1].id]}}),undefined);
assert.equal(saved({...partial,lessonCode:undefined}),undefined);
const done=cards.filter(isGrammar).slice(-10).map(c=>reviewCard(c,'good',now));
assert.equal(milestones(done).filter(m=>m.count>=m.goal).length,2);
const words=cards.slice(-10).map(c=>reviewCard(c,'good',now));
assert.deepEqual(milestones(words).filter(m=>m.count>=m.goal).map(m=>m.en),['First page']);
assert.equal(milestones(cards).filter(m=>m.count>=m.goal).length,0);
assert.equal(newToday(done,now),10);
assert.equal(newToday(done,now+86400000*2),0);
console.log('10622 cards including 3000 words each for FR/DE/EN, 8162 legacy slots, FSRS-6, migration, directions, resume and milestones OK');
