'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const model=import('../../src/ui/platinum-progress-model.ts');
const habits=import('../../src/ui/cat-behavior.ts');

test('activity heatmap merges directions and reading across local days, excludes future or malformed dates',async()=>{
 const {activityCalendar,activityLevel,calendarRange,localDate}=await model;
 const cards=[
  {stats:{days:[['2024-02-29',1,1],['2024-03-01',0,1],['2024-02-31',3,2],['2024-04-04',2,1]]}},
  {stats:{days:[['2024-02-29',2,0]]}}
 ];
 const reading=[['2024-02-29','a',40000],['2024-02-29','b',20000],['2024-03-02','a',59999],['2024-03-03','c',60000]];
 const summary=activityCalendar(cards,reading,new Date(2024,2,21));
 assert.equal(summary.active,3);
 assert.equal(summary.first,'2024-02-29');
 assert.deepEqual(summary.days.get('2024-02-29'),{reviews:4,ms:60000});
 assert.equal(summary.days.size,4);
 assert.equal(activityLevel(summary.days.get('2024-02-29')),2);
 const range=calendarRange(summary.date,0);
 assert.equal(range[0].getDay(),1);
 assert.equal(localDate(range.at(-1)),'2024-03-24');
 assert.equal(localDate(calendarRange(summary.date,1).at(-1)),'2023-12-31');
 assert.deepEqual([0,1,5,15,30].map(reviews=>activityLevel({reviews,ms:0})),[0,1,2,3,4]);
});
test('a known term and successful cards in the same language count once',async()=>{
 const {vocabularyCount}=await model;
 const card=(front,lang='en',remembered=2,last='good')=>({front,lang,stats:{remembered,last}});
 const cards=[card('the book'),card('book'),card('das Buch','de'),card('BOOK'),
  card('read a book'),card('house','en',1),card('shop','en',4,'again'),card('word',null)];
 assert.equal(vocabularyCount(cards,[['en',['book','BOOK','house']],['fr',['livre','le livre']]],c=>c.lang),4);
 assert.equal(vocabularyCount(cards,[],c=>c.lang),2);
});
test('cat trust remembers three independent daily gestures and never regresses on an older date',async()=>{
 const {readFriendship,befriend,trustLevel,surprise}=await habits;
 assert.equal(readFriendship('{"day":"2025-02-29","gestures":7,"points":10}').points,0);
 let saved=readFriendship(null);
 for(let i=1;i<6;i++){
  const day='2025-11-0'+i;
  for(const action of ['pet','pet','scratch','feed','play','yarn','catch'])saved=befriend(saved,action,day);
  saved=readFriendship(JSON.stringify(saved));
  assert.equal(saved.points,Math.min(3*i,10));
  assert.equal(befriend(saved,'pet','2025-09-01'),saved);
 }
 assert.deepEqual([0,1,4,10].map(trustLevel),[0,1,2,3]);
 assert.equal(surprise(true,0,[],.003),'comet');
 assert.equal(surprise(false,2,[],.003),'letter');
 assert.equal(surprise(true,2,['comet'],.003),undefined);
 assert.equal(surprise(false,3,[],.1),'knead');
 assert.equal(surprise(false,1,[],.1),undefined);
});
