import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
export async function checkEnglishLexicon({send,evaluate,query,click,enter,profile,failLexicon}){
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 const roots=[process.env.SLOVAR_EN_USAGE_ROOT,process.env.SLOVAR_EN_THESAURI_ROOT].filter(Boolean);
 const fixture=path.join(profile,'ordinary-en-en.gls');
 await writeFile(fixture,'### Glossary section:\nknowledge\nTest article\n\nknow\nTest lemma\n');
 const data={items:[],files:[...roots,fixture],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query('window.__dbg?.state.ready');
 await evaluate(()=>{window.__lexErrors=[];addEventListener('unhandledrejection',e=>window.__lexErrors.push(String(e.reason)));addEventListener('error',e=>window.__lexErrors.push(String(e.message)));});
 await click('#en-open');await enter('#fr-panel input','knowledge');
 await query('document.querySelector(".fr-install h3")?.textContent==="Английский пакет"');await click('.fr-install button');
 await query('!!document.querySelector(".en-entry[data-lemma=knowledge]")');
 const current=selector=>'!!document.querySelector('+JSON.stringify('[data-profile-section]:not([hidden]) '+selector)+')';
 const section=async(name)=>{await click('[data-section='+name+']');await query('document.querySelector("[data-section='+name+']").getAttribute("aria-pressed")==="true"');};
 await section('synonyms');
 await query(current('.en-lex-install'));
 if(roots.length){
  await query('document.querySelectorAll(".fr-thesaurus-source").length>=2');
  const local=await evaluate(()=>[...document.querySelectorAll('.fr-thesaurus-source')].map(e=>({title:e.querySelector('summary').textContent,groups:e.querySelectorAll('.fr-thesaurus-sense').length,examples:e.querySelectorAll('.fr-thesaurus-example').length,original:e.querySelectorAll('.fr-thesaurus-original').length})));
  console.log('Local synonyms',local);
  assert.ok(local.some(x=>/Merriam/i.test(x.title)&&x.groups>0&&x.examples>0&&x.original>0));
  assert.ok(local.some(x=>/Longman/i.test(x.title)&&x.groups>0&&x.original>0));
 }
 const active=()=>evaluate(async()=>{const c=await caches.open('slovar-en-lex-v1');return (await c.match(new URL('en-lex/.active',location.href)))?.text()??null;});
 assert.equal(await active(),null);
 await click('[data-profile-section=synonyms] .en-lex-install button');
 await query(current('.en-wordnet .en-lex-sense'));
 assert.match(await evaluate(()=>document.querySelector('[data-profile-section=synonyms] .en-wordnet').textContent),/cognition/);
 const installed=await active();assert.ok(installed);assert.equal(Object.keys(JSON.parse(installed)).length,8);
 await section('semantics');try{await query(current('.en-roget-topic[data-topic="490"]'));}catch(e){console.error(await evaluate(()=>document.querySelector('[data-profile-section=semantics]')?.textContent.slice(0,800)));throw e;}
 await click('[data-topic="490"] summary');await query(current('.en-roget-topic[data-topic="490"] .en-roget-text'));
 assert.ok(await evaluate(()=>document.querySelector('[data-topic="490"] .en-roget-text').textContent.length>100));
 if(roots.length)await query('!!document.querySelector(".en-local-activator .en-usage-source")');
 const ref=await evaluate(()=>document.querySelector('[data-topic="490"] .en-lex-relations button')?.textContent);
 assert.ok(ref);
 await click('[data-topic="490"] .en-lex-relations button');
 await query('document.querySelector("#fr-panel input").value.startsWith("#")');
 await query(current('.en-roget-topic'));
 await enter('#fr-panel input','knowledge');
 await query('document.querySelector("[data-profile-section=semantics] .en-lex-query select")?.value==="knowledge"');
 await query(current('.en-roget-topic[data-topic="490"]'));

 await query(current('.en-wordnet .en-lex-relations'));
 await section('collocations');try{await query(current('.en-corpus-row'));}catch(e){console.error(await evaluate(()=>({input:document.querySelector('#fr-panel input').value,sections:[...document.querySelectorAll('.fr-sections button')].map(b=>[b.dataset.section,b.getAttribute('aria-pressed')]),text:document.querySelector('[data-profile-section=collocations]')?.textContent.slice(0,2000),errors:window.__lexErrors})));throw e;}
 if(roots.length){
  await query('document.querySelectorAll("[data-profile-section=collocations] .en-usage-source").length>=3');
  const local=await evaluate(()=>[...document.querySelectorAll('[data-profile-section=collocations] .en-usage-source')].map(e=>({title:e.querySelector('summary').textContent,groups:e.querySelectorAll('.en-usage-group').length,examples:e.querySelectorAll('.en-usage-example').length,patterns:e.querySelectorAll('.en-usage-pattern').length,coll:e.querySelectorAll('.en-usage-collocation').length})));
  console.log('Local collocations',local);
  assert.ok(local.some(x=>/Oxford/i.test(x.title)&&x.coll>0&&x.examples>0));
  assert.ok(local.some(x=>/BBI/i.test(x.title)&&x.patterns>0));
  assert.ok(local.some(x=>/Combinatory|сочетаемости/i.test(x.title)&&x.coll>0));
 }
 await section('government');await enter('#fr-panel input','depend');
 await query('Array.from(document.querySelectorAll("[data-profile-section=government] .en-corpus-row summary")).some(e=>e.textContent.includes("on"))');
 await section('derivation');await enter('#fr-panel input','know');
 await query('Array.from(document.querySelectorAll("[data-profile-section=derivation] .en-lex-word")).some(e=>e.textContent==="knower")');
 await section('phrases');await enter('#fr-panel input','take');
 await query('Array.from(document.querySelectorAll("[data-profile-section=phrases] .en-multiword .en-lex-word")).some(e=>e.textContent==="take off")');
 await query('Array.from(document.querySelectorAll("[data-profile-section=phrases] .en-corpus-row summary")).some(e=>e.textContent.includes("off"))');
 // Multiword queries without a morphology analysis still have lexical sections.
 await enter('#fr-panel input','take off');
 await query(current('.en-wordnet .en-lex-sense'));
 await section('synonyms');await enter('#fr-panel input','understood');
 await query('Array.from(document.querySelectorAll("[data-profile-section=synonyms] select option")).some(e=>e.value==="understand")');
 await evaluate(()=>{const s=document.querySelector('[data-profile-section=synonyms] select');s.value='understand';s.dispatchEvent(new Event('change'));});
 await query('document.querySelector("[data-profile-section=synonyms] .en-wordnet .en-lex-sense summary")?.textContent.startsWith("understand")');
 // Failed update leaves the last verified release intact.
 await evaluate(()=>{document.querySelector('[data-profile-section=synonyms] .en-lex-notices').open=true;});
 failLexicon(true);
 await click('[data-profile-section=synonyms] .en-lex-notices > button');
 await query('document.querySelector("[data-profile-section=synonyms] .en-lex-notices").textContent.includes("Не удалось обновить")');
 assert.equal(await active(),installed);
 failLexicon(false);

 assert.deepEqual(await evaluate(()=>window.__lexErrors),[]);
 // Mobile section switch and offline reload of both installed packages.
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await query('document.querySelector(".workspace").dataset.profile==="expanded"');
 assert.ok(await evaluate(()=>{const p=document.querySelector('#fr-panel');return p.scrollWidth<=p.clientWidth+1;}));
 await send('Network.enable');
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await send('Page.reload');await query('!!navigator.serviceWorker.controller && !!document.querySelector("#en-open")');
 await click('#en-open');await enter('#fr-panel input','knowledge');await query('!!document.querySelector(".en-entry[data-lemma=knowledge]")');
 await section('semantics');await query(current('.en-roget-topic[data-topic="490"]'));
 await section('synonyms');await query(current('.en-wordnet .en-lex-sense'));
 await section('collocations');await query(current('.en-corpus-row'));
 await evaluate(()=>{document.querySelector('[data-profile-section=collocations] .en-lex-notices').open=true;});
 await evaluate(()=>[...document.querySelectorAll('[data-profile-section=collocations] .en-lex-notices button')].find(e=>e.textContent==='WORDNET-LICENSE.txt').click());
 await query('document.querySelector("[data-profile-section=collocations] .en-notice-text").textContent.includes("Princeton WordNet")');
 await click('.fr-close');
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 console.log('English lexical extension: local structure, WordNet senses, Roget topics, corpus relations, derivation, multiword verbs, lemma choice, atomic update, offline notices and mobile OK');
}
