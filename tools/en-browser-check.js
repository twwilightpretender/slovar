import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

export async function checkEnglish({send,evaluate,query,click,enter,profile,url,failEnglish,advanceEnglish}){
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 await query('innerWidth===1450 && typeof document.querySelector("#en-open")?.onclick==="function"');
 await evaluate(async()=>{await document.fonts.ready;});
 const errors=()=>evaluate(()=>window.__enErrors||[]);
 await evaluate(()=>{window.__enErrors=[];addEventListener('unhandledrejection',e=>window.__enErrors.push(String(e.reason?.stack||e.reason)));addEventListener('error',e=>window.__enErrors.push(String(e.error?.stack||e.message)));});
 await click('#en-open');
 try {
  await query('document.querySelector("#fr-panel").dataset.language==="en" && document.querySelector(".fr-install h3")?.textContent==="Английский пакет"');
 } catch(error) {
  console.error(await evaluate(()=>({
   language:document.querySelector('#fr-panel')?.dataset.language,
   expanded:document.querySelector('#en-open')?.getAttribute('aria-expanded'),
   result:document.querySelector('.fr-result')?.textContent?.slice(0,200),
   errors:window.__enErrors,
  })));
  throw error;
 }
 assert.equal(await evaluate(()=>document.querySelector('#en-open').getAttribute('aria-expanded')),'true');
 const marker=()=>evaluate(async()=>{const c=await caches.open('slovar-en-pack-v1');return (await c.match(new URL('en/.active',location.href)))?.text()??null;});
 assert.equal(await marker(),null);
 await enter('#fr-panel input','understood');
 await click('.fr-install button');
 await query('document.querySelector(".en-entry[data-lemma=understand][data-pos=V] .fr-query-label")?.textContent.includes("understood")');
 const release=await marker();assert.match(release,/^[a-f0-9]{64}$/);
 const lookup=async(word,lemma,pos)=>{
   await enter('#fr-panel input',word);
   await query('Array.from(document.querySelectorAll(".en-entry")).some(e=>e.dataset.lemma==='+JSON.stringify(lemma)+'&&e.dataset.pos==='+JSON.stringify(pos)+'&&e.querySelector(".fr-query-label").textContent.includes('+JSON.stringify(word)+'))');
   return evaluate((l,p)=>{const a=[...document.querySelectorAll('.en-entry')].find(e=>e.dataset.lemma===l&&e.dataset.pos===p);return {reading:a.querySelector('.fr-morph').textContent,table:[...a.querySelectorAll('table th,table td')].map(e=>e.textContent).join(' '),heading:a.querySelector('header').textContent};},lemma,pos);
 };
 let a=await lookup('understood','understand','V');
 assert.match(a.reading,/Past Simple/);assert.match(a.reading,/Past Participle/);
 assert.match(a.table,/understands/);assert.match(a.table,/understanding/);
 await click('[data-section=conjugation]');
 await query('document.querySelector(".en-entry[data-lemma=understand] table").getClientRects().length>0');
 // A single English paradigm must span its entire grid, including when
 // the note occupies a full-width grid row (which retains auto-fit tracks).
 await click('.fr-expand');
 await query('document.querySelector(".workspace").dataset.profile==="expanded"');
 for(const width of [1450,1100,844,390,320]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:950,deviceScaleFactor:1,mobile:width<600});
   const size=await evaluate(()=>{
     const grid=document.querySelector('.en-entry[data-lemma=understand] .de-paradigms');
     const detail=grid.querySelector('.de-paradigm'),wrap=detail.querySelector('.de-table-wrap'),table=detail.querySelector('table');
     return {grid:grid.getBoundingClientRect().width,detail:detail.getBoundingClientRect().width,tracks:getComputedStyle(grid).gridTemplateColumns,table:table.getBoundingClientRect().width,wrap:wrap.clientWidth,scroll:wrap.scrollWidth};
   });
   console.log('English conjugation width',width,size);
   assert.ok(size.grid>0&&Math.abs(size.grid-size.detail)<2,'English paradigm must fill available width: '+JSON.stringify(size));
   assert.ok(size.scroll<=size.wrap+1,'English table must not overflow: '+JSON.stringify(size));
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 await click('.fr-expand');
 a=await lookup('went','go','V');assert.match(a.table,/gone/);assert.match(a.table,/going/);
 a=await lookup('ran','run','V');assert.match(a.table,/running/);assert.match(a.table,/ran/);
 a=await lookup('were','be','V');assert.match(a.reading,/Irrealis/);assert.match(a.table,/\bam\b/);assert.match(a.table,/\bare\b/);
 a=await lookup('lied','lie','V');assert.match(a.table,/lain/);assert.match(a.table,/tell an untruth/);
 a=await lookup('led','lead','V');assert.match(a.reading,/Past Simple/);
 a=await lookup('children','child','N');assert.match(a.reading,/Plural/);assert.match(a.table,/children/);
 a=await lookup('analyses','analysis','N');assert.match(a.table,/analyses/);
 a=await lookup('better','good','ADJ');assert.match(a.table,/best/);
 await query('Array.from(document.querySelectorAll(".en-entry")).some(e=>e.dataset.lemma==="well"&&e.dataset.pos==="ADV")');
 a=await lookup('learnt','learn','V');assert.match(a.table,/learned/);assert.match(a.table,/learnt/);
 a=await lookup('travelled','travel','V');assert.match(a.table,/traveled/);assert.match(a.table,/travelling/);
 a=await lookup('whom','who','PRON');assert.match(a.table,/whose/);
 a=await lookup('could','can','MODAL');assert.match(a.reading,/модальная форма/i);
 a=await lookup('canned','can','V');assert.match(a.table,/canning/);assert.doesNotMatch(a.table,/could/);
 await enter('#fr-panel input','zzunknownzzform');
 await query('document.querySelector(".fr-result").textContent.includes("Нет подтверждённого разбора")');
 await enter('#fr-panel input','countable');
 await query('document.querySelector(".fr-result").textContent.includes("countable")&&!document.querySelector(".fr-result").textContent.startsWith("Разбор…")');
 const bad=await evaluate(()=>[...document.querySelectorAll('.en-entry')].filter(e=>e.querySelector('.fr-morph').textContent.includes('Plural')&&e.dataset.lemma!=='countable').length);assert.equal(bad,0);
 console.log('English real pack: irregular verbs, be, lie, lead, nouns, comparison ambiguity, variants, pronouns, modals, filtered metadata and unknown words OK');
 // Updating to a manifest whose data don't match the hash must keep the active release.
 await evaluate(()=>{document.querySelector('.fr-sources').open=true;});
 advanceEnglish(true);
 failEnglish(true);
 await click('.fr-update');
 await query('document.querySelector(".fr-status").textContent.includes("Не удалось обновить пакет")');
 assert.equal(await marker(),release);
 failEnglish(false);advanceEnglish(false);
 await lookup('written','write','V');
 await click('[data-en-notice="NOTICE.txt"]');
 await query('document.querySelector(".en-notice-text").textContent.includes("CC BY-SA 3.0")');
 await click('[data-en-notice="AGID-README.txt"]');
 await query('document.querySelector(".en-notice-text").textContent.includes("Copyright 2000-2016 by Kevin Atkinson")');
 // Shared language controls and focus, including old languages.
 await click('[data-profile-language=fr]');
 await query('document.querySelector("#fr-open").getAttribute("aria-expanded")==="true" && document.querySelector("#en-open").getAttribute("aria-expanded")==="false"');
 await click('[data-profile-language=de]');
 await query('document.querySelector("#de-open").getAttribute("aria-expanded")==="true"');
 await click('[data-profile-language=en]');
 await query('document.querySelector("#en-open").getAttribute("aria-expanded")==="true" && document.querySelector("#de-open").getAttribute("aria-expanded")==="false"');
 await lookup('written','write','V');
 if(process.env.SLOVAR_SCREENSHOTS){
   await click('[data-section=conjugation]');await click('.fr-expand');
   await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'en-verb.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
   await click('.fr-expand');
 }
 await click('.fr-close');
 // Test ordinary reader fallback only when a surface form is absent in dictionaries.
 const fixture=path.join(profile,'en-synthetic.gls');await writeFile(fixture,'### Glossary section:\nunderstand\nSynthetic English dictionary article\n\nchild\nSynthetic child article\n');
 const drag={items:[],files:[fixture],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data:drag});
 await query('window.__dbg.state.ready');
 await click('#reader-open');await click('#reader-english');
 await evaluate(()=>{const t=document.querySelector('#reader-text');t.value='understood children';t.dispatchEvent(new Event('input',{bubbles:true}));});
 await query('localStorage.getItem("reader-text-v1")==="understood children"');
 await click('#reader-edit');
 await query('document.querySelector("#reader-page").lang==="en"');
 await click('#reader-page .reader-word');
 await query('Array.from(document.querySelectorAll("#reader-lookup button")).some(b=>b.textContent.startsWith("understand ·"))');
 await evaluate(()=>[...document.querySelectorAll('#reader-lookup button')].find(b=>b.textContent.startsWith('understand ·')).click());
 await query('document.querySelector("#out .card .body")?.shadowRoot?.textContent.includes("Synthetic English dictionary article")');
 await click('#reader-close');
 assert.equal(await evaluate(()=>JSON.parse(localStorage.getItem('reader-view-v1')).english),true);
 assert.equal(await evaluate(()=>JSON.parse(localStorage.getItem('reader-view-v1')).french),false);
 await send('Network.enable');
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 // Reload is acknowledged before the new document installs its UI handlers.
 const beforeReload=await evaluate(()=>performance.timeOrigin);
 await send('Page.reload');
 await query(`performance.timeOrigin!==${beforeReload} && !!window.__dbg && !!navigator.serviceWorker.controller`);
 await click('#en-open');await lookup('mice','mouse','N');
 await evaluate(()=>{document.querySelector('.fr-sources').open=true;});
 await click('[data-en-notice="AGID-README.txt"]');
 await query('document.querySelector(".en-notice-text").textContent.includes("Copyright 2000-2016 by Kevin Atkinson")');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await query('document.querySelector(".workspace").dataset.profile==="expanded"');
 assert.ok(await evaluate(()=>{const p=document.querySelector('#fr-panel');return p.getBoundingClientRect().width<=innerWidth+1&&p.scrollWidth<=p.clientWidth+1;}));
 if(process.env.SLOVAR_SCREENSHOTS)await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'en-mobile.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await click('.fr-close');await click('#reader-open');await query('document.querySelector("#reader-page").lang==="en"');
 assert.equal(await evaluate(()=>document.querySelector('#reader-english').checked),true);
 await click('#reader-close');
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 assert.deepEqual(await errors(),[]);
 console.log('English package: verified install, atomic failed update, local notices, shared language tabs, reader lemma choice, offline reload and mobile layout OK');
}
