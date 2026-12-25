'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');

async function profile(input){
  const {readingCoverage}=await import('../../src/core/reading-coverage.ts');
  const words=input.map(([word,count])=>({word,count}));
  const states=new Map(input.map(([word,,state])=>[word,state]));
  return readingCoverage(words,word=>states.get(word));
}

test('coverage weights repeats, keeps reviews distinct and picks the minimum number of frequent terms',async()=>{
  const stats=await profile([['a',1,'new'],['b',5,'new'],['c',8,'known'],['d',1,'new'],['e',5,'saved']]);
  assert.equal(stats.total,20);
  assert.equal(stats.singletons,2);
  assert.deepEqual(stats.tokens,{known:8,saved:5,new:7,skip:0});
  assert.deepEqual(stats.types,{known:1,saved:1,new:3,skip:0});
  const first=stats.plan(90);
  assert.deepEqual(first.fresh.map(x=>x.word),['b']);
  assert.deepEqual(first.review.map(x=>x.word),['e']);
  assert.equal(first.projected,18);
  assert.equal(stats.plan(95).fresh.length,2);
  assert.equal(stats.plan(98).projected,20);
  assert.equal(stats.plan(90).projected,18);
});

test('coverage keeps skips in the denominator and reports unreachable and empty selections',async()=>{
  const skipped=await profile([['a',87,'known'],['b',3,'new'],['c',10,'skip']]);
  assert.equal(skipped.plan(90).reachable,true);
  assert.equal(skipped.plan(95).reachable,false);
  assert.equal(skipped.plan(98).projected,90);
  assert.equal((await profile([])).plan(95).reachable,false);
});

test('coverage uses exact integer thresholds and prefers existing cards in a tie',async()=>{
  const stats=await profile([['a',1,'new'],['b',1,'saved'],['c',18,'known']]);
  assert.equal(stats.plan(90).review.length,0);
  assert.equal(stats.plan(95).review.length,1);
  assert.equal(stats.plan(95).fresh.length,0);
  const close=await profile([['a',94999,'known'],['b',5001,'new']]);
  assert.equal(close.plan(95).fresh.length,1);
});

test('vocabulary load equals expected distinct unmarked words, normalized for length',async()=>{
  const {vocabularyLoad}=await import('../../src/core/reading-coverage.ts');
  const words=[{word:'x',count:1},{word:'y',count:1},{word:'z',count:20}];
  const state=w=>w==='z'?'known':'new';
  assert.deepEqual(vocabularyLoad(words,state,25),{sample:25,expected:2});
  assert.deepEqual(vocabularyLoad(words,state,200),{sample:100,expected:1});
  assert.deepEqual(vocabularyLoad(words,()=> 'known',200),{sample:100,expected:0});
  assert.deepEqual(vocabularyLoad([{word:'x',count:2}],state,200),{sample:100,expected:.8});
});

test('chapter map weights sections by occurrences, skips blank pages, reports changes in points',async()=>{
  const {bookTotals,familiarityChange}=await import('../../src/core/reading-coverage.ts');
  const current={known:9,total:10},next={known:1,total:30},empty={known:0,total:0};
  assert.deepEqual(bookTotals([current,next,empty]),{known:10,total:40,included:2});
  assert.equal(familiarityChange(current,next),-86.7);
  assert.equal(familiarityChange(next,current),86.7);
  assert.equal(familiarityChange(current,current),0);
  assert.equal(familiarityChange(current,empty),undefined);
  assert.equal(familiarityChange({known:0,total:50},{known:0,total:10}),undefined);
  assert.equal(familiarityChange({known:0,total:50},current),90);
});

test('chapter summary preserves saved/skip distinctions at each goal without retaining quotes',async()=>{
  const {chapterSummary}=await import('../../src/core/reading-coverage.ts');
  const stats=await profile([['a',90,'known'],['b',5,'saved'],['c',2,'new'],['d',3,'skip']]);
  assert.deepEqual(chapterSummary(stats,120),{known:90,total:100,tokens:120,goals:{
    90:{fresh:0,review:0,reachable:true},
    95:{fresh:0,review:1,reachable:true},
    98:{fresh:1,review:1,reachable:false}
  }});
});
