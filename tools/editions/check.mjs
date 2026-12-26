// Run from the repository root. Optional paths: extracted archive and mobile HTML.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {rolldown} from 'rolldown';

async function editionBuild(mode){
  const bundle=await rolldown({input:'fixture',transform:{define:{'import.meta.env':JSON.stringify({MODE:mode})}},plugins:[{
    name:'editions-test',
    resolveId(id){if(id==='fixture')return '\0fixture'},
    load(id){
      if(id==='\0fixture')return ['editions/index','core/practice-quote','core/study-pack','core/study-storage','core/flashcards','core/platinum-preferences']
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
const mobile=process.argv[3];
const firstHundred=m.editions.slice(0,100);
const additions=m.editions.slice(100);
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
assert.equal(m.editions.length,230);
assert.equal(new Set(m.editions.map(e=>e.id)).size,230);
assert.equal(new Set(m.editions.map(e=>e.text)).size,230);
assert.equal(new Set(m.editions.map(e=>e.title)).size,230);
for(const lang of ['en','fr','de'])assert.equal(m.editions.filter(e=>e.language===lang).length,lang==='de'?76:77);
const python=process.platform==='win32'?'python':'python3';
const run=(arg)=>execFileSync(python,['-B','tools/editions/prepare.py',arg],{maxBuffer:4000000,encoding:'utf8'});
console.log(run('--check').trim());
assert.equal(digest(m.editions.slice(0,30)),'bb3db05ec571cb14a061268a58418576e51fe64686e2741764cfc4d9a210c2ee');
const old=JSON.parse(run('--legacy'));
const previousTitles=new Set(old.slice(30).map(e=>e.title));
for(const entry of m.editions){
  const {id,title,language,author,year,source,rights}=entry;
  assert.ok(!previousTitles.has(title),title);
  assert.match(id,new RegExp('^'+language+'-(?:0[1-9]|10|(?:1[1-9]|[2-6][0-9]|7[0-7])-c)$'));
  assert.ok(year<1930&&author&&rights.includes('Общественное достояние')&&source.startsWith('https://'),id);
  for(const [key,value] of [[m.readKey(id),'1'],[m.wordsKey(id),'0011111100'],['pd-readers-last',id]]){
    assert.ok(m.platinumPreferences.includes(key)&&m.validPlatinumPreference(key,value),id);
  }
}
for(const {id} of old.slice(30))assert.equal(m.validPlatinumPreference('pd-readers-last',id),false);
assert.equal(new Set(m.editions.map(e=>e.question)).size,230);
assert.equal(new Set(m.editions.map(e=>e.translation)).size,230);

// Compare the rendered workbook with the catalogue, including the answer
// and the gloss shown when the reader opens the comprehension question.
function checkWorkbook(path){
  const html=readFileSync(path,'utf8');
  const articles=[...html.matchAll(/<article id="([^"]+)">([\s\S]*?)<\/article>/g)];
  assert.equal(articles.length,m.editions.length,path);
  const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'","&#x27;");
  for(const {id,language,text,translation,question,answer,lesson,focus} of m.editions){
    const article=articles.find(a=>a[1]===id)?.[2];
    assert.ok(article,path+' / '+id);
    for(const paragraph of [...text.split('\n\n'),...translation.split('\n\n'),question,answer])
      assert.ok(article.includes('>'+escape(paragraph)+'</p>'),path+' / '+id+' / '+paragraph);
    assert.equal(article.match(/<details class="word">/g)?.length,10,id);
    for(const {front,back} of lesson.cards){
      const [meaning,quote]=back.split('\n\n').map(escape);
      const word='<summary lang="'+language+'">'+escape(front)+'</summary>';
      const context='<p>'+meaning+'</p><blockquote lang="'+language+'">'+quote+'</blockquote>';
      assert.ok(article.includes(word+'\n'+context),path+' / '+id+' / '+front);
      if(front===focus)assert.ok(article.includes('>'+escape(focus)+'</span> — '+meaning+'</p>'),id);
    }
  }
  console.log('PASS 230 parallel texts, quizzes and 2300 contextual glosses in '+path);
}
if(root)checkWorkbook(join(root,'Readers.html'));
if(mobile)checkWorkbook(mobile);

for(const {id,title,language,author,source,rights,text,lesson,question,answer,focus,level,theme,translation:parallel} of m.editions){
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
assert.equal(cards.length,2300);
assert.equal(new Set(cards.map(c=>JSON.stringify([c.front,c.back]))).size,2300);
assert.equal(new Set(cards.map(c=>c.id)).size,2300);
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
assert.equal(backup.added,2300);
backup.apply();
assert.deepEqual(m.readStudy(restored),reviewed);
console.log('Readers OK · 230 texts · 2300 cards · '+bytes+'/'+m.CARD_BYTES+' bytes · 230 exports · repeat import and backup restored.');

// Three disjoint browser profiles cover the entire collection without exceeding quota.
for(const group of [firstHundred,additions.slice(0,100),additions.slice(100)]){
  const webStore=new Store();
  for(const e of group){
    const imported=browser.planLesson(webStore,e.lesson);
    assert.equal(imported.added,10);
    imported.apply();
  }
  assert.equal(browser.readStudy(webStore).length,group.length*10);
}

// A long-lived desktop profile can keep its 200 previous lessons and add
// all classics. Only the 30 previously published works can overlap.
const existing=new Store();
for(const e of old)m.planLesson(existing,e.lesson).apply();
const item=m.readStudy(existing).find(c=>c.deck===old[30].title);
m.updateStudy(existing,item.id,m.reviewCard(item,'good',Date.now()),item);
const entries=m.readStudy(existing);
for(const [i,e] of m.editions.entries()){
  const plan=m.planLesson(existing,e.lesson);
  assert.equal(plan.added,i<30?0:10,e.title);
  plan.apply();
}
const upgradedProfile=m.readStudy(existing);
assert.equal(upgradedProfile.length,4000);
const byID=new Map(upgradedProfile.map(card=>[card.id,card]));
for(const c of entries)assert.deepEqual(byID.get(c.id),c);
console.log('PASS 170 replacements, 30 additions, 30 shared originals, 4000 cards with old reviews intact');

// Exercise every earlier alias using historical test fixtures only.
function checkHistorical(m){
const firstHundred=m.editions.slice(0,100);
const additions=m.editions.slice(100);
const store=new Store();
for(const entry of m.editions)m.planLesson(store,entry.lesson).apply();
function undoCorrections(lessons,changes){
  for(const {title,language,front,quote,previous,current} of changes){
    const lesson=lessons.find(l=>l.title===title);
    const old=lesson.cards.find(c=>c.front===front&&c.language===language);
    assert.notEqual(current,previous);
    assert.equal(old.back,current+'\n\n'+quote,title+' / '+front);
    old.back=previous+'\n\n'+quote;
  }
}

// Only Russian teaching material changed in 1.0 RC. Undo those differences
// and check the whole 0.8.6 catalogue (f908795), including every quotation.
const additionalChanges=JSON.parse(readFileSync('src/editions/revisions-09.json','utf8'));
const rc=additionalChanges.filter(c=>c.edition==='1.0-rc');
const prior=structuredClone(m.editions);
const originalFields=JSON.parse(readFileSync('tools/editions/pre-rc.json','utf8'));
for(const [id,fields] of Object.entries(originalFields)){
  const entry=prior.find(e=>e.id===id);
  assert.match(id,/^(fr|de)-/);
  for(const [field,value] of Object.entries(fields)){
    assert.ok(['translation','question','answer'].includes(field));
    assert.notEqual(entry[field],value,id+' / '+field);
    entry[field]=value;
  }
}
undoCorrections(prior.map(e=>e.lesson),rc);
assert.equal(digest(prior),'eaf18dcff848d53f0da56bd22affc7abeb9763a9a2e2cd987d307dd0bdae723d');
assert.equal(digest(prior.slice(0,100)),'732bc4fa8542d72ae04bfc747ddd01cb92b55cdb3a511f20a3323e7494116d2b');
for(const [language,totals] of [['fr',[17,3,8,10,5]],['de',[30,5,14,21,5]]]){
  const changed=m.editions.filter((e,i)=>e.language===language&&digest(e)!==digest(prior[i]));
  const fields=['translation','question','answer'].map(field=>changed.filter(e=>originalFields[e.id]?.[field]).length);
  const glosses=rc.filter(c=>c.language===language).length;
  assert.deepEqual([changed.length,...fields,glosses],totals,language);
  console.log('RC vs 0.8.6 · '+language+' · '+changed.length+' lessons · '+fields.join('/')+' translations/questions/answers · '+glosses+' glosses');
}
// Reconstruct the prior release without shipping a second full catalogue.
// These digests come directly from 0.4.2 (6a8199c), in the original lesson order.
assert.equal(digest(firstHundred.map(e=>[e.id,e.title,e.source,e.text])),
  '38ba743bdb57ce737bc2e67e9d6991f844b165316d87e9f04017d7cc6491e639');
const revisions=JSON.parse(readFileSync('src/editions/revisions-043.json','utf8'));
const legacy=prior.slice(0,100).map(e=>e.lesson);
undoCorrections(legacy,revisions);
assert.equal(digest(legacy),'d2cdfa5dd0969e5cc07936347acc94bd17430bd6f0c6d8b825ed84e22e56e4b6');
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
const previousLessons=prior.slice(100).map(e=>e.lesson);
const preview=additionalChanges.filter(c=>!c.edition);
// 0.9.2 (6e53e97) already included the French and German review.
undoCorrections(previousLessons,preview.filter(c=>c.language==='en'));
assert.equal(digest(previousLessons),'78d1e35fb98cc25b43fc119fe75b118ca120a1a3eb05a64bf246d9d4309576ed');
undoCorrections(previousLessons,preview.filter(c=>c.language!=='en'));
assert.equal(digest(previousLessons),'29d960425fce35a58df0bb6d6dcdff876a924cafe73358d8d821e12f29d1c44f');
// Exercise all published aliases with a real grade on each earlier card.
const corrections=[...revisions,...additionalChanges];
const affected=new Set(corrections.map(c=>c.title));
const priorProfile=new Store();
for(const lesson of [...legacy,...previousLessons].filter(l=>affected.has(l.title))){
  assert.equal(m.planLesson(store,lesson).added,0);
  browser.planLesson(priorProfile,lesson).apply();
}
const originalCards=m.readStudy(priorProfile);
const gradedIds=new Set();
for(const {title,front} of corrections){
  const card=originalCards.find(c=>c.deck===title&&c.front===front);
  assert.ok(card,title+' / '+front);
  m.updateStudy(priorProfile,card.id,m.reviewCard(card,'good',Date.now()),card);
  gradedIds.add(card.id);
}
assert.equal(gradedIds.size,corrections.length);
const beforeUpgrade=[...priorProfile];
for(const {lesson} of m.editions.filter(e=>affected.has(e.title))){
  const plan=browser.planLesson(priorProfile,lesson);
  assert.equal(plan.added,0,lesson.title);
  assert.equal(plan.skipped,10);
  plan.apply();
}
assert.deepEqual([...priorProfile],beforeUpgrade);
for(const language of ['en','fr','de']){
  const {title,front}=additionalChanges.find(c=>c.language===language);
  const personal=structuredClone(additions.find(e=>e.title===title).lesson);
  personal.cards.find(c=>c.front===front).back+=' (личная помета)';
  const unique=browser.planLesson(priorProfile,personal);
  assert.equal(unique.added,1);
  unique.apply();
  assert.equal(browser.planLesson(priorProfile,personal).added,0);
}
const saved=m.readStudy(priorProfile);
for(const id of gradedIds)assert.equal(saved.find(c=>c.id===id).reviews,1);
assert.equal(saved.filter(c=>c.back.endsWith('(личная помета)')).length,3);
// Upgrade a deck that already contains a user's own version of the old card.
for(const {title,language,front,previous,quote,current} of rc){
  const editedStore=new Store();
  const editedCard={language,front,back:previous+' (личная помета)\n\n'+quote};
  browser.planLesson(editedStore,{title,cards:[editedCard]}).apply();
  const [personal]=browser.readStudy(editedStore);
  const graded=browser.reviewCard(personal,'easy',Date.now());
  browser.updateStudy(editedStore,personal.id,graded,personal);
  const pack=m.editions.find(e=>e.title===title).lesson;
  const imported=browser.planLesson(editedStore,pack);
  assert.equal(imported.added,10);
  imported.apply();
  const pair=browser.readStudy(editedStore).filter(c=>c.front===front);
  assert.equal(pair.length,2);
  assert.deepEqual(pair.find(c=>c.id===personal.id),graded);
  assert.equal(pair.find(c=>c.id!==personal.id).back,current+'\n\n'+quote);
  assert.equal(browser.planLesson(editedStore,pack).added,0);
}
console.log('PASS exact 0.8.6 catalogue and 0.8.1 / 0.9.2 lesson exports, '+corrections.length+
  ' revised glosses, prior reviews and personal notes preserved');

}
checkHistorical({...m,editions:old});
