const {test}=require('node:test');
const assert=require('node:assert/strict');
const model=import('../../src/core/tutor-plan.ts');
test('time budgets and a book slot alongside hard cards and errors',async()=>{
 const {durationPlan,lengths,planLesson}=await model;
 const sizes=lengths.map(m=>durationPlan(m,true));
 assert.deepEqual(sizes.map(x=>x.reading+x.practice),[5,15,30,60]);
 assert.ok(sizes.every((x,i)=>!i||x.size>sizes[i-1].size));
 const row=(key,extras)=>({key,due:false,hard:false,fresh:false,known:false,chapter:false,...extras});
 const pool=[row('a',{fresh:true}),row('b',{hard:true}),row('c',{chapter:true}),row('d',{}),row('d',{})];
 const errors=new Map([['d',3]]);
 assert.deepEqual(planLesson(pool,2,errors).map(x=>x.key),['d','c']);
 assert.deepEqual(planLesson(pool,8,errors,true).map(x=>x.key),['d','b']);
});
test('mistakes are language-specific, capped, spaced and fade after correct reviews',async()=>{
 const {readTutor,rememberResult,replay}=await model;
 const v=readTutor(null),q=['a','b','c','d'];
 rememberResult(v,'de:rot',false);rememberResult(v,'fr:rot',true);
 assert.deepEqual(v.misses,[['de:rot',2]]);
 replay(q,'a',0,1);replay(q,'a',0,3);
 assert.deepEqual(q,['a','b','c','a','d']);
 for(let i=0;i<3;i++)rememberResult(v,'de:rot',true);
 assert.deepEqual(v.misses,[]);
});
test('read and pass are distinct, progress survives reopen without crossing books',async()=>{
 const {readTutor,encodeTutor,markChapter,coursePosition,passExam}=await model;
 const state=readTutor('{"minutes":12,"goal":300,"misses":[null],"courses":[null]}');
 assert.deepEqual([state.minutes,state.goal],[15,95]);
 const b=coursePosition(state,'one','de');
 markChapter(b,'a');assert.deepEqual(b.passed,[]);
 markChapter(b,'a',true);markChapter(b,'a',true);
 assert.deepEqual(coursePosition(state,'one','en').read,[]);
 assert.deepEqual(coursePosition(state,'two','de').read,[]);
 assert.deepEqual(coursePosition(readTutor(encodeTutor(state)),'one','de').passed,['a']);
 assert.deepEqual([passExam(0,0),passExam(3,5),passExam(4,5)],[false,false,true]);
});
