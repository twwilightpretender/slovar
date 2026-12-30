import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// fr-browser-check serves a Pages build in a fresh profile under /slovar/.
// The service worker has already installed its offline shell.
export async function checkWebReaders({send,evaluate,query,click,url}){
 const books=JSON.parse(await readFile(new URL('../src/editions/catalogue.json',import.meta.url),'utf8'));
 const book=books.find(b=>b.id==='en-01');
 const row='.wr-item[data-id="en-01"]';
 const viewport=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
 const visible=selector=>query('!!document.querySelector('+JSON.stringify(selector)+')?.getClientRects().length');
 const field=(selector,value)=>evaluate((s,v)=>{
  const input=document.querySelector(s);
  input.value=v;
  if(input.value!==v)throw Error('Missing filter option '+s+' '+v);
  input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));
 },selector,value);
 const fit=()=>evaluate(()=>{
  const dialog=document.querySelector('#pd-readers[open]');
  if(!dialog?.clientWidth||dialog.scrollWidth>dialog.clientWidth+1||dialog.getBoundingClientRect().right>innerWidth+1)
   throw Error('Textbook does not fit '+innerWidth+'px');
 });
 const saved=()=>evaluate(()=>({
  cards:JSON.parse(localStorage.getItem('flashcards-v1')||'[]'),
  memory:JSON.parse(localStorage.getItem('study-memory-v1:flashcards-v1')||'[]')
 }));
 // An offline cache entry does not imply that the page loaded the catalogue.
 const loaded=()=>evaluate(()=>performance.getEntriesByType('resource')
  .some(entry=>/\/(?:web-readers|editions)-[^/]+\.js$/.test(new URL(entry.name).pathname)));
 const list=()=>evaluate(()=>[...document.querySelectorAll('.wr-item')].map(e=>e.dataset.id).sort());
 await send('Page.enable');
 await send('Network.enable');
 await viewport(320,568);
 await evaluate(()=>localStorage.setItem('pd-public-analytics-basic-v3','no'));
 await send('Page.navigate',{url:url+'?platinum=1'});
 await visible('#pd-launcher[open] #pd-readers-open');
 assert.equal(await loaded(),false,'textbook JS is lazy');
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await click('#pd-readers-open');
 await visible('#pd-readers[open] .wr-item');
 assert.ok(await loaded(),'loaded the textbook from the offline shell');
 assert.equal(books.length,230);
 assert.deepEqual(await list(),books.map(b=>b.id).sort());
 await fit();
 await click('#wr-close');
 await click('#pd-launcher .pd-choice button:last-child');
 await click('#pd-launcher[data-screen=menu] #pd-readers-open');
 await visible('#wr-lang');
 assert.equal(await evaluate(()=>document.querySelector('#wr-more').hidden),true);
 await field('#wr-lang','fr');
 assert.deepEqual(await list(),books.filter(b=>b.language==='fr').map(b=>b.id).sort());
 await field('#wr-time','5');
 const featured=()=>evaluate(()=>document.querySelector('.wr-choice strong').textContent);
 const first=await featured();
 await click('.wr-another');
 assert.notEqual(await featured(),first);
 await click('.wr-choice');
 assert.ok(await evaluate(()=>document.querySelector('.wr-original').lang==='fr'));
 await click('#wr-back');
 await field('#wr-time','');
 await click('#wr-extra');
 await visible('#wr-author');
 await field('#wr-author','Michel de Montaigne');
 assert.ok(await evaluate(()=>document.querySelector('#wr-extra').textContent.endsWith('1')));
 assert.deepEqual(await list(),['fr-75-c','fr-76-c','fr-77-c']);
 await field('#wr-lang','en');
 await field('#wr-search','Шекспир');
 assert.deepEqual(await list(),['en-68-c','en-69-c','en-70-c','en-71-c']);
 await field('#wr-search','');
 await field('#wr-level',book.level);
 await field('#wr-theme',book.theme);
 await field('#wr-search',book.title.toLowerCase());
 await visible(row);
 assert.deepEqual(await list(),[book.id]);
 await click(row);
 await visible('.wr-original');
 assert.ok(await evaluate(text=>document.querySelector('.wr-original').textContent.includes(text),book.text.slice(0,40)));
 await click('#wr-translation');
 await visible('.wr-russian');
 assert.ok(await evaluate(text=>document.querySelector('.wr-russian').textContent.includes(text),book.translation.slice(0,40)));
 await fit();
 for(const [selector,expected] of [['.wr-original',book.text],['.wr-russian',book.translation]]){
  assert.equal(await evaluate(s=>Array.from(document.querySelectorAll(s),el=>el.textContent).join('\n\n'),selector),expected);
 }
 await click('#wr-check');
 await click('.wr-practice button');
 await click('.wr-practice .wr-primary');
 await query("localStorage.getItem('pd-words-en-01')==='1000000000'");
 await click('#wr-done');
 await click('#wr-back');
 await visible(row+'[data-read=true]');
 assert.equal((await saved()).cards.length,0,'reading does not add cards');
 await click(row);
 assert.equal(await evaluate(()=>document.querySelector('#wr-study').textContent),'Добавить 10 в карточки');
 await click('#wr-study');
 await visible('.pd-flash-face');
 const initial=await saved();
 assert.equal(initial.cards.length,10);
 assert.deepEqual(initial.cards.map(c=>[c.front,c.back]).sort(),book.lesson.cards.map(c=>[c.front,c.back]).sort());
 await click('.pd-flash-face');
 await click('[data-rating=good]');
 await query("JSON.parse(localStorage.getItem('flashcards-v1')).some(c=>c.reviews===1)");
 const graded=await saved();
 assert.equal(graded.cards.filter(c=>c.reviews>0).length,1);
 assert.equal(graded.memory.length,1);
 await click('#pd-card-workspace .pd-exit');
 await visible('.wr-original');
 await send('Page.reload');
 await visible('#pd-launcher[open] #pd-readers-open');
 await click('#pd-readers-open');
 await visible(row+'[data-read=true][data-reviewed="1"]');
 await query("localStorage.getItem('pd-words-en-01')==='1000000000'");
 await click('.wr-continue');
 await visible('.wr-vocab');
 assert.equal(await evaluate(()=>document.querySelector('#wr-study').textContent),'Открыть набор');
 assert.equal(await evaluate(()=>document.querySelector('.wr-vocab strong').textContent),'Знаю 1 / 10');
 await click('#wr-study');
 await visible('.pd-flash-face');
 assert.deepEqual(await saved(),graded,'returning to the same lesson preserves grades, IDs and review dates');
 await evaluate(()=>localStorage.setItem('pd-lang','en'));
 await viewport(667,375);
 await send('Page.navigate',{url:url+'?platinum=1&readers=1'});
 await visible('#pd-readers[open] .wr-item');
 assert.equal(await evaluate(()=>document.documentElement.lang),'en');
 await fit();
 await click('#wr-close');
 await visible('#pd-launcher[open] #pd-readers-open');
 console.log('PASS offline textbook, 230 lessons, filters, translation, read marks, persisted ratings, direct link');
}
