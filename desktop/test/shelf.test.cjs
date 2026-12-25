'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const model=import('../../src/ui/reader-shelf-model.ts');
const format=import('../../src/ui/reader-archive-format.ts');
test('weekly, monthly and yearly activity use local calendar dates, aggregate books and exclude future events',async()=>{
  const {activitySummary}=await model;
  const periods=[['2024-01-31','a',91],['2024-02-01','b',9],['2024-12-01','b',5],
    ['2024-12-09','a',10],['2024-12-31','a',1],['2024-12-31','b',2],['2025-01-07','a',3],['2025-01-11','a',12]];
  const today=new Date(2025,0,7);
  const week=activitySummary(periods,'week',today);
  assert.equal(week.elapsed,3);assert.equal(week.activeDays,1);assert.equal(week.series.size,7);
  const month=activitySummary(periods,'month',today);
  assert.equal(month.elapsed,16);assert.equal(month.activeDays,3);assert.equal(month.series.size,30);
  const year=activitySummary(periods,'year',today);
  assert.equal(year.elapsed,30);assert.equal(year.activeDays,5);assert.equal(year.series.size,12);
  assert.equal(year.series.get('2024-12'),18);assert.equal(year.byBook.get('a'),14);
});
test('idle time, cold resume, hidden readers and overnight activity do not inflate time',async()=>{
  const {readingTimer}=await model;
  const history=[];
  const now=new Date(2024,2,1).getTime();
  const test=readingTimer((...values)=>history.push(values));
  test('a',0,now-300,false);test('a',1000,now+700,false);
  assert.deepEqual(history,[['2024-02-29','a',300],['2024-03-01','a',700]]);
  for(let i=2000;i<=70000;i+=1000)test('a',i,now+i,false);
  test('a',111000,now+111000,true);
  test('',112000,now+112000,false);
  test('b',113000,now+113000,false);
  test('b',114000,now+114000,false);
  assert.equal(history.reduce((n,r)=>n+r[2],0),61000);
  assert.equal(history.at(-1)[1],'b');
});
test('archived reading time and positions round trip and reject invalid or unrelated fields',async()=>{
  const {validateManifest,encodeArchive,decodeArchive}=await format;
  const {clockKey,shelfKey}=await model;
  const time=['2024-02-29','legacy',12345],state={progress:.35,updated:123,finished:false,edition:'en.02'};
  const input={format:'slovar-research',version:1,created:new Date().toISOString(),
    library:{active:'legacy',documents:[{id:'legacy',title:'Book'}]},sections:[],notes:[],pdfs:[],
    storage:[[clockKey,JSON.stringify([time])],[shelfKey+'legacy',JSON.stringify(state)]]};
  assert.deepEqual((await decodeArchive(await encodeArchive(input,[]))).manifest,input);
  for(const invalid of [[time,time],[['2025-02-29','legacy',1]],[['2025-10-12','legacy',-1]],[['2024-01-01','invalid',5]]])
    assert.throws(()=>validateManifest({...input,storage:[[clockKey,JSON.stringify(invalid)]]}));
  for(const item of [{progress:1.5},{extra:1},{edition:'../../'},{finished:'yes'}])
    assert.throws(()=>validateManifest({...input,storage:[[shelfKey+'legacy',JSON.stringify({...state,...item})]]}));
  assert.throws(()=>validateManifest({...input,storage:[[shelfKey+'00000000-0000-4000-8000-000000000000',JSON.stringify(state)]]}));
});
