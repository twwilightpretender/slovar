'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const api=(async()=>{
 const {rolldown}=await import('rolldown');
 // Only fixture I/O is substituted. Run the actual tokenizer, form lookup,
 // reader context slicing, scheduling-independent card parsing and search.
 const bundle=await rolldown({cwd:path.resolve(__dirname,'../..'),input:'test-tutor',plugins:[{
  name:'tutor',resolveId(id){
   if(id==='test-tutor'||id==='./tutor-books')return '\0'+id;
  },
  load(id){
   if(id==='\0test-tutor')return `
    export * from './src/core/tutor-exercises.ts';
    export * from './src/ui/tutor-examples.ts';
    export {fixtures} from './tutor-books';
   `;
   if(id==='\0./tutor-books')return `
    let shelf=[];
    export function fixtures(rows){shelf=rows}
    export async function listBooks(){return shelf}
    export async function readText(d){return d.load?d.load():d.text}
   `;
  }
 }]});
 const {output}=await bundle.generate({format:'esm'});await bundle.close();
 return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
})();
const item=(word,example='',key=word.toLowerCase(),back='')=>({word,key,example,back});
const card=(front,back,extra={})=>({id:'12345678-1000-4000-8000-012345678901',front,back,heading:front,
 sourceId:'slovar:manual:en',sourceName:'Book',deck:'Words',createdAt:1,interval:0,reviews:0,due:1,...extra});
const book=(id,text,lang='en')=>({id,title:'Book '+id,lang,docs:[{id:'doc-'+id,text}]});

test('cards retain the actual printed form without putting the answer in a cloze',async()=>{
 const {cardWord,makeExercise,checkExercise}=await api;
 const a=cardWord(card('write','писать\n\nHe wrote a book.'),'en');
 assert.deepEqual(a,item('wrote','He wrote a book.','write','писать'));
 const q=makeExercise(a,[],'en');
 assert.equal(q.kind,'cloze');
 assert.equal(q.prompt,'He ___ a book.');
 assert.equal(checkExercise(q,'  WROTE '),true);
 assert.equal(checkExercise(q,'write'),false);
 const b=cardWord(card('A ___ sat on a book.','cat',{sourceId:'slovar:reader:en:legacy',heading:'cat'}),'en');
 assert.equal(makeExercise(b,[],'en').prompt,'A ___ sat on a book.');
 const gloss=cardWord(card('une fenêtre','окно',{sourceId:'slovar:manual:fr'}),'fr');
 assert.equal(gloss.key,'fenêtre');
 assert.equal(makeExercise(gloss,[],'fr').kind,'reverse');
});

test('check words exactly, tolerate typography and NFC, reject missing accents, partial words and alternative answers',async()=>{
 const {makeExercise,checkExercise}=await api;
 const a=item('Été','Été ou été, la fête se prépare.');
 const q=makeExercise(a,[],'fr');
 assert.equal(q.prompt,'___ ou ___, la fête se prépare.');
 assert.equal(checkExercise(q,'e\u0301te\u0301'),true);
 for(const wrong of ['','   ','ete','ét','été ou été'])assert.equal(checkExercise(q,wrong),false);
 const literal=makeExercise(item("l'été","Sous l’été doré."),[],'fr');
 assert.equal(literal.prompt,'Sous ___ doré.');
 assert.equal(checkExercise(literal,'L’ETÉ'),false);
 assert.equal(checkExercise(literal,'L’ÉTÉ'),true);
 assert.equal(makeExercise(item('art','A cart full of tools.'),[],'en').kind,'spelling');
 assert.equal(makeExercise(item('tree','Trees grow by this tree.'),[],'en').kind,'spelling');
 assert.equal(makeExercise(item('a+b','Use a+b carefully.'),[],'en').prompt,'Use ___ carefully.');
});

test('multiple choice avoids repeated forms, shared translations and visible answers, retries change format, exams ignore hints',async()=>{
 const {makeExercise,checkExercise}=await api;
 const a=item('child','The child looked up.','child','ребёнок');
 const pool=[a,item('children','','child'),item('looked'),item('Kid','','kid','малыш, ребёнок'),
  item('bird'),item('BIRD'),item('fox')];
 const copy=structuredClone(pool);
 const q=makeExercise(a,pool,'en');
 assert.equal(q.kind,'choice');
 assert.deepEqual(q.options.map(s=>s.toLowerCase()).sort(),['bird','child','fox']);
 assert.equal(q.options.filter(value=>checkExercise(q,value)).length,1);
 assert.equal(makeExercise(a,pool,'en',0,false,1).kind,'cloze');
 assert.equal(makeExercise(a,pool,'en',1,false,1).kind,'choice');
 const assisted=makeExercise(a,pool,'en',2,false,1);
 assert.equal(assisted.kind,'spelling');
 assert.equal(assisted.prompt.includes(a.word),false);
 assert.equal(assisted.hint,'chi••');
 const exam=makeExercise(a,pool,'en',22,true,1);
 assert.equal(exam.kind,'cloze');assert.equal(exam.hint,'•••••');
 assert.deepEqual(pool,copy);
});

test('spelling fallback never echoes an unmasked word from a definition or prompt',async()=>{
 const {makeExercise}=await api;
 for(const word of ['light','book','É','Haus','two words']){
  const q=makeExercise(item(word,'',word.toLowerCase(),'Definition of '+word),[],'en',55);
  assert.equal(q.kind,'spelling');
  assert.ok(q.hint.includes('•'));
  if(word.length>1)assert.ok(!q.prompt.includes(word));
 }
 assert.equal(makeExercise(item('theory','','theory','A theory of gravity'),[],'en').kind,'spelling');
});

test('search respects book identity, language, original UTF-16 offsets and one result per book',async()=>{
 const {fixtures,findExamples}=await api;
 const token='lanterns';
 const source='🌸 Behind the house we saw two '+token+'.';
 const d=book('a',source);
 d.docs.push({text:'A lantern by the window.',id:'another-page'});
 fixtures([book('ignored','One lantern glowed.'),book('wrong','One lantern shone.','fr'),
  book('duplicate','The lantern appeared.'),book('partial','A lanternfish in the water.'),
  d,book('b','We brought a lantern.'),book('c','A distant lantern shone.',''),book('e','We brought a lantern.')]);
 const rows=await findExamples(item('lantern','The lantern appeared.'),'en','ignored');
 assert.equal(rows.length,3);
 assert.deepEqual(rows.map(r=>r.title),['Book a','Book b','Book c']);
 assert.equal(rows[0].docId,'another-page');
 d.docs.pop();
 fixtures([d]);
 const [r]=await findExamples(item('lantern'),'en');
 assert.equal(r.offset,source.indexOf(token));
 assert.equal(source.slice(r.offset,r.offset+r.length),token);
 assert.equal(r.before+r.match+r.after,source);
});

test('French elisions, German families, multiword cards, unknown languages and damaged books',async()=>{
 const {fixtures,findExamples}=await api;
 fixtures([{...book('broken','', 'fr'),docs:[{load(){throw Error('offline')}}]},
  book('fr','Je rêve de l’ami fidèle.','fr'),book('de','Zwei Häuser stehen am Fluss.','de'),
  book('en','They took a long   walk.'),
  book('unknown','Süße Häuser auf dem Hügel.','')]);
 assert.equal((await findExamples(item('ami'),'fr'))[0].match,'l’ami');
 const de=await findExamples(item('Haus'),'de');
 assert.deepEqual(de.map(r=>r.match),['Häuser']);
 assert.equal((await findExamples(item('long walk'),'en'))[0].match,'long   walk');
 assert.deepEqual(await findExamples(item('house'),'en'),[]);
});

test('sampling finds text near the end, never matches a truncated OCR token and aborts pending I/O',async()=>{
 const {fixtures,findExamples}=await api;
 const text='a'.repeat(119996)+'bookstore '+'x'.repeat(800000)+' A book at the very end.';
 fixtures([book('long',text)]);
 const [r]=await findExamples(item('book'),'en');
 assert.equal(r.offset,text.lastIndexOf('book'));
 const controller=new AbortController();
 fixtures([{...book('pending',''),docs:[{load(){controller.abort();return new Promise(()=>{});}}]}]);
 assert.deepEqual(await findExamples(item('book'),'en','',controller.signal),[]);
 assert.deepEqual(await findExamples(item('book'),'en','',controller.signal),[]);
});

test('a linked flashcard excludes every chapter of its own work even outside a selected course',async()=>{
 const {cardWord,fixtures,findExamples}=await api;
 const a=cardWord(card('window','окно',{sourceId:'slovar:reader:en:legacy'}),'en');
 assert.equal(a.docId,'legacy');
 const original=book('original','A painted window appeared.');
 original.docs.push({text:'The bedroom window is shut.',id:'legacy'});
 fixtures([original,book('other','A high window looked onto the park.')]);
 const rows=await findExamples(a,'en');
 assert.deepEqual(rows.map(x=>x.title),['Book other']);
});
