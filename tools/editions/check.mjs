// Run from the repository root. Optional argument points at the extracted Readers archive.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {rolldown} from 'rolldown';

const bundle=await rolldown({input:'fixture',plugins:[{
  name:'editions-test',
  resolveId(id){if(id==='fixture')return '\0fixture'},
  load(id){
    if(id==='\0fixture')return ['editions/index','core/study-pack','core/study-storage','core/flashcards']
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
  assert.equal(parallel.split('\n').length,text.split('\n').length,id);
  assert.ok(text.trim() && text===text.normalize('NFC') && question && answer && focus,id);
  assert.doesNotMatch(text,/\[Illustration\]|Gutenberg|\*\*\*|<\/?[a-z]+>|\uFFFD/iu);
  assert.equal(lesson.title,title);
  assert.equal(lesson.cards.length,10);
  assert.equal(new Set(lesson.cards.map(c=>c.front)).size,10);
  assert.ok(lesson.cards.some(c=>c.front===focus),id);
  for(const card of lesson.cards){
    const [translation,quote,extra]=card.back.split('\n\n');
    assert.equal(extra,undefined);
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
