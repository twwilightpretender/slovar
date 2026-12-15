import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const b=await rolldown({input:'fixture',plugins:[{
 name:'exam',resolveId(id){if(id==='fixture')return '\0fixture'},
 load(id){if(id==='\0fixture')return ['study','flashcards','exam'].map(n=>"export * from './src/core/"+n+".ts'").join(';')},
}]});
const {output}=await b.generate({format:'esm'});await b.close();
const m=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
const now=Date.now();
const ready=l=>m.lessonCards(l,now).map(c=>m.reviewCard(c,'good',now));
const fr=ready(m.lessons[0]),grammar=ready(m.lessons[5]);
assert.ok(m.examReady(fr,'forward'));
assert.ok(!m.examReady(fr,'reverse'));
assert.ok(!m.examReady(m.lessonCards(m.lessons[0],now),'forward'));
assert.ok(!m.examReady([],'forward'));
const before=structuredClone(fr);
const make=cards=>m.examQuestions(cards,'forward',()=>0.43);
const qs=make(fr);
assert.deepEqual(qs,make(fr));
assert.equal(qs.length,10);
assert.equal(new Set(qs.map(q=>q.card.id)).size,10);
for(const q of qs){
 assert.equal(q.options.length,4);
 assert.equal(new Set(q.options).size,4);
 assert.equal(q.options.filter(s=>m.examAnswer(q,s)==='correct').length,1);
 assert.equal(m.examAnswer(q,''),'different');
}
assert.deepEqual(fr,before);
const retry=m.examQuestions([qs[0].card],'forward',()=>0.5,fr);
assert.equal(retry.length,1);
assert.equal(retry[0].options.length,4);
assert.ok(retry[0].options.includes(qs[0].answer));
assert.ok(make(grammar).every(q=>q.options.length===0&&q.prompt.includes('___')));
const subj=make(grammar).find(q=>q.prompt==='je ___ (être)');
assert.ok(subj);assert.equal(m.examAnswer(subj,'suis'),'correct');
const accent=make([{...fr[0],front:'Le texte renvoie ___ ce concept.',back:'à'}])[0];
assert.equal(m.examAnswer(accent,'a'),'close');
const reverse=m.examQuestions(fr,'reverse',()=>0.6);
for(const q of reverse)assert.equal(q.answer,q.card.front);
const pair=make([{...fr[1],front:'un choix',back:'выбор\n\nUn exemple secret.'},fr[2]]);
assert.equal(pair.length,2);
assert.ok(pair.every(q=>!q.options.join('').includes('secret')));
const ambiguous=make([{...fr[0],back:'вопрос, тема'},{...fr[1],back:'тема'},{...fr[2],front:fr[0].front,back:'задача'},fr[3]]);
const multi=ambiguous.find(q=>q.card.id===fr[0].id);
assert.ok(!multi.options.includes('тема')&&!multi.options.includes('задача'));
const tagged=make([{...fr[0],back:'люди (мн. ч.)'},{...fr[1],back:'люди'},fr[3]]);
assert.ok(!tagged.find(q=>q.card.id===fr[0].id).options.includes('люди'));
console.log('PASS mini exams · eligibility, shuffled distinct questions, hidden examples, grammar, accents, ambiguity, no scheduling side effects');
