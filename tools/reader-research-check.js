import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
export async function checkResearch({send,evaluate,query,click,profile}){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await send('Page.enable');
  await click('#reader-open');
  await query('!document.querySelector("#reader-panel").hidden');
  await evaluate(()=>setTimeout(()=>document.querySelector('#reader-biblio').click(),0));
  for(const promptText of ['G. W. F. Hegel','Test edition, preface']){
    for(let i=0;i<30;i++){try{await send('Page.handleJavaScriptDialog',{accept:true,promptText});break;}catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,50));}}
  }
  await query('JSON.parse(localStorage.getItem("reader-library-v1")||"{}").documents?.[0]?.author==="G. W. F. Hegel"');

  const source='Das Wahre ist das Ganze. Geist und Vernunft.';
  await evaluate(text=>{const e=document.querySelector('#reader-text');e.value=text;e.dispatchEvent(new Event('input',{bubbles:true}));},source);
  await click('#reader-edit');
  await query('document.querySelector("#reader-page").textContent.includes("Geist und Vernunft")');
  await evaluate(()=>{
    const words=[...document.querySelectorAll('#reader-page .reader-word')];
    const r=document.createRange();r.setStart(words.find(w=>w.textContent==='Geist').firstChild,0);
    r.setEnd(words.find(w=>w.textContent==='Vernunft').firstChild,8);
    const s=getSelection();s.removeAllRanges();s.addRange(r);
  });
  await query('!document.querySelector(".reader-research button:nth-child(2)").disabled');
  await click('.reader-research button:nth-child(1)');
  await query('document.querySelector("#reader-lookup p").textContent.includes("Geist und Vernunft")');
  await query('!document.querySelector(".reader-research button:nth-child(2)").disabled');

  await evaluate(()=>setTimeout(()=>document.querySelector('.reader-research button:nth-child(2)').click(),0));
  for(let i=0;i<30;i++){try{await send('Page.handleJavaScriptDialog',{accept:true,promptText:'Begriff und Zusammenhang'});break;}catch(e){if(i===29)throw e;await new Promise(r=>setTimeout(r,50));}}
  await query('document.querySelector(".reader-notes blockquote")?.textContent==="Geist und Vernunft"');
  assert.equal(await evaluate(()=>document.querySelector('.reader-notes p').textContent),'Begriff und Zusammenhang');
  assert.equal(await evaluate(()=>CSS.highlights.get('reader-citations')?.size),1);
  await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:profile});
  await click('.reader-notes-head button:first-of-type');
  let markdown='';
  for(let i=0;i<60;i++){try{markdown=await readFile(path.join(profile,'slovar-research.md'),'utf8');break;}catch{await new Promise(r=>setTimeout(r,50));}}
  assert.match(markdown,/> Geist und Vernunft/);
  assert.match(markdown,/Begriff und Zusammenhang/);
  assert.match(markdown,/G\. W\. F\. Hegel/);
  assert.match(markdown,/Test edition, preface/);
  await send('Page.reload',{ignoreCache:true});
  await query('document.querySelector(".reader-research button:nth-child(3)")?.textContent==="Заметки (1)"');
  await click('.reader-research button:nth-child(3)');
  await query('document.querySelector(".reader-notes blockquote")?.textContent==="Geist und Vernunft"');
  assert.equal(await evaluate(()=>CSS.highlights.get('reader-citations')?.size),1);
  await click('#reader-edit');
  await evaluate(()=>{const e=document.querySelector('#reader-text');e.value='Prefix '+e.value;e.dispatchEvent(new Event('input',{bubbles:true}));});
  await click('#reader-edit');
  await query('document.querySelector(".reader-notes small")?.textContent.includes("привязка требует проверки")');
  assert.equal(await evaluate(()=>document.querySelector('.reader-notes blockquote').textContent),'Geist und Vernunft');
  assert.equal(await evaluate(()=>CSS.highlights.has('reader-citations')),false);
  assert.equal(await evaluate(()=>document.querySelector('.reader-notes article button').disabled),true);
  console.log('Reader research: selection, IndexedDB persistence, highlights and stale anchor protection OK');
}
