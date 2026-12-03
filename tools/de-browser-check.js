import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
export async function checkGerman({send,evaluate,query,click,enter,profile}){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:900,deviceScaleFactor:1,mobile:false});
  await click('#de-open');
  await enter('#fr-panel input','Häusern');
  await query('document.querySelector(".fr-install h3")?.textContent==="Немецкий пакет"');
  await click('.fr-install button');
  const lookup=async(word,lemma)=>{
    await enter('#fr-panel input',word);
    await query('document.querySelector(".de-entry[data-lemma="+JSON.stringify('+JSON.stringify(lemma)+')+"] .fr-query-label")?.textContent.includes('+JSON.stringify(word)+')');
  };
  await query('document.querySelector(".de-entry[data-lemma=Haus]")?.textContent.includes("Dativ")');
  assert.match(await evaluate(()=>document.querySelector('.de-entry[data-lemma=Haus] h3').textContent),/das Haus/);
  await click('[data-section=declension]');
  await query('document.querySelector(".de-entry[data-lemma=Haus] .de-table").innerText.includes("den Häusern")');
  if(process.env.SLOVAR_SCREENSHOTS){
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'de-noun.png'),Buffer.from(data,'base64'));
  }
  await lookup('Gedankens','Gedanke');
  await query('document.querySelector(".de-entry[data-lemma=Gedanke] .fr-morph").textContent.includes("Genitiv")');
  await lookup('Band','Band');
  assert.deepEqual(await evaluate(()=>[...document.querySelectorAll('.de-entry[data-lemma=Band] h3')].map(e=>e.textContent).sort()),['das Band','der Band','die Band']);
  await lookup('wäre','sein');
  await click('[data-section=conjugation]');
  await query('Array.from(document.querySelectorAll(".de-entry[data-lemma=sein] table")).some(t=>t.getAttribute("aria-label")==="Konjunktiv II"&&t.innerText.includes("wäre"))');
  await lookup('aufgestanden','aufstehen');
  await query('document.querySelector(".de-entry[data-lemma=aufstehen] .fr-morph").textContent.includes("Partizip II")');
  await lookup('steht auf','aufstehen');
  await click('[data-section=conjugation]');
  await query('Array.from(document.querySelectorAll(".de-entry[data-lemma=aufstehen] table")).some(t=>t.getAttribute("aria-label")==="Indikativ · Präsens"&&t.innerText.includes("steht auf"))');
  if(process.env.SLOVAR_SCREENSHOTS){
    await click('.fr-expand');
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'de-verb.png'),Buffer.from(data,'base64'));
    await click('.fr-expand');
  }
  await lookup('Ich habe verstanden','verstehen');
  await query('Array.from(document.querySelectorAll(".de-entry[data-lemma=verstehen] table")).some(t=>t.getAttribute("aria-label")==="Perfekt · haben"&&t.innerText.includes("habe verstanden"))');
  await lookup('ich bin aufgestanden','aufstehen');
  await query('Array.from(document.querySelectorAll(".de-entry[data-lemma=aufstehen] table")).some(t=>t.getAttribute("aria-label")==="Perfekt · sein"&&t.innerText.includes("bin aufgestanden"))');
  await lookup('warten','warten');
  await click('[data-section=government]');
  await query('document.querySelector(".de-entry[data-lemma=warten] .de-government").innerText.includes("auf + Akkusativ")');
  await query('document.querySelector(".de-entry[data-lemma=warten] .de-government").innerText.includes("UD German GSD")');
  await lookup('ihm','er');
  await click('[data-section=declension]');
  await query('document.querySelector(".de-entry[data-lemma=er] .de-table").innerText.includes("ihm")');
  await lookup('einem','ein');
  await query('document.querySelector(".de-entry[data-lemma=ein] .fr-morph").textContent.includes("Dativ")');
  await lookup('besser','gut');
  await click('[data-section=declension]');
  await query('document.querySelector(".de-entry[data-lemma=gut] table[aria-label=Komparation]").innerText.includes("am besten")');
  await query('Array.from(document.querySelectorAll(".de-entry[data-lemma=gut] table")).some(t=>t.getAttribute("aria-label").startsWith("Gemischt")&&t.innerText.includes("gutes"))');
  await query('Array.from(document.querySelectorAll(".de-entry[data-lemma=gut] table")).some(t=>t.getAttribute("aria-label").startsWith("Schwach")&&t.innerText.includes("guten"))');
  if(process.env.SLOVAR_SCREENSHOTS){
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'de-adjective.png'),Buffer.from(data,'base64'));
  }
  await click('[data-profile-language=fr]');
  await query('document.querySelector("#fr-open").getAttribute("aria-expanded")==="true" && document.querySelector("#de-open").getAttribute("aria-expanded")==="false"');
  assert.equal(await evaluate(()=>document.querySelector('#fr-panel input').value),'besser');
  await click('[data-profile-language=de]');
  await query('document.querySelector("#de-open").getAttribute("aria-expanded")==="true"');
  assert.equal(await evaluate(()=>document.querySelector('[data-profile-language=de]').getAttribute('aria-pressed')),'true');
  await lookup('Häusern','Haus');
  await click('.fr-close');
  // Simulate ordinary German dictionary without the inflected headword.
  const fixture=path.join(profile,'de-synthetic.gls');
  await writeFile(fixture,'### Glossary section:\nHaus\nsynthetic German dictionary article\n');
  const drag={items:[],files:[fixture],dragOperationsMask:1};
  for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data:drag});
  await query('window.__dbg?.state.ready && window.__dbg.state.status.some(s=>s.s==="ready")');
  await click('#reader-open');
  await click('#reader-german');
  await evaluate(()=>{const t=document.querySelector('#reader-text');t.value='Häusern';t.dispatchEvent(new Event('input',{bubbles:true}));});
  await click('#reader-edit');
  await click('#reader-page .reader-word');
  await query('document.querySelector("#reader-lookup button")?.textContent.includes("Haus")');
  await click('#reader-lookup button');
  await query('document.querySelector("#out .card .body")?.shadowRoot?.textContent.includes("synthetic German dictionary article")');
  await click('#reader-close');
  // Offline app reload: German package is independent from French.
  await send('Network.enable');
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await send('Page.reload');
  await query('!!document.querySelector("#de-open")');
  await click('#de-open');
  await lookup('begriffen','begreifen');
  await query('document.querySelector(".de-entry[data-lemma=begreifen] .fr-morph").textContent.includes("Partizip II")');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await query('document.querySelector(".workspace").dataset.profile==="expanded"');
  assert.ok(await evaluate(()=>document.querySelector('#fr-panel').getBoundingClientRect().width<=innerWidth+1));
  if(process.env.SLOVAR_SCREENSHOTS){
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'de-mobile.png'),Buffer.from(data,'base64'));
  }
  await click('.fr-close');
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  console.log('German profile: offline package, casing, homonyms, noun/adjective paradigms, irregular verbs, separated forms, reader lemma lookup and mobile OK');
}
