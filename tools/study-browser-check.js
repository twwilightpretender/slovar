import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

export async function checkStudy({send,evaluate,query,url}){
 async function shot(name){
  if(!process.env.SLOVAR_STUDY_SHOTS)return;
  await evaluate(async()=>{
   await document.fonts.ready;
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
   await Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished.catch(()=>{})));
  });
  const {data}=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('node_modules/.cache/slovar-study/'+name+'.png',Buffer.from(data,'base64'));
 }
 const click=selector=>evaluate(s=>{const el=document.querySelector(s);if(!el||el.disabled)throw Error(s);el.click();},selector);
 const count=()=>evaluate(()=>JSON.parse(localStorage.getItem('flashcards-v1')||'[]').length);
 const viewport=width=>send('Emulation.setDeviceMetricsOverride',{width,height:820,deviceScaleFactor:1,mobile:width<600});
 await viewport(1250);
 await send('Page.navigate',{url:url+'?platinum=1'});
 await query("document.querySelector('#pd-launcher')?.open");
 await click('#pd-launcher button[aria-label=Компьютер]');
 await click('#pd-launcher [data-pd-action=cards]');
 await click('.pd-study-nav [data-page=sets]');
 await query("document.querySelector('.pd-shelf')?.open");
 await viewport(360);
 await shot('shelf');
 assert.equal(await evaluate(()=>document.querySelector('.pd-catalog-limit').value),'unlimited');
 assert.ok(await evaluate(()=>{const w=document.querySelector('#pd-card-workspace');return w.scrollWidth<=w.clientWidth+1;}));
 const filter=(selector,value)=>evaluate(([s,v])=>{
  const field=document.querySelector('.pd-catalog-tools '+s);field.value=v;
  field.dispatchEvent(new Event(field.tagName==='INPUT'?'input':'change'));
 },[selector,value]);
 await filter('.pd-catalog-language','grc');
 await filter('.pd-catalog-kind','words');
 await filter('.pd-catalog-level','3');
 await filter('input','сущность');
 assert.equal(await evaluate(()=>document.querySelectorAll('[data-lesson]').length),1);
 await click('.pd-preview summary');
 await query("document.querySelectorAll('.pd-preview dt').length===20");
 assert.equal(await count(),0);
 await filter('input','');await filter('.pd-catalog-level','');await filter('.pd-catalog-kind','');await filter('.pd-catalog-language','');
 await filter('.pd-catalog-limit','10');
 await click('[data-lesson="11"]');
 assert.equal(await count(),0);
 assert.ok(await evaluate(()=>!document.querySelector('.pd-study-summary-current').textContent.includes('(0)')));
 const grade=async rating=>{await click('.pd-flash-face');if(rating==='again')await shot('flipped');await click('[data-rating='+rating+']');};
 await grade('again');
 await shot('lesson');
 assert.equal(await count(),1);
 await click('.pd-undo');
 assert.equal(await count(),0);
 await click('[data-rating=again]');
 for(let i=0;i<4;i++)await grade('good');
 assert.ok(await evaluate(()=>document.querySelector('.pd-card-toast').textContent.includes('Первая страница')));
 assert.equal(await count(),5);
 await click('.pd-flash-face');
 await click('.pd-response .pd-card-primary');
 assert.ok(await evaluate(()=>document.querySelector('.pd-round-score').textContent.includes('4 / 5')));
 assert.equal(await evaluate(()=>document.querySelectorAll('.pd-badges [data-earned=true]').length),1);
 await viewport(1250);
 await click('.pd-finished .pd-card-primary');
 const question=()=>evaluate(()=>document.querySelector('.pd-flash-word').textContent);
 const first=await question();
 assert.ok(await evaluate(()=>!JSON.parse(localStorage.getItem('flashcards-v1')).some(c=>c.front===document.querySelector('.pd-flash-word').textContent)));
 const key=async(key,code,vk)=>{
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:vk});
 };
 await key('ArrowRight','ArrowRight',39);
 assert.notEqual(await question(),first);
 await key('ArrowLeft','ArrowLeft',37);
 assert.equal(await question(),first);
 await key(' ','Space',32);
 await key('2','Digit2',50);
 assert.equal(await count(),6);
 assert.ok(await evaluate(()=>JSON.parse(localStorage.getItem('flashcards-v1')).at(-1).stats.last==='good'));
 await click('.pd-undo');
 assert.equal(await count(),5);
 await click('[data-rating=good]');
 for(let i=0;i<4;i++)await grade('good');
 assert.equal(await count(),10);
 assert.ok(await evaluate(()=>document.querySelector('.pd-finished').textContent.includes('Лимит новых на сегодня исчерпан')));
 await click('.pd-card-top button:first-child');
 await query("!!document.querySelector('[data-lesson]')");
 await filter('.pd-catalog-language','la');
 await filter('input','отец');
 assert.ok(await evaluate(()=>document.querySelector('[data-lesson="401"]').disabled));
 await filter('.pd-catalog-limit','unlimited');
 assert.equal(await evaluate(()=>localStorage.getItem('pd-new-limit')),'unlimited');
 await click('[data-lesson="401"]');
 assert.equal(await question(),'pater');
 await grade('good');
 const progress=()=>evaluate(()=>JSON.parse(localStorage.getItem('study-progress-v1-4')||'[]').length);
 assert.equal(await progress(),1);
 await click('.pd-undo');
 assert.equal(await progress(),0);
 await click('[data-rating=good]');
 assert.equal(await progress(),1);
 await click('.pd-card-top button:first-child');
 await click('.pd-add-word');
 await evaluate(()=>{
  const e=document.querySelector('#pd-card-editor');
  e.querySelector('input').value='λόγος';e.querySelector('textarea').value='слово';
  e.querySelector('select').value='grc';e.querySelector('.pd-card-primary').click();
 });
 assert.equal(await count(),11);
 await click('.pd-nav [data-pd-action=reader]');
 await query("!document.querySelector('#reader-panel').hidden && document.querySelector('.reader-quick button').offsetWidth>0");
 await evaluate(()=>{const input=document.querySelector('#reader-text');input.value='λόγου ἀνθρώποις. '.repeat(400);input.dispatchEvent(new Event('input'));});
 await click('#reader-edit');
 await query("document.querySelectorAll('.reader-word').length===800");
 const before=await evaluate(async()=>{
  await document.fonts.ready;
  const p=document.querySelector('#reader-page');p.scrollTop=650;
  const words=[...p.querySelectorAll('.reader-word')];
  const i=words.findIndex(w=>w.getBoundingClientRect().bottom>p.getBoundingClientRect().top);
  return {i,y:words[i].getBoundingClientRect().top,size:+document.querySelector('#reader-size').value};
 });
 assert.ok(before.i>0);
 await click('.reader-quick button:last-child');
 assert.equal(await evaluate(()=>+document.querySelector('#reader-size').value),before.size+1);
 const afterY=await evaluate(i=>document.querySelectorAll('#reader-page .reader-word')[i].getBoundingClientRect().top,before.i);
 assert.ok(Math.abs(afterY-before.y)<2,'first visible word must stay in place');
 await shot('reader');
 await evaluate(()=>{
  const first=document.querySelector('.reader-word').firstChild;
  const selection=window.getSelection();
  selection.setBaseAndExtent(first,0,first,first.length);
  document.dispatchEvent(new Event('selectionchange'));
  window.prompt=()=> 'Философия';
  document.querySelectorAll('.reader-research button')[1].click();
 });
 await query("!!document.querySelector('#reader-notes article')");
 for(const [term,n] of [['иной',0],['фило',1],['λόγου',1]]){
  assert.equal(await evaluate(q=>{
   const input=document.querySelector('.reader-note-filter');
   input.value=q;input.dispatchEvent(new Event('input'));
   return document.querySelectorAll('#reader-notes article').length;
  },term),n);
 }
 await click('.reader-notes-head button:last-child');
 await click('#reader-close');
 await click('.pd-nav [data-pd-action=linguistics]');
 assert.ok(await evaluate(()=>{
  const panel=document.querySelector('#fr-panel');
  const pixel=selector=>getComputedStyle(panel.querySelector(selector)).fontFamily.includes('PlatinumPixel');
  return panel.querySelector('#fr-language').options.length===5&&
   panel.querySelectorAll('.fr-close,[data-workspace-action=dictionary]').length===1&&
   ['#fr-language','.fr-search button','.fr-close','.fr-compare'].every(pixel)&&!pixel('.fr-search input');
 }));
 for(const [lang,word,lemma] of [['grc','λόγου','λόγος'],['la','puellae','puella']]){
  await evaluate(lang=>{
   const picker=document.querySelector('#fr-language');
   picker.value=lang;picker.dispatchEvent(new Event('change'));
  },lang);
  await query("!!document.querySelector('.fr-install button')");
  await click('.fr-install button');
  await query("!!document.querySelector('.classical-forms')");
  await evaluate(value=>{document.querySelector('.fr-search input').value=value;document.querySelector('.fr-search').requestSubmit();},word);
  await query("!!document.querySelector('.classical-forms h3')");
  assert.equal(await evaluate(()=>document.querySelector('.classical-forms h3').textContent),lemma);
  await shot(lang);
  // Capture the exact string sent to the clipboard, without touching the
  // user's system clipboard or converting NFD to NFC in the test.
  const text=(lang==='grc'?'ἀρχῇ':'fātō').normalize('NFD');
  await evaluate(value=>{
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async raw=>{window.copiedForm=raw;}}});
   document.querySelector('.fr-search input').value=value;document.querySelector('.fr-search').requestSubmit();
  },text);
  await query("document.querySelector('.classical-forms > button')?.textContent.includes("+JSON.stringify(text)+")");
  await click('.classical-forms > button');
  assert.equal(await evaluate(()=>window.copiedForm),text);
  await evaluate(()=>{delete navigator.clipboard;delete window.copiedForm;});
  await evaluate(value=>{document.querySelector('.fr-search input').value=value;document.querySelector('.fr-search').requestSubmit();},lang==='grc'?'ἦν':'fātō');
  await query("!!document.querySelector('.classical-forms[data-reading=multiple]')");
  await evaluate(()=>{document.querySelector('.fr-search input').value='zzzzzz';document.querySelector('.fr-search').requestSubmit();});
  await query("!!document.querySelector('.classical-forms[data-reading=missing] .fr-message')");
 }
 console.log('Platinum UI: mobile shelf, replay, undo, achievements, manual card, reading and both morphology modules OK');
}
