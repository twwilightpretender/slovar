import assert from 'node:assert/strict';
import {constructionAt,constructions,grammarCloze,rules} from '../src/core/reading-grammar.ts';

for(const [rule,{ru,en,example}] of Object.entries(rules)){
  const lang=['sofern','weder … noch','es geht um'].includes(rule)?'de':'fr';
  const hits=constructions(example,lang);
  assert.deepEqual(hits.map(h=>h.rule),[rule],example);
  assert.deepEqual(constructions(example,lang==='fr'?'de':'fr'),[]);
  const {start,quote,prompt,answer}=grammarCloze(example,hits[0]);
  assert.equal(quote,example.slice(start,start+quote.length));
  assert.equal(prompt.replace('___',answer.split('\n')[0]),example);
  assert.ok(answer.endsWith(ru+' '+example));
  assert.ok(grammarCloze(example,hits[0],true).answer.endsWith(en+' '+example));
}
const sentence='Il ne lit que les livres que tu lui conseilles.';
const source='📖 Introduction. '+sentence+' Ensuite vient une autre phrase.';
const hit=constructionAt(source,'fr',source.indexOf('que'));
assert.equal(hit.rule,'ne … que');
assert.deepEqual(hit.parts.map(p=>source.slice(p.start,p.end)),['ne','que']);
assert.equal(constructionAt(source,'fr',source.lastIndexOf('que')),undefined);
assert.equal(constructionAt(source,'fr',source.indexOf('lit')),undefined);
assert.deepEqual(constructionAt(source,'fr',source.indexOf('Il'),source.indexOf(' Ensuite')),hit);
const card=grammarCloze(source,hit);
assert.equal(card.quote,'ne lit que');
assert.equal(card.start,source.indexOf('ne lit'));
assert.equal(card.prompt,'Il ne lit ___ les livres que tu lui conseilles.');
assert.equal(card.answer.split('\n')[0],'que');
assert.ok(grammarCloze('x '.repeat(400)+sentence+' y'.repeat(400),constructions('x '.repeat(400)+sentence,'fr')[0]).prompt.length<=256);

for(const [lang,text,expected] of [
  ['fr','Il ne lit que ceux que tu choisis.',['ne','que']],
  ['fr','Il ne peut vraiment lire que les textes courts.',['ne','que']],
  ['fr','Je n’ai lu qu’un livre.',['n’','qu’']],
  ['fr',"Il n'y a qu'une réponse.",["n'","qu'"]],
  ['fr','Dans la mesure ou\u0300 elle le peut, elle lit.',['Dans la mesure ou\u0300']],
  ['fr','Pour autant qu’il soit libre, il viendra.',['Pour autant qu’']],
  ['de','Weder die erste\nAntwort noch die zweite stimmt.',['Weder','noch']],
  ['de','Es geht um Freiheit.',['Es geht um']],
  ['de','Es geht um die Wahrheit.',['Es geht um']],
  ['de','Wir gehen, sofern es nicht regnet.',['sofern']],
]){
  assert.deepEqual(constructions(text,lang).flatMap(hit=>hit.parts.map(p=>text.slice(p.start,p.end))),expected,text);
}
for(const text of [
  'Je ne crois pas qu’il vienne.',"Je ne crois pas qu'il vienne.",'Je ne vois pas que tu lis.',
  'Il ne lit plus que le soir.','Il ne sait que dire.','Je ne pense que tu aies raison.',
  'Je ne lis jamais le texte que tu proposes.', 'Il ne lit. Que les livres restent ici !',
  'Il ne lit, que les livres restent ici !','Il ne lit\n\nque des livres.',
  'Il ne lit que.', 'Il ne lit que tu veux.',
  'La mesure où il se trouve.', 'Dans la mesure ou le temps manque.', 'Pour autant, que dire ?',
])assert.deepEqual(constructions(text,'fr'),[],text);
for(const text of [
  'Es geht um acht Uhr los.', 'Es geht um die Ecke.', 'Es geht um den See herum.',
  'Es geht um.', 'Es geht uns um die Sache.', 'Das Wort „sofern“ fehlt.',
  'Weder Tee. Noch Kaffee?', 'Weder Tee noch.', 'Es gibt noch Tee.', 'Insofern ist alles gut.',
])assert.deepEqual(constructions(text,'de'),[],text);
const ambiguous='Je ne lis que des romans dans la mesure où je le peux.';
assert.equal(constructionAt(ambiguous,'fr',0,ambiguous.length),undefined);
assert.deepEqual(constructions(ambiguous,''),[]);
console.log('Reader grammar: six authored patterns, offsets, elision, near misses, cloze and localized reveal OK');
