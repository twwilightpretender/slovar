// Run from the repository root. Optional argument points at the extracted Readers archive.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {rolldown} from 'rolldown';

async function editionBuild(mode){
  const bundle=await rolldown({input:'fixture',transform:{define:{'import.meta.env':JSON.stringify({MODE:mode})}},plugins:[{
    name:'editions-test',
    resolveId(id){if(id==='fixture')return '\0fixture'},
    load(id){
      if(id==='\0fixture')return ['editions/index','core/practice-quote','core/study-pack','core/study-storage','core/flashcards']
        .map(path=>"export * from './src/"+path+".ts'").join(';');
    },
  }]});
  const {output}=await bundle.generate({format:'esm'});
  await bundle.close();
  return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
}
const m=await editionBuild('desktop');
const browser=await editionBuild('production');
assert.equal(browser.CARD_LIMIT,1000);
assert.equal(m.CARD_LIMIT,Infinity);

class Store extends Map {
  getItem(key){return this.get(key)??null}
  setItem(key,value){this.set(key,value)}
  removeItem(key){this.delete(key)}
}
const store=new Store();
const root=process.argv[2];
const firstHundred=m.editions.slice(0,100);
const additions=m.editions.slice(100);
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
// Pinned JSON object sequence from 0.8.0. No old translations, answers,
// quotations, metadata, deck titles or identifiers may move in this release.
assert.equal(digest(firstHundred),'732bc4fa8542d72ae04bfc747ddd01cb92b55cdb3a511f20a3323e7494116d2b');
assert.equal(m.editions.length,200);
assert.equal(new Set(m.editions.map(e=>e.id)).size,200);
assert.equal(new Set(m.editions.map(e=>e.text)).size,200);
assert.equal(new Set(m.editions.map(e=>e.title)).size,200);
for(const lang of ['en','fr','de'])assert.equal(m.editions.filter(e=>e.language===lang).length,lang==='de'?66:67);
for(const theme of ['Готика','Поэзия','Философия','Сказки','Детективы'])
  assert.equal(m.editions.filter(e=>e.theme===theme).length,14);
for(const theme of ['Город','Путешествия','Наука','Искусство','Мастерская']){
  const selected=additions.filter(e=>e.theme===theme);
  assert.equal(selected.length,20);
  assert.equal(new Set(selected.map(e=>e.language)).size,3);
}
assert.equal(new Set(additions.map(e=>e.question)).size,100);
assert.equal(new Set(additions.map(e=>e.translation)).size,100);
assert.equal(new Set(additions.flatMap(e=>e.lesson.cards.map(c=>e.language+' '+c.front.toLowerCase()))).size,1000);
for(const lang of ['en','fr','de'])for(const level of ['A1','A2','B1','B2','C1','C2'])
  assert.ok(additions.some(e=>e.language===lang&&e.level===level));

for(const {id,title,language,author,source,rights,text,lesson,question,answer,focus,level,theme,translation:parallel} of m.editions){
  assert.match(id,new RegExp('^'+language+'-(0[1-9]|[1-5][0-9]|6[0-7])$'));
  const historical=Number(id.slice(3))<=10;
  assert.ok(author && (historical?rights.includes('Общественное достояние') && source.startsWith('https://'):
    rights.includes('Platinum Readers')&&source==='Platinum Readers · '+id.toUpperCase()),id);
  assert.match(level,/^[A-C][12]$/);
  assert.ok(theme&&theme.trim()===theme,id);
  assert.match(parallel,/[а-яё]/iu,id);
  assert.deepEqual(parallel.split('\n').map(Boolean),text.split('\n').map(Boolean),id);
  for(const field of [title,text,parallel,question,answer,focus]){
    assert.equal(field.trim(),field,id);
    assert.equal(field.normalize('NFC'),field,id);
    assert.doesNotMatch(field,/\r|\t|\uFFFD| {2}/u,id);
  }
  assert.doesNotMatch(title,/[<>:"\/\\|?*]|[. ]$/u,id);
  assert.match(question,/\?$/u,id);
  assert.match(answer,/[.?!»]$/u,id);
  assert.ok(text.trim() && text===text.normalize('NFC') && question && answer && focus,id);
  assert.doesNotMatch(text,/\[Illustration\]|Gutenberg|\*\*\*|<\/?[a-z]+>|\uFFFD/iu);
  assert.equal(lesson.title,title);
  assert.equal(lesson.cards.length,10);
  assert.equal(new Set(lesson.cards.map(c=>c.front)).size,10);
  assert.ok(lesson.cards.some(c=>c.front===focus),id);
  for(const card of lesson.cards){
    const [translation,quote,extra]=card.back.split('\n\n');
    assert.equal(extra,undefined);
    assert.equal(translation.trim(),translation,id);
    assert.equal(card.front.trim(),card.front,id);
    assert.equal(card.back,card.back.normalize('NFC'),id);
    assert.equal(card.language,language);
    assert.match(translation,/[а-яё]/iu);
    assert.ok(quote.includes(card.front) && text.includes(quote),id+' / '+card.front);
    assert.equal((quote.match(/[“”„]/g)??[]).length%2,0,id+' / '+card.front);
  }
  let raw=JSON.stringify({format:'platinum-lesson',version:1,...lesson});
  if(root){
    const base=join(root,language.toUpperCase(),id+' '+title);
    assert.equal(readFileSync(base+'.txt','utf8'),text);
    assert.equal(readFileSync(join(root,'RU',id+' '+title+'.txt'),'utf8'),parallel);
    raw=readFileSync(base+'.json','utf8');
  }
  assert.deepEqual(m.parseLesson(raw),lesson);
  assert.deepEqual(browser.parseLesson(raw),lesson);
  const plan=m.planLesson(store,m.parseLesson(raw));
  assert.equal(plan.added,10);
  plan.apply();
}

const cards=m.readStudy(store);
assert.equal(cards.length,2000);
assert.equal(new Set(cards.map(c=>JSON.stringify([c.front,c.back]))).size,2000);
assert.equal(new Set(cards.map(c=>c.id)).size,2000);
const bytes=Buffer.byteLength(store.getItem(m.CARD_KEY));
assert.ok(bytes<=m.CARD_BYTES);
for(const {lesson} of m.editions){
  assert.deepEqual(m.parseLesson(m.exportLesson(cards,lesson.title)),lesson);
}
for(const c of cards){
  const gap=m.quoteGap(c);
  assert.ok(gap&&gap.prompt.includes('___')&&gap.original.includes(gap.answer),c.deck+' / '+c.front);
  assert.equal(m.checkQuote(c.front,gap.answer),'correct',c.deck+' / '+c.front);
}

const first=cards[0];
m.updateStudy(store,first.id,m.reviewCard(first,'good',Date.now()),first);
const reviewed=m.readStudy(store);
assert.equal(reviewed.find(c=>c.id===first.id).reviews,1);
for(const {lesson} of m.editions){
  const again=m.planLesson(store,lesson);
  assert.equal(again.added,0);
  assert.equal(again.skipped,10);
  again.apply();
}
assert.deepEqual(m.readStudy(store),reviewed);
const restored=new Store();
const backup=m.planStudyImport(restored,m.exportStudy(store));
assert.equal(backup.added,2000);
backup.apply();
assert.deepEqual(m.readStudy(restored),reviewed);
console.log('Readers OK · 200 texts · 2000 cards · '+bytes+'/'+m.CARD_BYTES+' bytes · 200 exports · repeat import and backup restored.');

// Reconstruct the prior release without shipping a second full catalogue.
// These digests come directly from 0.4.2 (6a8199c), in the original lesson order.
assert.equal(digest(firstHundred.map(e=>[e.id,e.title,e.source,e.text])),
  '38ba743bdb57ce737bc2e67e9d6991f844b165316d87e9f04017d7cc6491e639');
const revisions=JSON.parse(readFileSync('src/editions/revisions-043.json','utf8'));
const legacy=structuredClone(firstHundred.map(e=>e.lesson));
for(const {title,language,front,quote,previous,current} of revisions){
  const lesson=legacy.find(l=>l.title===title);
  const old=lesson.cards.find(c=>c.front===front&&c.language===language);
  assert.equal(old.back,current+'\n\n'+quote);
  old.back=previous+'\n\n'+quote;
}
assert.equal(digest(legacy),'d2cdfa5dd0969e5cc07936347acc94bd17430bd6f0c6d8b825ed84e22e56e4b6');
// The browser uses its own quota. Preserve the 100-lesson upgrade test
// there and import every additional lesson into another browser profile.
const webStore=new Store();
for(const e of additions){
  const imported=browser.planLesson(webStore,e.lesson);
  assert.equal(imported.added,10);
  imported.apply();
}
assert.equal(browser.readStudy(webStore).length,1000);
const upgraded=new Store();
for(const lesson of legacy){
  const imported=browser.planLesson(upgraded,lesson);
  assert.equal(imported.added,10);
  imported.apply();
  assert.equal(m.planLesson(store,lesson).added,0);
}
const oldCard=m.readStudy(upgraded).find(c=>c.deck===revisions[0].title&&c.front===revisions[0].front);
m.updateStudy(upgraded,oldCard.id,m.reviewCard(oldCard,'easy',Date.now()),oldCard);
const intact=[...upgraded];
for(const {lesson} of firstHundred){
  const plan=browser.planLesson(upgraded,lesson);
  assert.equal(plan.added,0,lesson.title);
  assert.equal(plan.skipped,10);
  plan.apply();
}
assert.deepEqual([...upgraded],intact);
assert.equal(m.readStudy(upgraded).find(c=>c.id===oldCard.id).reviews,1);

// A personal edit and another deck with the same expressions stay independent.
const example=legacy.find(p=>p.title===revisions[0].title);
const amended=m.editions.find(e=>e.title===example.title).lesson;
const unrelated=new Store();
m.planLesson(unrelated,example).apply();
const edited=structuredClone(amended);
edited.cards.find(c=>c.front===oldCard.front).back+=' (my own note)';
assert.equal(m.planLesson(unrelated,edited).added,1);
const title='My other lesson';
m.planLesson(unrelated,{...example,title}).apply();
assert.equal(m.planLesson(unrelated,{...amended,title}).added,revisions.filter(r=>r.title===example.title).length);
console.log('PASS 2000 cloze answers, exact 0.4.2 lessons, '+revisions.length+
  ' revised glosses, imports in both directions, unchanged FSRS and distinct edits');

// Preserve the 0.8.1 source fingerprints used by the shelf and automatic
// sync. Recreate all 100 additional lesson exports, not just revised cards.
assert.equal(digest(additions.map(e=>[e.id,e.title,e.source,e.text])),
  'feecf8b831db9e66e6610a6d015528845c45fa9ab1cb5217ee83c205874d1cea');
const additionalChanges=JSON.parse(readFileSync('src/editions/revisions-09.json','utf8'));
const previousLessons=structuredClone(additions.map(e=>e.lesson));
for(const {title,language,front,quote,previous,current} of additionalChanges){
  const lesson=previousLessons.find(l=>l.title===title);
  const old=lesson.cards.find(c=>c.front===front&&c.language===language);
  assert.notEqual(current,previous);
  assert.equal(old.back,current+'\n\n'+quote);
  old.back=previous+'\n\n'+quote;
}
assert.equal(digest(previousLessons),'29d960425fce35a58df0bb6d6dcdff876a924cafe73358d8d821e12f29d1c44f');
const affected=new Set(additionalChanges.map(c=>c.title));
const priorProfile=new Store();
for(const lesson of previousLessons.filter(l=>affected.has(l.title))){
  assert.equal(m.planLesson(store,lesson).added,0);
  browser.planLesson(priorProfile,lesson).apply();
}
const upgradedCard=m.readStudy(priorProfile).find(c=>c.deck===additionalChanges[0].title&&c.front===additionalChanges[0].front);
const grade=m.reviewCard(upgradedCard,'good',Date.now());
m.updateStudy(priorProfile,upgradedCard.id,grade,upgradedCard);
const beforeUpgrade=[...priorProfile];
for(const {lesson} of additions.filter(e=>affected.has(e.title))){
  const plan=browser.planLesson(priorProfile,lesson);
  assert.equal(plan.added,0,lesson.title);
  assert.equal(plan.skipped,10);
  plan.apply();
}
assert.deepEqual([...priorProfile],beforeUpgrade);
const personal=structuredClone(additions.find(e=>e.title===upgradedCard.deck).lesson);
personal.cards.find(c=>c.front===upgradedCard.front).back+=' (личная помета)';
const unique=browser.planLesson(priorProfile,personal);
assert.equal(unique.added,1);
unique.apply();
const saved=m.readStudy(priorProfile);
assert.equal(saved.find(c=>c.id===upgradedCard.id).reviews,1);
assert.ok(saved.some(c=>c.back.endsWith('(личная помета)')));
console.log('PASS exact 0.8.1 originals and lesson exports, '+additionalChanges.length+
  ' revised glosses, prior reviews and personal notes preserved');
