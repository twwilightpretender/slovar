import assert from 'node:assert/strict';
import {syntax} from '../src/core/lexicon/syntax.ts';
import {frenchExtension} from '../src/core/lexicon/french-extension.ts';
import {germanExtension} from '../src/core/lexicon/german-extension.ts';
import {englishExtension} from '../src/core/lexicon/english-extension.ts';

// One isolated student. Learn an entire new lesson, check the exam after a
// reload, then access both ends of the expanded catalogue while offline.
export async function checkExam({send,evaluate,query,click,url}){
 const tap=selector=>evaluate(s=>{
  const n=document.querySelector(s);
  if(!n?.getClientRects().length||n.disabled)throw Error('Missing or disabled '+s);
  n.click();
 },selector);
 const set=(selector,value)=>evaluate(([s,v])=>{
  const field=document.querySelector(s);field.value=v;
  field.dispatchEvent(new Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}));
 },[selector,value]);
 const stored=()=>evaluate(()=>JSON.stringify(Object.entries(localStorage).filter(([k])=>/study-|flashcards-v1/.test(k)).sort()));
 const fit=async selector=>assert.ok(await evaluate(s=>{
  const n=document.querySelector(s);return n.clientWidth>0&&n.scrollWidth<=n.clientWidth+1;
 },selector),selector+' overflows');
 const viewport=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<600});
 await viewport(390,844);
 await send('Network.enable');
 await send('Page.navigate',{url:url+'?platinum=1'});
 async function begin(){
  await query("!!document.querySelector('#pd-launcher[open] .pd-choice')");
  await tap('#pd-launcher button[aria-label=Телефон]');
  await tap('#pd-launcher [data-pd-action=cards]');
  await tap('[data-page=sets]');
 }
 await begin();
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await set('.pd-catalog-limit','40');await set('.pd-catalog-language','fr');
 await tap('[data-drill=government]');
 assert.equal(await evaluate(()=>document.querySelectorAll('[data-lesson]').length),2);
 assert.equal(await evaluate(()=>document.querySelector('[data-exam]')),null);
 await tap('[data-lesson="175"]');
 const answers=new Map(syntax.find(l=>l.language==='fr'&&l.key==='75').rows.map(([front,back])=>[front.split(' · ')[0],back]));
 for(let i=0;i<12;i++){
  if(i===5||i===10)await tap('.pd-finished .pd-card-primary');
  assert.equal(await evaluate(()=>document.querySelector('.pd-grammar-note')),null);
  const word=await evaluate(()=>document.querySelector('.pd-flash-word').textContent);
  assert.ok(answers.has(word));
  await tap('.pd-flash-face');
  assert.equal(await evaluate(()=>document.querySelector('.pd-flash-answer').textContent),answers.get(word));
  assert.ok(await evaluate(()=>document.querySelector('.pd-grammar-note').textContent.includes('«')));
  await tap('[data-rating=good]');
 }
 const snap=await stored();
 assert.ok(snap.includes('study-block-v2-1-'));
 assert.ok(await evaluate(()=>{
  const badge=document.querySelector('.pd-badges small');
  return badge.clientWidth>100&&badge.clientHeight<60;
 }),'Achievement text must fit beside the book');
 await click('.pd-finished .pd-exam-start');
 await fit('#pd-exam');
 await viewport(320,620);
 await fit('#pd-exam');
 const seen=new Set();
 for(let i=0;i<10;i++){
  const prompt=await evaluate(()=>document.querySelector('#pd-exam h3').textContent);
  assert.ok(!seen.has(prompt)&&answers.has(prompt));seen.add(prompt);
  if(!i){await tap('#pd-exam .pd-exam-skip');continue;}
  await set('#pd-exam input',answers.get(prompt));await tap('#pd-exam form button');
 }
 assert.ok(await evaluate(()=>document.querySelector('.pd-exam-score')?.textContent.endsWith('9 / 10')));
 await tap('.pd-exam-retry');
 assert.equal(await evaluate(()=>document.querySelector('#pd-exam h3').textContent),Array.from(seen)[0]);
 await set('#pd-exam input',answers.get(Array.from(seen)[0]));await tap('#pd-exam form button');
 assert.ok(await evaluate(()=>document.querySelector('.pd-exam-score')?.textContent.endsWith('1 / 1')));
 await tap('#pd-exam header button');
 assert.equal(await stored(),snap);
 await send('Page.reload');
 await begin();
 await set('.pd-catalog-kind','exam');
 await tap('[data-exam="175"]');
 assert.equal(await stored(),snap);
 await tap('#pd-exam header button');
 await set('.pd-catalog-kind','words');
 let nextWord;
 for(const [lang,text,code] of [['fr',frenchExtension,'134'],['de',germanExtension,'274'],
                               ['en',englishExtension,'334'],['en',englishExtension,'374']]){
  const block=text.split('#').find(b=>b.startsWith(code.slice(1)+' '));
  const term=block.split('\n')[1].split('|')[0];
  await set('.pd-catalog-language',lang);
  await set('.pd-catalog-tools input',lang==='en'?block.split('\n')[0].slice(3):term);
  await fit('#pd-card-workspace');
  await tap('[data-lesson="'+code+'"]');
  assert.equal(await evaluate(()=>document.querySelector('.pd-flash-word').textContent),term);
  assert.equal(await evaluate(()=>document.querySelector('.pd-grammar-note')),null);
  await tap('.pd-flash-face');
  if(code==='334')assert.ok(await evaluate(()=>document.querySelector('.pd-grammar-note')?.textContent.includes('made me think')));
  await tap('[data-rating=good]');
  nextWord=await evaluate(()=>document.querySelector('.pd-flash-word').textContent);
  await tap('.pd-card-top button:first-child');
 }
 assert.ok((await stored()).includes('study-block-v2-3-5'));
 await send('Page.reload');
 await query("!!document.querySelector('#pd-launcher[open] .pd-choice')");
 await tap('#pd-launcher button[aria-label=Телефон]');
 await tap('#pd-launcher [data-pd-action=cards]');
 await tap('.pd-resume');
 assert.equal(await evaluate(()=>document.querySelector('.pd-flash-word').textContent),nextWord);
 await tap('.pd-card-top button:first-child');
 await tap('[data-page=today]');
 await tap('[data-starter="01"]');
 const words=new Map();
 for(let i=0;i<20;i++){
  if(i&&i%5===0)await tap('.pd-finished .pd-card-primary');
  await tap('.pd-flash-face');
  const [word,translation]=await evaluate(()=>['.pd-flash-word','.pd-flash-answer'].map(s=>document.querySelector(s).textContent));
  words.set(word,translation);
  await tap('[data-rating=good]');
 }
 assert.equal(words.size,20);
 const afterVocabulary=await stored();
 await tap('.pd-finished .pd-exam-start');
 async function choose(){
  const [prompt,options]=await evaluate(()=>[document.querySelector('#pd-exam h3').textContent,
   [...document.querySelectorAll('#pd-exam .pd-exam-options button')].map(b=>b.textContent)]);
  assert.equal(new Set(options).size,4);
  const n=options.indexOf(words.get(prompt));
  assert.ok(n>=0,prompt);
  await tap('#pd-exam .pd-exam-options button:nth-child('+(n+1)+')');
 }
 await tap('#pd-exam .pd-exam-skip');
 for(let i=1;i<10;i++)await choose();
 await tap('.pd-exam-retry');
 await choose();
 assert.ok(await evaluate(()=>document.querySelector('.pd-exam-score')?.textContent.endsWith('1 / 1')));
 await tap('#pd-exam header button');
 assert.equal(await stored(),afterVocabulary);
 console.log('PASS contextual and vocabulary lessons · typed and choice exams · retry · no exam writes · offline FR/DE/EN catalogue, reload and resume');
}
