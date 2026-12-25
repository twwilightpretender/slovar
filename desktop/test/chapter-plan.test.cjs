const test=require('node:test');
const assert=require('node:assert/strict');
const model=import('../../src/core/chapter-plan.ts');

test('chapter selection folds split sections without confusing repeated spine items',async()=>{
  const {chapterIndex}=await model;
  const docs=[1,2,1,1].map((part,i)=>({id:String(i),book:{id:'b',total:4,path:'same',chapter:'Part',number:i+1,part,totalParts:i<2?2:1}}));
  const result=chapterIndex([...docs].reverse(),'1','',0);
  assert.deepEqual(result.chapters.map(c=>c.docs.map(d=>d.id)),[['0','1'],['2'],['3']]);
  assert.equal(result.selected,1);
  assert.equal(chapterIndex(docs,'3','',0).selected,2);
  assert.throws(()=>chapterIndex(docs.slice(1),'2','',0));
  assert.throws(()=>chapterIndex(docs.map((d,i)=>i===1?{...d,book:{...d.book,path:'other'}}:d),'2','',0));
});
test('TXT heading boundaries preserve UTF-16 offsets, incl. multilingual headings and front matter',async()=>{
  const {chapterIndex}=await model;
  const rows=[{id:'a',title:'Book'}];
  const text='🌊 Intro\nChapter I\nWater\nChapitre II — La mer\nCiel\n3. Kapitel\nLuft';
  const r=chapterIndex(rows,'a',text,text.indexOf('Water'));
  assert.equal(r.current,1);
  assert.equal(text.slice(r.chapters[r.selected].start,r.chapters[r.selected].end),'Chapitre II — La mer\nCiel\n');
  assert.equal(chapterIndex(rows,'a',text,text.indexOf('Chapitre')).selected,3);
  assert.equal(chapterIndex(rows,'a','No headings\nChapter island\nPart of the plan',0).chapters.length,1);
  assert.equal(chapterIndex(rows,'a','Chapter II\n'.repeat(2001),0).chapters.length,1);
});
test('samples avoid partial words, including malformed OCR text',async()=>{
  const {readingSample}=await model;
  assert.equal(readingSample('Un ciel bleu',12),'Un ciel bleu');
  assert.equal(readingSample('Un ciel bleu',7),'Un ciel');
  assert.equal(readingSample('Un ciel bleu',9),'Un ciel ');
  assert.equal(readingSample('🌊'.repeat(50_000),99_999),'');
});
test('second recall dates ignore duplicates, missing history and future reviews',async()=>{
  const {growth,estimateDays}=await model;
  const item=(key,remembered,...days)=>({key,stats:{remembered,days:days.map(([day,n])=>[day,n,0])}});
  const r=growth([
    item('book',3,['2026-03-01',1],['2026-03-13',1]),
    item('book',2,['2026-03-09',2]),item('room',2,['2026-03-23',2]),
    item('river',2,['2026-02-20',1],['2026-02-21',1]),item('fire',5,['2026-03-05',1]),
    item('road',2,['2026-02-22',2]),item('path',1,['2026-03-23',1]),
  ],new Date(2026,2,21));
  assert.equal(r.recent,2);
  assert.equal(r.months.get('2026-02'),2);
  assert.equal(r.months.get('2026-03'),1);
  assert.equal(r.unplaced,1);
  assert.equal(estimateDays(8,3),3);
  assert.equal(estimateDays(2,2/28),28);
  assert.equal(estimateDays(3,0),undefined);
});
test('route reuses vocabulary from previous steps without mutating known marks',async()=>{
  const {readingRoute}=await model;
  const words=(id,...terms)=>({id,words:terms.map(word=>({word,count:1})),progress:0});
  const known=new Set(['book']);
  const route=readingRoute([words('other','river','sky'),words('first','book','fire'),words('next','fire','lamp')],known,95);
  assert.deepEqual(route.map(row=>[row.id,row.learn]),[['first',1],['next',1],['other',2]]);
  assert.equal(route[1].coverage,0);
  assert.equal(route[1].projected,.5);
  assert.deepEqual([...known],['book']);
});
test('single-file reading path samples the beginning, middle and ending, preserving word boundaries',async()=>{
  const {routePassages}=await model;
  const text='foreword '.repeat(1250)+'middle '.repeat(1750)+'ending '.repeat(1750);
  const {samples,partial}=routePassages(text,5);
  assert.equal(partial,true);
  assert.equal(samples.length,5);
  assert.ok(samples.every(p=>p.length<=2400));
  assert.deepEqual([...new Set(samples.join(' ').trim().split(/\s+/))],['foreword','middle','ending']);
  assert.deepEqual(routePassages('book '.repeat(2400),5),{samples:['book '.repeat(2400)],partial:false});
  assert.deepEqual(routePassages('🌊'.repeat(20_000),5).samples,[]);
});
test('28-day vocabulary map covers a leap day and dates the second recall once',async()=>{
  const {growth}=await model;
  const item=(key,day)=>({key,stats:{remembered:2,days:[[day,2,0]]}});
  const r=growth([item('tree','2024-02-29'),item('tree','2024-03-01'),item('fire','2024-02-28'),
    item('bird','2024-03-27'),item('boat','2024-03-28')],new Date(2024,2,27));
  assert.equal(r.days.size,28);
  assert.equal([...r.days.keys()][0],'2024-02-29');
  assert.equal(r.days.get('2024-02-29'),1);
  assert.equal(r.days.get('2024-03-01'),0);
  assert.equal(r.days.get('2024-03-27'),1);
  assert.equal(r.recent,2);
});
