'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const api=(async()=>{
 const {rolldown}=await import('rolldown');
 const bundle=await rolldown({cwd:path.resolve(__dirname,'../..'),input:'src/core/tutor-course.ts'});
 const {output}=await bundle.generate({format:'esm'});await bundle.close();
 return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
})();
const now=new Date(2026,1,14,12);
const doc={id:'legacy',title:'A book'};
const card=(front,lang='en',last='good',day='2026-02-14',remembered=2)=>({
 id:'card',sourceId:'slovar:manual:'+lang,front,heading:front,
 stats:{remembered,last,days:[[day,remembered,0]]},
});
async function course(text,{language='en',goal=95,cards=[],known=[]}={}){
 const {buildCourse}=await api;
 return buildCourse([doc],language,cards,new Set(known),goal,async()=>text,undefined,now);
}
test('course counts content occurrences, merges families and charges a repeated term only once across chapters',async()=>{
 const text='Chapter I\nA book, a book, and lanterns.\nChapter II\nThe lantern stood by the books.';
 const result=await course(text,{known:['lantern']});
 assert.deepEqual(result.chapters.map(c=>c.title),['Chapter I','Chapter II']);
 assert.equal(result.known,2);
 assert.equal(result.total,6);
 assert.equal(result.coverage,33.3);
 assert.equal(result.needed,2);
 assert.equal(result.days,null);
 assert.equal(result.chapters[0].needed+result.chapters[1].needed,3);
 assert.deepEqual(result.chapters[0].words.map(w=>[w.key,w.count,w.known]),[['book',2,false],['lantern',1,true]]);
 assert.deepEqual(result.chapters[1].words.map(w=>w.known),[false,false,true]);
});
test('targets use the most frequent remaining forms, never round failure up to success',async()=>{
 const sample='book '.repeat(89)+'lantern '.repeat(8)+'river '.repeat(2)+'garden';
 for(const [goal,needed] of [[90,1],[95,1],[98,2]]){
  const c=await course(sample,{goal,known:['book']});
  assert.equal(c.total,100);assert.equal(c.needed,needed);
  assert.deepEqual(c.chapters[0].words.map(w=>w.key),['lantern','river','garden','book']);
 }
 const done=await course(sample,{goal:95,known:['book','lantern']});
 assert.equal(done.needed,0);assert.equal(done.days,0);
 const edge=await course('book '.repeat(189)+'river '.repeat(10),{goal:95,known:['book']});
 assert.equal(edge.coverage,94.9);assert.equal(edge.needed,1);
});
test('forecast uses deduplicated second recalls of the chosen language over 28 days; one review and an Again are not mastery',async()=>{
 const cards=[card('the book'),card('books'),card('garden','de'),card('river','en','good','2026-01-17'),
  card('lantern','en','good','2026-02-13',1),card('window','en','again'),card('a short sentence'),
  card('door','other'),card('tree','en','good','2026-01-18')];
 const copy=structuredClone(cards);
 const c=await course('Window. Lantern. Books. Tree. River. Door. Garden.',{cards});
 assert.deepEqual(c.chapters[0].words.filter(w=>w.known).map(w=>w.key).sort(),['book','river','tree']);
 assert.equal(c.recent,3);assert.equal(c.needed,4);assert.equal(c.days,38);
 assert.deepEqual(cards,copy);
 const foreign=await course('un livre et des lanternes',{language:'fr',cards});
 assert.equal(foreign.recent,0);assert.equal(foreign.days,null);
});
test('French clitics and decomposed accents keep their printed spelling and exact UTF-16 navigation',async()=>{
 const {cardSelection}=await api;
 const text="Chapitre I\nMon livre.\nChapitre II\n🌒 L’ide\u0301e éclairait le village.";
 const c=await course(text,{language:'fr',known:['idée']});
 const chapter=c.chapters[1],word=chapter.words.find(w=>w.key==='idée');
 assert.ok(word.known);
 assert.equal(word.word,'L’ide\u0301e');
 assert.equal(word.example,word.before+word.word+word.after);
 assert.equal(text.slice(word.offset,word.offset+word.word.length),word.word);
 assert.equal(text.slice(chapter.offset,chapter.offset+chapter.text.length),chapter.text);
 const selection=cardSelection(chapter,[word]);
 const {start,end}=selection.words[0].contexts[0];
 assert.equal(selection.sections[0].text.slice(start,end),word.word);
 assert.equal(start-selection.sections[0].parts[0].start,word.offset);
 assert.ok(!cardSelection(chapter).words.some(w=>w.word===word.key));
 assert.throws(()=>cardSelection(chapter,[{...word,offset:word.offset+1}]));
});
function part(i,n,extra={}){
 return {id:String(i),title:'Title',book:{id:'b',path:'x',number:i,total:n,part:1,totalParts:1,chapter:'Section '+i,...extra}};
}
test('split EPUB chapters form one lesson; quotations and book-card locations retain their own storage document',async()=>{
 const {buildCourse,cardSelection}=await api;
 const docs=[part(2,2,{part:2,totalParts:2}),part(1,2,{totalParts:2})];
 const texts={'1':'Light crosses the sky. ','2':'A fox walks home.'};
 const c=await buildCourse(docs,'en',[],[],95,async d=>texts[d.id]);
 assert.equal(c.chapters.length,1);assert.equal(c.partial,false);
 const ch=c.chapters[0];
 assert.equal(ch.text,texts[1]+texts[2]);
 const fox=ch.words.find(w=>w.key==='fox');
 assert.equal(fox.docId,'2');assert.equal(fox.offset,2);
 const {sections,words}=cardSelection(ch,[fox]);
 assert.equal(words[0].contexts[0].start-sections[0].parts[1].start,2);
 assert.equal(ch.words.find(w=>w.key==='walk').word,'walks');
});
test('PDF pages with missing images, failed reads or malformed OCR do not hide readable pages',async()=>{
 const {buildCourse}=await api;
 const docs=Array.from({length:4},(_,i)=>part(i+1,4,{format:'pdf',page:i+1}));
 const c=await buildCourse(docs,'en',[],[],90,async d=>{
  if(d.id==='2')throw Error('Missing');
  return {'1':'','3':'z'.repeat(250_000)+' A river flows.','4':'A garden.'}[d.id];
 });
 assert.ok(c.partial);assert.deepEqual(c.chapters.map(x=>x.docId),['3','4']);
 assert.equal(c.chapters[0].words.find(w=>w.key==='river').offset,250003);
 const none=await course('');
 assert.equal(none.total,0);assert.equal(none.days,null);assert.deepEqual(none.chapters,[]);
});
test('a long TXT is covered to the end without cutting a word, retaining stable IDs and original coordinates',async()=>{
 const text='The river runs. '.repeat(2500)+'A lantern.';
 const c=await course(text);
 assert.ok(c.chapters.length>=3);assert.equal(c.partial,false);
 assert.equal(c.chapters.map(x=>x.text).join(''),text);
 assert.equal(c.total,5001);assert.equal(c.needed,2);
 assert.equal(new Set(c.chapters.map(x=>x.id)).size,c.chapters.length);
 for(const ch of c.chapters){
  assert.ok(ch.text.length<=18_000);
  for(const w of ch.words)assert.equal(text.slice(w.offset,w.offset+w.word.length),w.word);
 }
 assert.equal(c.chapters.at(-1).words.find(w=>w.key==='lantern').offset,text.indexOf('lantern'));
});
test('abort before loading or during a chapter read never returns stale results',async()=>{
 const {buildCourse}=await api;
 const controller=new AbortController();
 let reads=0;
 const read=async()=>{reads++;controller.abort();return 'This is a test.';};
 for(let attempt=0;attempt<2;attempt++)
  await assert.rejects(buildCourse([part(1,2),part(2,2)],'en',[],[],95,read,controller.signal),{name:'AbortError'});
 assert.equal(reads,1);
 await assert.rejects(course('text',{goal:101}),/Invalid course/);
 await assert.rejects(course('text',{language:'other'}),/Invalid course/);
});
test('short lesson IDs survive earlier edits, distinguish repeated pages and change with their own text',async()=>{
 const {buildCourse}=await api;
 const a=await course('Chapter 1\nHello.\nChapter 2\nI read books.');
 const b=await course('Chapter 1\nA different beginning.\nChapter 2\nI read books.');
 assert.notEqual(a.chapters[0].id,b.chapters[0].id);
 assert.equal(a.chapters[1].id,b.chapters[1].id);
 async function pages(){
  const docs=[1,2,3].map(i=>part(i,3,{format:'pdf',page:i}));
  const c=await buildCourse(docs,'en',[],[],95,async()=> 'The same words.');
  return c.chapters.map(ch=>ch.id);
 }
 const ids=await pages();
 assert.equal(new Set(ids).size,3);
 assert.deepEqual(ids,await pages());
 assert.ok(ids.every(id=>id.length<=18));
});

test('course prefers a sentence to a chapter title, preserving the original offsets and OCR fallback',async()=>{
 const text='Chapter 1 · A little light\nThe cat saw a little light.\n\nChapter 2 · The house\nhouse\nInside the house\nA nearby house';
 const c=await course(text);
 const light=c.chapters[0].words.find(w=>w.key==='light');
 assert.equal(light.example,'The cat saw a little light.');
 assert.equal(light.offset,text.indexOf('light.'));
 const ocr=await course('window\nOutside the window\nBehind the window');
 assert.equal(ocr.chapters[0].words.find(w=>w.key==='window').example,'Outside the window');
});

test('reading clozes count toward mastery while stop words, future answers and non-language noise do not',async()=>{
 const cloze={...card('The ___ ran beside the school.'),heading:'river',sourceId:'slovar:reader:en:legacy',back:'river'};
 const bad={...cloze,heading:'garden'};
 const cards=[cloze,bad,card('these'),card('because'),card('É'),card('книга'),
  card('the gate','en','good','2026-02-15'),card('river','en','good','2026-02-16')];
 const c=await course('A river. A garden. A gate.',{cards});
 assert.equal(c.recent,1);
 assert.equal(c.activeDays,1);
 assert.equal(c.known,1);
 assert.equal(c.needed,2);
 assert.equal(c.days,56);
 assert.equal(c.chapters[0].words.find(w=>w.known)?.key,'river');
});

test('three years of activity, a leap day and truncated daily rows do not inflate a 28-day estimate',async()=>{
 const {buildCourse}=await api;
 // Distinct personal terms. Each family first qualifies on the recorded day,
 // regardless of the total number of subsequent reviews or duplicate fronts.
 const stamp=i=>new Date(Date.UTC(2022,0,1+i)).toISOString().slice(0,10);
 const name=i=>'lemon'+i.toString(26).replace(/[0-9a-p]/g,x=>String.fromCharCode(97+parseInt(x,26)));
 const cards=Array.from({length:1096},(_,i)=>card(name(i),'en','good',stamp(i)));
 cards.push(...cards.slice(-30).map(c=>({...c,front:'the '+c.front})));
 const end=new Date(2024,11,31,12);
 const extra=card('forest');
 extra.stats={last:'good',remembered:204,days:Array.from({length:90},(_,i)=>[stamp(1006+i),1,0])};
 cards.push(extra);
 const text='Forest. '+Array.from({length:40},(_,i)=>name(1200+i)).join(' ');
 const c=await buildCourse([doc],'en',cards,[],95,async()=>text,undefined,end);
 assert.equal(c.recent,28);assert.equal(c.last14,14);assert.equal(c.activeDays,28);assert.equal(c.undated,1);
 assert.equal(c.known,1);assert.equal(c.needed,38);assert.equal(c.days,38);
 const pause=await buildCourse([doc],'en',cards,[],95,async()=>text,undefined,new Date(2025,0,14,12));
 assert.equal(pause.recent,14);assert.equal(pause.last14,0);assert.equal(pause.days,76);
 const late=await buildCourse([doc],'en',cards,[],95,async()=>text,undefined,new Date(2025,0,28,12));
 assert.equal(late.recent,0);assert.equal(late.days,null);
});

test('rolling estimates match the next 28 days under a stable weekly schedule including weekends off',async()=>{
 const {buildCourse}=await api;
 const cards=[];
 const stamp=i=>new Date(Date.UTC(2023,7,28+i)).toISOString().slice(0,10);
 const term=i=>'plum'+String.fromCharCode(97+Math.floor(i/26),97+i%26);
 for(let i=0;i<364;i++){
  if(i%7<5)cards.push(card(term(i),'en','good',stamp(i)));
  if((i+1)%28!==0||i+28>=364)continue;
  const text=Array.from({length:20},(_,j)=>term(i+1+Math.floor(j/5)*7+j%5)).join(' ');
  const endpoint=new Date(2023,7,28+i,12);
  const c=await buildCourse([doc],'en',cards,[],98,async()=>text,undefined,endpoint);
  assert.equal(c.recent,20);assert.equal(c.activeDays,20);assert.equal(c.needed,20);
  assert.equal(c.days,28);
  assert.equal(Math.floor(c.days/7)*5,c.needed);
 }
});
