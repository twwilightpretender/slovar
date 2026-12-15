import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {pdfFixture} from './reader-pdf-check.js';

// The harness provides an isolated local origin, temporary downloads and
// a disposable Chromium profile. No actual dictionaries are needed.
export async function checkLessons({send,evaluate,query,click,profile,url}){
 const viewport=width=>send('Emulation.setDeviceMetricsOverride',{width,height:width===320?640:844,deviceScaleFactor:1,mobile:width<600});
 const activate=selector=>evaluate(s=>{
  const b=document.querySelector(s);
  if(!b||b.disabled)throw Error('Missing or disabled '+s);
  b.click();
 },selector);
 const value=(selector,text)=>evaluate(([s,v])=>{
  const field=document.querySelector(s);
  field.value=v;field.dispatchEvent(new Event(field.tagName==='SELECT'?'change':'input',{bubbles:true}));
 },[selector,text]);
 const upload=async(selector,file)=>{
  const {root}=await send('DOM.getDocument');
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector});
  await send('DOM.setFileInputFiles',{nodeId,files:[file]});
 };
 const cards=()=>evaluate(()=>JSON.parse(localStorage.getItem('flashcards-v1')||'[]'));
 const fit=selector=>evaluate(s=>{
  const node=document.querySelector(s);
  if(!node.clientWidth||node.scrollWidth>node.clientWidth+1)throw Error(s+' overflows: '+node.scrollWidth+' / '+node.clientWidth);
 },selector);
 const select=async(selector,word)=>{
  await evaluate(([s,w])=>{
   const node=[...document.querySelectorAll(s)].find(node=>node.textContent.includes(w)).firstChild;
   const start=node.textContent.indexOf(w),range=document.createRange(),selection=getSelection();
   range.setStart(node,start);range.setEnd(node,start+w.length);selection.removeAllRanges();selection.addRange(range);
  },[selector,word]);
  await query("!!document.querySelector('#reader-make-card:enabled')");
 };
 const store=async()=>{
  await activate('#pd-card-editor .pd-card-primary');
  await query("!document.querySelector('#pd-card-editor').open");
 };
 const sets=async()=>{
  await activate('.pd-study-nav [data-page=sets]');
  await activate('.pd-pack summary');
  await query("!!document.querySelector('.pd-pack[open]')");
 };
 const openCards=()=>activate('.pd-nav [data-pd-action=cards]');
 const cardFor=word=>evaluate(w=>{
  const b=[...document.querySelectorAll('.pd-word-row')].find(el=>el.querySelector('strong').textContent===w);
  if(!b)throw Error('Missing word '+w);
  b.click();
 },word);
 await send('Page.enable');await send('Network.enable');await viewport(390);
 await send('Page.navigate',{url:url+'?platinum=1'});
 await query("!!document.querySelector('#pd-launcher[open] .pd-choice')");
 await activate('#pd-launcher button[aria-label=Телефон]');
 await activate('#pd-launcher [data-pd-action=reader]');
 await query("!!document.querySelector('.workspace[data-reader=reading]')");
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 const text='La conscience est la conscience du temps. Il est et il a été. Une objection est une objection.';
 await value('#reader-text',text);
 await evaluate(()=>{const fr=document.querySelector('#reader-french');if(!fr.checked)fr.click();});
 await activate('#reader-edit');
 await select('.reader-word','conscience');
 await fit('.reader-research');
 await click('#reader-make-card');
 await fit('#pd-card-editor');
 assert.equal(await evaluate(()=>document.querySelector('#pd-card-editor select').value),'fr');
 await value('#pd-card-back','сознание');
 await activate('.pd-reading-gap');
 assert.equal(await evaluate(()=>document.querySelector('#pd-card-front').value),'La ___ est la ___ du temps.');
 assert.equal(await evaluate(()=>document.querySelector('#pd-card-back').value),'conscience');
 await activate('.pd-reading-gap');
 assert.equal(await evaluate(()=>document.querySelector('#pd-card-back').value),'сознание');
 await store();
 const [first]=await cards();
 assert.equal(first.entryId,text.indexOf('conscience'));
 assert.equal(first.heading,'conscience');
 assert.equal(first.reviews,0);
 assert.ok(!JSON.stringify(first).includes('objection'),'surrounding text stays out of a simple card');
 await openCards();await activate('[data-page=browse]');await cardFor('conscience');
 await activate('.pd-card-footer button');
 await query("!document.querySelector('#pd-card-workspace').open && getSelection().toString()==='conscience'");
 await select('.reader-word','objection');
 await evaluate(()=>setTimeout(()=>document.querySelector('.reader-research button:nth-child(2)').click(),0));
 for(let i=0;i<30;i++){
  try{await send('Page.handleJavaScriptDialog',{accept:true,promptText:'возражение'});break;}
  catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,60));}
 }
 await query("!!document.querySelector('.reader-note-card')");
 await click('.reader-note-card');
 assert.equal(await evaluate(()=>document.querySelector('#pd-card-back').value),'возражение');
 await activate('#pd-card-editor .pd-card-actions button');
 await activate('.reader-notes-head button:last-child');
 await activate('#reader-coverage');
 await query("document.querySelector('#coverage-workspace').open&&!document.querySelector('#coverage-picks').disabled");
 await activate('#coverage-picks');
 await query("!!document.querySelector('#study-words details')");
 const words=await evaluate(()=>Array.from(document.querySelectorAll('#study-words summary span'),x=>x.textContent));
 assert.deepEqual(words,['objection','temps'],'rank recurring content ahead of common nouns, skip saved terms and auxiliaries');
 await activate('#study-words summary');
 await query("!!document.querySelector('#study-words .study-known')");
 const selectWords=mode=>value('#study-words select',mode);
 await activate('#study-words .study-skip');
 await activate('#coverage-picks');
 await query("document.querySelector('#study-words summary span')?.textContent==='temps'");
 await selectWords('skip');await activate('#study-words summary');
 await query("!!document.querySelector('#study-words .study-restore')");
 await activate('#study-words .study-restore');
 await selectWords('saved');
 await value('#study-words input','objection');
 assert.equal(await evaluate(()=>document.querySelectorAll('#study-words details').length),0);
 await value('#study-words input','CONSCIENCE');
 await activate('#study-words summary');
 await query("document.querySelector('#study-words .study-saved')?.textContent.includes('сознание')");
 await activate('#study-words .study-known');
 await selectWords('known');await activate('#study-words summary');
 await query("document.querySelector('#study-words .study-saved')?.textContent.includes('сознание')");
 assert.deepEqual(await cards(),[first],'choices do not change the stored card or FSRS progress');
 await activate('#study-words .study-restore');
 await value('#study-words input','');
 await selectWords('new');await activate('#study-words summary');
 await query("!!document.querySelector('#study-words .study-review')");
 await activate('#study-words .study-review');await activate('.pd-reading-gap');await store();
 assert.equal((await cards())[1].back,'objection');
 assert.ok((await cards())[1].front.includes('___'));
 await viewport(320);await fit('#coverage-workspace');
 const pdf=path.join(profile,'reading.pdf');await writeFile(pdf,pdfFixture());
 await upload('#coverage-file',pdf);
 await query("document.querySelector('#coverage-book-title').textContent.includes('Synthetic book')");
 await value('#coverage-language','en');await activate('#coverage-picks');
 await query("document.querySelector('#study-words')?.textContent.includes('philosophical')");
 await activate('#coverage-close');
 await upload('#reader-file',pdf);
 await query("!!document.querySelector('#reader-pdf-original [data-pdf-item]') && !document.querySelector('#reader-document').disabled");
 await select('#reader-pdf-original [data-pdf-item]','philosophical');
 await fit('.reader-research');await click('#reader-make-card');
 await value('#pd-card-back','философский');await store();
 await activate('#reader-coverage');
 await query("document.querySelector('#coverage-book-title').textContent.includes('Synthetic book') && document.querySelector('#coverage-section').value==='1'");
 assert.equal(await evaluate(()=>document.querySelector('#coverage-section').options.length),4);
 await activate('#coverage-close');
 await openCards();await activate('[data-page=browse]');await cardFor('philosophical');
 await activate('.pd-card-footer button');
 await query("!document.querySelector('#pd-card-workspace').open && getSelection().toString()==='philosophical'");
 console.log('Offline reader cards from TXT, notes and original PDF, return to selection, ranked suggestions without dictionaries OK');

 await openCards();await sets();await fit('#pd-card-workspace');
 await activate('.pd-from-book');
 await query("document.querySelector('#coverage-workspace').open&&!document.querySelector('#coverage-language').disabled");
 // PDFs without language metadata require an explicit choice.
 await value('#coverage-language','en');
 await activate('#coverage-picks');
 await query("!!document.querySelector('#study-words details')");
 assert.equal(await evaluate(()=>document.querySelector('#coverage-run').hidden),true);
 await activate('#coverage-close');
 await query("document.querySelector('#pd-card-workspace').open");
 await activate('.pd-pack-example');
 assert.equal(await evaluate(()=>document.querySelectorAll('.pd-pack-list dt').length),18);
 assert.equal((await cards()).length,3);
 await fit('#pd-card-workspace');
 await activate('.pd-pack-confirm');
 assert.equal((await cards()).length,21);
 await activate('[data-side=reverse]');await cardFor('ne … que');
 assert.equal(await evaluate(()=>document.querySelector('.pd-flash-word').textContent),'только, лишь');
 assert.equal(await evaluate(()=>document.querySelector('.pd-card-example')),null);
 await activate('.pd-flash-face');
 assert.match(await evaluate(()=>document.querySelector('.pd-card-example').textContent),/objections/);
 await activate('.pd-card-top button:first-child');
 await sets();await activate('.pd-pack-paste');
 await value('.pd-pack-language','de');await value('.pd-pack textarea','denken an\tдумать о\nhelfen\tпомогать');
 await activate('.pd-pack-preview');await value('.pd-pack-title','Урок 4');
 await query("!!document.querySelector('.pd-pack-confirm:enabled')");
 await activate('.pd-pack-confirm');assert.equal((await cards()).length,23);
 await sets();await activate('.pd-pack-share');
 await value('.pd-pack-deck',first.deck);
 await evaluate(()=>{
  const orig=HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click=function(){window.pack=fetch(this.href).then(r=>r.text());HTMLAnchorElement.prototype.click=orig;};
 });
 await activate('.pd-pack-download');
 const raw=await evaluate(()=>window.pack),pack=JSON.parse(raw);
 assert.equal(pack.cards.length,2);
 for(const row of pack.cards)assert.deepEqual(Object.keys(row).sort(),['back','front','language']);
 assert.ok(!raw.includes('slovar:reader:')&&!raw.includes('срок')&&!raw.includes(first.id));
 const filename=path.join(profile,'student.json');await writeFile(filename,raw);
 await upload('.pd-pack input[type=file]',filename);
 await query("!!document.querySelector('.pd-pack-confirm:disabled')");
 await value('.pd-pack-title','Урок 5');await query("!!document.querySelector('.pd-pack-confirm:enabled')");
 await activate('.pd-pack-confirm');const final=await cards();
 assert.equal(final.length,25);
 assert.ok(final.slice(-2).every(c=>c.deck==='Урок 5'&&!c.reviews&&!c.stats&&c.sourceId==='slovar:manual:fr'));
 assert.deepEqual(final[0],first);
 await fit('#pd-card-workspace');
 console.log('36 sample cards available, hidden examples during recall, 2-column lesson paste, transfer privacy and duplicate handling OK');
}
