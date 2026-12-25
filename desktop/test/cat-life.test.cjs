'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const model=import('../../src/ui/cat-life.ts');

test('learns repeated commands with ties favouring the most recent, bounds memory and ignores ambient activity',async()=>{
 const {readLife,learn,favourite,personalAction}=await model;
 let state=readLife(null);
 assert.equal(learn(state,'magic'),state);
 assert.equal(favourite(learn(state,'yarn').toys),undefined);
 for(const act of ['play','yarn','play','yarn','stretch','stretch'])state=learn(state,act);
 assert.equal(favourite(state.toys),'yarn');
 assert.equal(personalAction(state,'playful',[],0),'yarn');
 assert.equal(personalAction(state,'playful',['catch','yarn'],0),undefined);
 assert.equal(personalAction(state,'sleepy',[],0),'stretch');
 assert.equal(personalAction(state,'playful',[],.7),undefined);
 state.pinned='catch';
 for(let i=0;i<20;i++)state=learn(learn(state,'play'),'walk');
 assert.equal(state.toys.length,8);
 assert.equal(state.habits.length,8);
 assert.equal(personalAction(state,'playful',[],.1),'catch');
 assert.equal(personalAction(state,'sleepy',[],0),undefined);
 assert.deepEqual(readLife(JSON.stringify(state)),state);
});

test('bad preferences are ignored without injecting unrecognised cat actions',async()=>{
 const {readLife}=await model;
 for(const raw of ['{','[3]','{}','{"toys":"play","habits":true,"pinned":"lamp","festive":0}']){
  assert.deepEqual(readLife(raw),readLife(null));
 }
 assert.deepEqual(readLife('{"toys":["walk",null,"play","feed"],"habits":["wash","play"],"festive":false}'),
  {toys:['play'],habits:['wash'],pinned:'',festive:false});
});

test('festivals start and end at Moscow midnight regardless of the window lighting',async()=>{
 const {holiday}=await model;
 const {moscowWindow}=await import('../../src/ui/room-window.ts');
 for(const [stamp,before,after] of [
  ['2026-12-19','','winter'],['2027-01-10','winter',''],['2027-02-13','','heart'],
  ['2027-02-28','','cat'],['2027-04-22','','book'],['2027-08-07','','cat'],['2027-10-28','','pumpkin'],
 ]){
  for(const mode of ['auto','day','evening']){
   for(const [time,expected] of [['20:59:59',before],['21:00:00',after]]){
    const {month,day}=moscowWindow(new Date(stamp+'T'+time+'Z'),mode);
    assert.equal(holiday(month,day),expected);
   }
  }
 }
});

test('rare events appear only with a matching gesture or the matching idle pose',async()=>{
 const {secretScene}=await model;
 assert.equal(secretScene('scratch',true,false),'stars');
 assert.equal(secretScene('feed',true,false),'fish');
 assert.equal(secretScene('feed',false,false),undefined);
 assert.equal(secretScene('play',true,false),undefined);
 assert.equal(secretScene('stretch',false,true,.01),'fish');
 assert.equal(secretScene('watch',false,true,.02),'stars');
 assert.equal(secretScene('watch',false,true,.05),undefined);
});
