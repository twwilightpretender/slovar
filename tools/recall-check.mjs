import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
import {englishNotes} from '../src/core/lexicon/english-notes.ts';
const b=await rolldown({input:'recall-test',plugins:[{
 name:'recall-test',resolveId(id){if(id==='recall-test')return '\0recall-test'},
 load(id){if(id==='\0recall-test')return "export * from './src/core/study.ts';export * from './src/core/recall.ts';"},
}]});
const {output}=await b.generate({format:'esm'});await b.close();
const {checkAnswer,checkDictation,clozeFor,grammarNote,lessons,lessonCards,dueBatch}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
assert.equal(checkDictation('пора','Пора, пора домой!'),'different');
assert.equal(checkDictation('  Пора пора домой  ','«Пора, пора домой!»'),'correct');
assert.equal(checkDictation("l'idee", 'L’idée…'),'close');
assert.equal(checkDictation("what's up?", '“What’s up?”'),'correct');
assert.equal(checkDictation('twenty one','twenty-one'),'correct');
assert.equal(checkDictation('2.5','2,5'),'correct');
assert.equal(checkDictation('2 5','2,5'),'different');
assert.equal(checkDictation('!?','…'),'different');
assert.equal(checkAnswer('  L’idée  ',"l'idée"),'correct');
assert.equal(checkAnswer('l’idee','l’idée'),'close');
assert.equal(checkAnswer('λόγω','λόγῳ'),'close');
assert.equal(checkAnswer('учить','учить, узнавать'),'correct');
assert.equal(checkAnswer('отпуск','каникулы, отпуск (мн. ч.)'),'correct');
assert.equal(checkAnswer('родители','родители (мн. ч.)'),'correct');
assert.equal(checkAnswer('сущность','бензин, сущность (ж. р.)'),'correct');
assert.equal(checkAnswer('рука','рука (от плеча)'),'correct');
assert.equal(checkAnswer('только','только, лишь\n\nIl ne lit que ce texte.'),'correct');
assert.equal(checkAnswer('только','только\nчасть ответа'),'different');
assert.equal(checkAnswer('der Mund','die Mund'),'different');
assert.equal(checkAnswer('Mund','der Mund'),'different');
assert.equal(checkAnswer('ou','où'),'close');
assert.equal(checkAnswer('','ἡ ἀλήθεια'),'different');
assert.equal(checkAnswer('suis','je suis','je ___ (être)'),'correct');
assert.equal(checkAnswer('ἔλαβεν','ἔλαβε','λαμβάνω → Aoristus · ind. 3 sg. · (ν)'),'correct');
assert.equal(checkAnswer('πολίτης','πόλις'),'different');
const all=lessons.flatMap(l=>lessonCards(l,0)),find=front=>all.find(c=>c.front===front);
for(const c of lessons.filter(l=>l.grammar).flatMap(l=>lessonCards(l,0))){
 const gap=clozeFor(c);
 assert.ok(gap?.prompt.includes('___') && gap.answer && gap.hint,c.front);
 assert.ok(grammarNote(c)&&grammarNote(c,true),c.front);
}
assert.equal(clozeFor(find('ich ___ (sein)')).answer,'bin');
assert.equal(clozeFor(find('die Frage')).answer,'die');
assert.equal(clozeFor(find('un exemple')).answer,'un');
for(const front of ['die Eltern','die Daten','les gens','les vacances']){
 assert.equal(clozeFor(find(front)).answer,front.split(' ')[0]);
 assert.match(grammarNote(find(front)),/Множественное/);
 assert.match(grammarNote(find(front),true),/Plural/);
}
assert.match(grammarNote(find('l’essence')),/Женский/);
assert.match(grammarNote(find('l’ail')),/Мужской/);
assert.match(grammarNote(find('helfen')),/Dativ/);
assert.match(grammarNote(find('attendre')),/прям/);
const english=lessons.filter(l=>l.language==='en'&&!l.grammar).flatMap(l=>lessonCards(l,0));
const en=front=>english.find(c=>c.front===front);
for(const front of Object.keys(englishNotes)){
 const card=en(front);
 assert.ok(card&&grammarNote(card)&&grammarNote(card,true),front);
}
assert.match(grammarNote(en('to rely')),/rely on/i);
assert.match(grammarNote(en('to distinguish')),/distinguish A from B/i);
assert.match(grammarNote(en('valid')),/вывод/);
assert.match(grammarNote(en('sound'),true),/true premises/);
assert.equal(grammarNote({...en('to rely'),back:'произвольная правка'}),'');
assert.equal(clozeFor({...find('die Frage'),front:'die Frage stellen',sourceId:'user'}),null);
// The first ten sets have always been editable. A slot alone cannot guarantee
// that a learner still has the question and answer the drill was written for.
const edited={...find('ich ___ (sein)'),front:'die Bücher',back:'книги'};
assert.equal(grammarNote(edited),'');
assert.equal(clozeFor(edited),null);
assert.deepEqual(dueBatch([edited],0,5,5,'reverse'),[edited]);
assert.equal(clozeFor({...find('die Frage'),front:'die Bücher'}),null);
assert.equal(grammarNote({...find('die Frage'),sourceId:'slovar:manual:en'}),'');
assert.equal(clozeFor({...find('die Frage'),deck:'С урока'}).answer,'die');
assert.equal(lessons.filter(l=>l.kind).flatMap(l=>l.items).length,192);
for(const lesson of lessons.filter(l=>l.kind)){
 for(const card of lessonCards(lesson,0)){
  const gap=clozeFor(card);
  assert.ok(!gap.prompt.includes(' · ')&&gap.hint&&gap.prompt.includes('___'));
  assert.equal(checkAnswer(gap.answer,card.back,card.front),'correct');
  assert.ok(grammarNote(card).includes('«'));
 }
}
console.log('PASS recall grading, articles, government, 350 morphology exercises and 192 contextual drills');
