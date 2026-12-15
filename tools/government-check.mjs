import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {rolldown} from 'rolldown';
import {practicalSlot} from '../src/linguistics/valency.ts';
const bundle=await rolldown({input:'review',plugins:[{
 name:'review',resolveId(id){if(id==='review')return '\0review';},
 load(id){if(id==='\0review')return "export * from './src/core/study.ts';export * from './src/core/recall.ts';";}
}]});
const {output}=await bundle.generate({format:'esm'});await bundle.close();
const {lessons,grammarNote,lessonCards,clozeFor}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));

const targets={
 fr:{attendre:'le train',chercher:'un exemple',écouter:'la radio',aider:'à lire',penser:'de ce livre',expliquer:'à son élève',
  répondre:'au professeur',réfléchir:'à cette proposition',demander:'à Léa de venir','se souvenir':'de ce jour',participer:'au débat',
  dépendre:'du résultat',décider:'de rester',parler:'à Paul de ce livre'},
 de:{helfen:'dem Schüler',warten:'auf den Lehrer',denken:'an den Text',lesen:'den Brief',suchen:'den Schlüssel',verstehen:'den Satz',
  antworten:'auf seinen Brief',danken:'für den Hinweis',fragen:'nach dem Weg',bitten:'um einen Rat',teilnehmen:'an der Sitzung',
  zweifeln:'an dem Ergebnis','sich erinnern':'an den Abend'},
};
const answers={
 fr:'de à sur de à de à sur de à sur à de à à de de à de à de de à à',
 de:'ihm mich ihr ihn mir dich dir ihn ihr dich mir ihn auf auf an an von mit auf unter um um über von',
};
const sheet=[
 '# Управление во французском и немецком языках','',
 'Выборка для преподавателя. Языковая проверка ещё не проведена. В таблицах приведены формулировки из карточек, включая ответы и подсказки. Номер обозначает урок и позицию карточки в нём.','',
 'Проверьте, подходит ли предлог или падеж к значению глагола и естественно ли звучит пример. Для заданий с пропуском отметьте другие возможные ответы. Для каждой правки укажите номер, предложенный вариант и краткое обоснование.','',
];
for(const [lang,pairs] of Object.entries(targets)){
 const topics=lessons.filter(l=>l.language===lang);
 const cards=topics.flatMap(l=>lessonCards(l,0).map((card,i)=>({card,id:l.code+'/'+(i+1),kind:l.kind})));
 sheet.push(lang==='fr'?'## Français':'## Deutsch','','### Примеры к словарным карточкам','',
  '| № | Слово | Подсказка |','|---|---|---|');
 for(const [front,needle] of Object.entries(pairs)){
  const item=cards.find(({card})=>card.front===front);
  assert.ok(item,front);
  const {card,id}=item,note=grammarNote(card);
  for(const english of [false,true])assert.ok(grammarNote(card,english).includes(needle),front+' '+needle);
  sheet.push('| '+id+' | '+front+' | '+note+' |');
 }
 const drills=cards.filter(row=>row.kind==='government');
 assert.deepEqual(drills.map(({card})=>clozeFor(card).answer),answers[lang].split(' '));
 sheet.push('','### Задания с пропуском','','| № | Задание | Ответ | Пояснение |','|---|---|---|---|');
 for(const {card,id} of drills)sheet.push('| '+id+' | '+card.front+' | '+clozeFor(card).answer+' | '+grammarNote(card)+' |');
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
assert.doesNotMatch(pronouns('haïr'),/l’haïr/);
console.log('PASS 27 bilingual notes, 48 government answers, French object pronouns and classroom worksheet');
