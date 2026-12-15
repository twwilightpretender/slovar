import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
const b=await rolldown({input:'recall-test',plugins:[{
 name:'recall-test',resolveId(id){if(id==='recall-test')return '\0recall-test'},
 load(id){if(id==='\0recall-test')return "export * from './src/core/study.ts';export * from './src/core/recall.ts';"},
}]});
const {output}=await b.generate({format:'esm'});await b.close();
const {checkAnswer,clozeFor,grammarNote,lessons,lessonCards}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
assert.equal(checkAnswer('  L’idée  ',"l'idée"),'correct');
assert.equal(checkAnswer('l’idee','l’idée'),'close');
assert.equal(checkAnswer('λόγω','λόγῳ'),'close');
assert.equal(checkAnswer('учить','учить, узнавать'),'correct');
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
assert.match(grammarNote(find('helfen')),/Dativ/);
assert.match(grammarNote(find('attendre')),/прям/);
assert.equal(clozeFor({...find('die Frage'),front:'die Frage stellen',sourceId:'user'}),null);
console.log('PASS recall grading, articles, government and cloze for 350 morphology exercises');
