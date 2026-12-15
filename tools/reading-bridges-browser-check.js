import {PDFDocument} from 'pdf-lib';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';

export async function checkReadingBridges({send,evaluate,query,click,profile,url}){
 const press=s=>evaluate(s=>document.querySelector(s).click(),s);
 const set=(s,v)=>evaluate(([s,v])=>{const el=document.querySelector(s);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));},[s,v]);
 const fit=s=>evaluate(s=>{
  const el=document.querySelector(s);
  if(!el?.clientWidth||el.scrollWidth>el.clientWidth+1)throw Error('Overflow '+s);
 },s);
 const file=async(name,line)=>{
  const path=join(profile,name+'.pdf'),pdf=await PDFDocument.create();
  pdf.setTitle(name);pdf.addPage([612,792]).drawText(line,{x:40,y:700,size:16});
  await writeFile(path,await pdf.save());
  const {root}=await send('DOM.getDocument');
  const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#reader-file'});
  await send('DOM.setFileInputFiles',{nodeId,files:[path]});
  await query("document.querySelector('#reader-pdf-original [data-pdf-item]')?.textContent==="+JSON.stringify(line)+"&&!document.querySelector('#reader-document').disabled");
 };
 const select=async text=>{
  await evaluate(t=>{
   const n=document.querySelector('#reader-pdf-original [data-pdf-item]').firstChild;
   const start=n.textContent.indexOf(t);
   getSelection().setBaseAndExtent(n,start,n,start+t.length);
  },text);
  await query("!!document.querySelector('#reader-make-card:enabled')");
 };
 const store=()=>evaluate(()=>[...Object.keys(localStorage)].filter(x=>x.startsWith('flashcards')||x.startsWith('study-')).sort().map(k=>[k,localStorage.getItem(k)]));
 await send('Page.enable');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await send('Page.navigate',{url:url+'?platinum=1'});
 await query("!!document.querySelector('#pd-launcher[open] .pd-choice')");
 await press('#pd-launcher button[aria-label=Телефон]');
 await press('#pd-launcher [data-pd-action=reader]');
 await query("!!document.querySelector('.workspace[data-reader=reading]')");
 await file('Original','Ein Sprachspiel mit Worten.');
 await press('#reader-german');
 await select('Sprachspiel');await click('#reader-pair');await click('#reader-pair-pin');
 await query("!!document.querySelector('#reader-pair[data-pinned]')");
 await file('English','A language-game with words.');
 await press('#reader-english');await select('language-game');await fit('.reader-research');
 await click('#reader-pair');await click('#reader-pair-create');
 await query("!!document.querySelector('#pd-card-editor[open] #pd-target-language')");
 await fit('#pd-card-editor');
 assert.deepEqual(await evaluate(()=>[...document.querySelectorAll('#pd-card-editor select')].map(e=>e.value)),['de','en']);
 await set('#pd-card-front','das Sprachspiel');await set('#pd-pair-gloss','языковая игра');
 await press('#pd-card-editor .pd-card-primary');
 await query("!document.querySelector('#pd-card-editor').open&&!document.querySelector('#reader-pair[data-pinned]')");
 const saved=await store();
 await select('language-game');await click('#reader-pair');await click('#reader-review-selection');
 await query("!!document.querySelector('#pd-card-workspace[open] .pd-flash-face')");
 assert.equal(await evaluate(()=>document.querySelector('.pd-flash-word').textContent),'das Sprachspiel');
 assert.equal(await evaluate(()=>document.querySelector('.pd-practice').textContent.includes('языковая игра')),false);
 await press('.pd-flash-face');
 await fit('#pd-card-workspace');
 assert.ok(await evaluate(()=>{
  const panel=document.querySelector('#pd-card-workspace');
  const first=panel.querySelector('.pd-pair-details small').getBoundingClientRect();
  const face=panel.querySelector('.pd-flash-face').getBoundingClientRect();
  return first.top>face.bottom+8&&document.querySelector('.pd-card-toast').hidden&&
   panel.querySelector('.pd-card-footer').getBoundingClientRect().bottom<=innerHeight+1;
 }),'Pair quotations, actions and both links stay clear of the card and toast');
 assert.deepEqual(await evaluate(()=>[...document.querySelectorAll('.pd-pair-details p')].filter(el=>el.closest('#pd-card-workspace')).map(e=>e.textContent)),['Ein Sprachspiel mit Worten.','A language-game with words.']);
 assert.ok(await evaluate(()=>document.querySelector('.pd-practice').textContent.includes('языковая игра')&&!document.querySelector('[data-rating]')));
 await press('.pd-card-footer button');
 await query("!document.querySelector('#pd-card-workspace').open&&getSelection().toString()==='Sprachspiel'");
 assert.deepEqual(await store(),saved);
 await press('.pd-nav [data-pd-action=cards]');await press('[data-page=browse]');await press('[data-side=reverse]');
 await press('.pd-word-row');
 assert.equal(await evaluate(()=>document.querySelector('.pd-flash-word').textContent),'language-game');
 await press('.pd-other-source');
 await query("!document.querySelector('#pd-card-workspace').open&&getSelection().toString()==='language-game'");
 assert.deepEqual(await store(),saved);
 console.log('PASS two independent PDFs, paired card, translated prompt, ungraded practice, original source anchors and progress');
}
