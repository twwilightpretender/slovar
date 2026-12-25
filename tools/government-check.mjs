import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {rolldown} from 'rolldown';
import {gunzipSync} from 'node:zlib';
import {predicate,practicalSlot} from '../src/linguistics/valency.ts';
const bundle=await rolldown({input:'review',plugins:[{
 name:'review',resolveId(id){if(id==='review')return '\0review';},
 load(id){if(id==='\0review')return "export * from './src/core/study.ts';export * from './src/core/recall.ts';";}
}]});
const {output}=await bundle.generate({format:'esm'});await bundle.close();
const {lessons,grammarNote,lessonCards,clozeFor}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));

const targets={
 fr:{attendre:'le train',chercher:'un exemple',écouter:'la radio',aider:'Elle l’aide à lire.',penser:'de ce livre',expliquer:'à son élève',
  répondre:'au professeur',réfléchir:'à cette proposition',demander:'à Léa de venir','se souvenir':'de ce jour',participer:'au débat',
  dépendre:'du résultat',décider:'de rester',parler:'à Paul de ce livre',
  'se rappeler':'Je me le rappelle.',téléphoner:'Je lui téléphone.',appeler:'Je l’appelle.',écrire:'Elle lui écrit.',
  apprendre:'Elle apprend à son fils à nager.',réussir:'Il réussit à ouvrir la porte.',essayer:'Il essaie de lire.',
  accepter:'Elle accepte de nous aider.',refuser:'Il refuse de partir.',plaire:'Ces livres plaisent à Léa.',
  permettre:'Ce billet me permet de voyager.'},
 de:{helfen:'dem Schüler',warten:'auf den Lehrer',denken:'an den Text',lesen:'den Brief',suchen:'den Schlüssel',verstehen:'den Satz',
  antworten:'auf seinen Brief',danken:'für den Hinweis',fragen:'nach dem Weg',bitten:'um einen Rat',teilnehmen:'an der Sitzung',
  zweifeln:'an dem Ergebnis','sich erinnern':'an den Abend',
  folgen:'Ich folge dem Lehrer.',zuhören:'Ich höre der Lehrerin zu.',überzeugen:'Sie überzeugt mich von ihrer Idee.',
  anrufen:'Ich rufe ihn an.',erklären:'Sie erklärt dem Kind den Satz.',gefallen:'Die Bücher gefallen ihm.',
  gehören:'Es gehört ihm.',zustimmen:'Ich stimme ihr zu.',widersprechen:'Er widerspricht ihm.',
  erreichen:'Ich erreiche den Arzt telefonisch.',glauben:'Ich glaube an dich.',rechnen:'mit einer Verspätung'},
};
const answers={
 fr:'de à sur de à de à sur de à sur à de à à de de à de à de de à à',
 de:'ihm mich ihr ihn mir dich dir ihn ihr dich mir ihn auf auf an an von mit auf unter um um über von',
};
const sheet=[
 '# Управление во французском и немецком языках','',
 'Версия 0.8.1. При редакторской сверке проверены 50 подсказок к словам и 48 заданий с пропусками. Независимая проверка преподавателем остаётся открытой. Номер обозначает урок и позицию карточки в нём.','',
 'Проверьте, подходит ли предлог или падеж к значению глагола и естественно ли звучит пример. Для заданий с пропуском отметьте другие возможные ответы. Для каждой правки укажите номер, предложенный вариант и краткое обоснование.','',
];
for(const [lang,pairs] of Object.entries(targets)){
 assert.equal(Object.keys(pairs).length,25);
 const topics=lessons.filter(l=>l.language===lang);
 const cards=topics.flatMap(l=>lessonCards(l,0).map((card,i)=>({card,id:l.code+'/'+(i+1),kind:l.kind})));
 sheet.push(lang==='fr'?'## Français':'## Deutsch','','### Примеры к словарным карточкам','',
  '| № | Слово | Подсказка |','|---|---|---|');
 for(const [front,needle] of Object.entries(pairs)){
  const item=cards.find(({card})=>card.front===front);
  assert.ok(item,front);
  const {card,id}=item,note=grammarNote(card);
  for(const english of [false,true]){
   const explanation=grammarNote(card,english);
   assert.ok(explanation.includes(needle),front+' '+needle);
   if(english)assert.doesNotMatch(explanation,/\p{Script=Cyrillic}/u,front);
   assert.equal(grammarNote({...card,back:'личная запись'},english),'',front);
  }
  sheet.push('| '+id+' | '+front+' | '+note+' |');
 }
 const drills=cards.filter(row=>row.kind==='government');
 assert.deepEqual(drills.map(({card})=>clozeFor(card).answer),answers[lang].split(' '));
 sheet.push('','### Задания с пропуском','','| № | Задание | Готовое предложение | Пояснение |','|---|---|---|---|');
 for(const {card,id} of drills){
  const {prompt,answer,hint}=clozeFor(card);
  assert.equal(card.front,prompt+' · '+hint,id);
  const completed=prompt.replace('___',answer);
  sheet.push('| '+id+' | '+card.front+' | '+completed+' | '+grammarNote(card)+' |');
 }
 sheet.push('');
}
sheet.push('## Лист замечаний','','Преподаватель ___________________  Дата _________________','',
 '| № | Принять / изменить / обсудить | Предложенная правка или ещё один ответ | Обоснование |',
 '|---|---|---|---|',...Array(8).fill('| | | | |'),'');
const target='docs/government-review.ru.md';
if(process.argv.includes('--write'))await writeFile(target,sheet.join('\n'));
assert.equal(await readFile(target,'utf8'),sheet.join('\n'),'Teacher worksheet out of date. Regenerate with --write.');
const pronouns=head=>practicalSlot({role:'Obj',forms:['cla']},head,true).choices[0][0];
assert.equal(pronouns('écouter'),'l’écouter / les écouter');
assert.equal(pronouns('attendre'),'l’attendre / les attendre');
assert.equal(pronouns('chercher'),'le / la / les chercher');
assert.equal(pronouns('haïr'),'le / la / les haïr');
assert.equal(pronouns('habiller'),'l’habiller / les habiller');
assert.equal(pronouns('héberger'),'le / la / l’ / les'); // no evidence supplied
const evidence=JSON.parse(await readFile('public/fr/elision.json','utf8'));
for(const [head,marker,expected] of [
 ['héberger','hm','l’héberger / les héberger'],['hacher','pel','le / la / les hacher']
]){
 assert.equal(evidence[head],marker);
 assert.equal(practicalSlot({role:'Obj',forms:['cla']},head,true,evidence[head]==='hm').choices[0][0],expected);
}
// Exercise the actual lexical data used by the local grammar panel. These
// tests also cover the straight apostrophe spelling in the Lefff package.
const frames=JSON.parse(gunzipSync(await readFile('public/fr/lefff-frames.gz'))).records;
function patterns(lemma,form){
 return frames['v:'+lemma].map(predicate).flatMap(({slots,head})=>slots
  .filter(slot=>slot.forms.includes(form))
  .flatMap(slot=>practicalSlot({...slot,forms:[form]},head,true).choices.map(([example])=>example)));
}
for(const [lemma,form,expected] of [
 ['souvenir','en','s’en souvenir'],['rappeler','cla','se le / se la / se les rappeler'],
 ['attendre','y','s’y attendre'],['aider','seréc','s’aider']
]){
 const found=patterns(lemma,form);
 assert.ok(found.includes(expected),lemma+' · '+found.join(', '));
}
for(const [head,form,expected] of [
 ['s’habiller','seréfl','s’habiller'],['se parler','seréc','se parler'],
 ['se souvenir','clg','s’en souvenir'],['se demander','cld','lui / leur'],
 ['s’imaginer','cla','se l’imaginer / se les imaginer'],['s’appeler','seréfl','s’appeler'],
 ['parler','cld','lui / leur parler'],
 ['haïr','seréc','se haïr'],['laver','serefl','se laver']
]){
 assert.equal(practicalSlot({role:'Obj',forms:[form]},head,true).choices[0][0],expected);
}
// Scan every pronominal head in the bundled verb data for the original
// ordering bug, including repetitions of the reflexive marker.
let checked=0;
for(const [key,rows] of Object.entries(frames)){
 if(!key.startsWith('v:'))continue;
 for(const {head,slots} of rows.map(predicate)){
  if(!/^(?:se +|s['’])(?=\p{L})/iu.test(head))continue;
  for(const slot of slots){
   const forms=slot.forms.filter(form=>['cll','y','en','clg','seréfl','seréc','serefl','cla','cld'].includes(form));
   if(!forms.length)continue;
   const {choices}=practicalSlot({...slot,forms},head,true);
   assert.ok(choices.length,head);
   for(const [example] of choices){
    checked++;
    assert.doesNotMatch(example,/\b(?:lui|leur|les|le|la|en|y|se) (?:se |s['’])/iu,head);
   }
  }
 }
}
assert.ok(checked>0);
console.log('PASS 50 bilingual notes, 48 government answers, '+checked+' French pronominal patterns and classroom worksheet');
