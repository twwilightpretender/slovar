'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const model=import('../../src/ui/cat-play-model.ts');

test('symmetric feather swing reaches the paw twice a period without stretching',async()=>{
 const {swing,featherPoint}=await model;
 for(let score=0;score<3;score++){
  const period=3700-350*score;
  for(let i=0;i<100;i++){
   const {x,y,ready}=featherPoint(swing(period*i/100,score));
   assert.ok(Math.abs(Math.hypot(x-94,y)-36)<1);
   assert.equal(ready,Math.abs(x-94)<=6);
  }
  assert.deepEqual([0,1,2,3,4].map(i=>featherPoint(swing(period*i/4,score)).ready),[false,true,false,true,false]);
 }
 assert.deepEqual(featherPoint(0),{x:94,y:36,ready:true});
 assert.equal(featherPoint(-.3).ready,true);
 assert.equal(featherPoint(.4).ready,false);
});

test('firefly visits on quiet evenings only and never follows a recent rare event',async()=>{
 const {fireflyVisit}=await model;
 for(const phase of ['day','dawn',undefined])assert.equal(fireflyVisit(phase,false,[],0),false);
 for(const phase of ['night','dusk']){
  assert.equal(fireflyVisit(phase,false,['scratch'],.02),true);
  assert.equal(fireflyVisit(phase,false,[],.08),false);
  assert.equal(fireflyVisit(phase,true,[],0),false);
  for(const rare of ['firefly','letter','knead','comet'])assert.equal(fireflyVisit(phase,false,['play',rare],0),false);
 }
});
