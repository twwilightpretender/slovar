// Run from the repository root. Optional argument points at the extracted Readers archive.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {rolldown} from 'rolldown';

const bundle=await rolldown({input:'fixture',plugins:[{
  name:'editions-test',
  resolveId(id){if(id==='fixture')return '\0fixture'},
  load(id){
    if(id==='\0fixture')return ['editions/index','core/practice-quote','core/study-pack','core/study-storage','core/flashcards']
      .map(path=>"export * from './src/"+path+".ts'").join(';');
  },
}]});
const {output}=await bundle.generate({format:'esm'});
await bundle.close();
const m=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));

class Store extends Map {
  getItem(key){return this.get(key)??null}
  setItem(key,value){this.set(key,value)}
  removeItem(key){this.delete(key)}
}
const store=new Store();
const root=process.argv[2];
assert.equal(m.editions.length,100);
assert.equal(new Set(m.editions.map(e=>e.id)).size,100);
assert.equal(new Set(m.editions.map(e=>e.text)).size,100);
assert.equal(new Set(m.editions.map(e=>e.title)).size,100);
for(const lang of ['en','fr','de'])assert.equal(m.editions.filter(e=>e.language===lang).length,lang==='en'?34:33);
for(const theme of ['Готика','Поэзия','Философия','Сказки','Детективы'])
  assert.equal(m.editions.filter(e=>e.theme===theme).length,14);
for(const lang of ['en','fr','de'])for(const level of ['A1','A2','B1','B2','C1','C2'])
  assert.ok(m.editions.some(e=>e.language===lang&&e.level===level));

for(const {id,title,language,author,source,rights,text,lesson,question,answer,focus,level,theme,translation:parallel} of m.editions){
  assert.match(id,new RegExp('^'+language+'-(0[1-9]|[123][0-9])$'));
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
  const plan=m.planLesson(store,m.parseLesson(raw));
  assert.equal(plan.added,10);
  plan.apply();
}

const cards=m.readStudy(store);
assert.equal(cards.length,1000);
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
assert.equal(backup.added,1000);
backup.apply();
assert.deepEqual(m.readStudy(restored),reviewed);
console.log('Readers OK · 100 texts · 1000 cards · '+bytes+'/'+m.CARD_BYTES+' bytes · 100 exports · repeat import and backup restored.');

// Reconstruct the prior release without shipping a second full catalogue.
// These digests come directly from 0.4.2 (6a8199c), in the original lesson order.
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
assert.equal(digest(m.editions.map(e=>[e.id,e.title,e.source,e.text])),
  '38ba743bdb57ce737bc2e67e9d6991f844b165316d87e9f04017d7cc6491e639');
const revisions=JSON.parse(readFileSync('src/editions/revisions-043.json','utf8'));
const legacy=structuredClone(m.editions.map(e=>e.lesson));
for(const {title,language,front,quote,previous,current} of revisions){
  const lesson=legacy.find(l=>l.title===title);
  const old=lesson.cards.find(c=>c.front===front&&c.language===language);
  assert.equal(old.back,current+'\n\n'+quote);
  old.back=previous+'\n\n'+quote;
}
assert.equal(digest(legacy),'d2cdfa5dd0969e5cc07936347acc94bd17430bd6f0c6d8b825ed84e22e56e4b6');
const upgraded=new Store();
for(const lesson of legacy){
  const imported=m.planLesson(upgraded,lesson);
  assert.equal(imported.added,10);
  imported.apply();
  assert.equal(m.planLesson(store,lesson).added,0);
}
const oldCard=m.readStudy(upgraded).find(c=>c.deck===revisions[0].title&&c.front===revisions[0].front);
m.updateStudy(upgraded,oldCard.id,m.reviewCard(oldCard,'easy',Date.now()),oldCard);
const intact=[...upgraded];
for(const {lesson} of m.editions){
  const plan=m.planLesson(upgraded,lesson);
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
console.log('PASS 1000 cloze answers, exact 0.4.2 lessons, '+revisions.length+
  ' revised glosses, imports in both directions, unchanged FSRS and distinct edits');
