import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
export async function checkArticleOpening({send,evaluate,query,click,enter,key,profile}){
 await send('Runtime.enable');
 await evaluate(()=>{window.__openErrors=[];addEventListener('unhandledrejection',e=>window.__openErrors.push(String(e.reason?.stack||e.reason)));addEventListener('error',e=>window.__openErrors.push(String(e.error?.stack||e.message)));});
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 const roots=JSON.parse(process.env.SLOVAR_ARTICLE_ROOTS||'[]');
 const ordinary=path.join(profile,'ordinary-en-en.gls');
 await writeFile(ordinary,'### Glossary section:\nparler\nSynthetic parler\n\nfaire\nSynthetic faire\n\nGeist\nSynthetic Geist\n\nhello\nSynthetic hello\n');
 const namespace=path.join(profile,'namespace-fr-fr.gls');
 await writeFile(namespace,'### Glossary section:\nparler\n<style>@namespace d url(http://www.apple.com/DTDs/DictionaryService-1.0.rng); .namespace-test {color: rgb(21, 65, 123); background-image:url(https://invalid.example/never.png)}</style><div class="namespace-test">Namespace article</div>\n\nhello\n<style>@layer fixture; .fallback-test { color: red }</style><div class="fallback-test">Fallback article</div>\n');
 const data={items:[],files:[...roots,ordinary,namespace],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query('window.__dbg.state.ready');
 console.log('Library ready',await evaluate(()=>({total:window.__dbg.state.sources.length,ready:window.__dbg.state.status.filter(s=>s.s==='ready').length,errors:window.__openErrors})));
 if(roots.length){
  await click('#en-open');
  await enter('#fr-panel input','understood');
  await query('document.querySelector(".fr-install h3")?.textContent.includes("Английский")');
  await click('.fr-install button');
  await query('document.querySelector(".en-entry[data-lemma=understand][data-pos=V] .fr-query-label")?.textContent.includes("understood")');
  assert.deepEqual(await evaluate(()=>window.__openErrors),[]);
  await click('.fr-close');
  console.log('English package indexed alongside full local dictionary library');
  if(process.env.SLOVAR_ARTICLE_LEXICON==='1'){
   await click('#en-open');
   await enter('#fr-panel input','knowledge');
   await query('!!document.querySelector(".en-entry[data-lemma=knowledge]")');
   await click('[data-section=synonyms]');
   await query('!!document.querySelector(".en-lex-install button")');
   await click('.en-lex-install button');
   await query('!!document.querySelector(".en-wordnet .en-lex-sense")');
   await click('[data-section=semantics]');
   await query('!!document.querySelector(".en-roget-topic")');
   await click('[data-section=collocations]');
   await query('!!document.querySelector(".en-corpus-row")');
   await click('.fr-close');
   console.log('WordNet, Roget and UD loaded alongside full dictionary library');
   if(process.env.SLOVAR_ARTICLE_PLUS==='1'){
    await click('#en-open');await enter('#fr-panel input','record');
    await query('!!document.querySelector(".en-entry[data-lemma=record]")');
    await click('[data-section=phonetics]');
    await query('!!document.querySelector("[data-profile-section=phonetics] .en-plus-install button")');
    await click('[data-profile-section=phonetics] .en-plus-install button');
    await query('!!document.querySelector(".en-phonetic-row")');
    await click('[data-section=derivation]');await enter('#fr-panel input','concept');
    await query('!!document.querySelector(".en-morphy-edge")');
    await click('[data-section=government]');await enter('#fr-panel input','persuade');
    await query('!!document.querySelector(".en-vn-membership")');
    await click('[data-section=academic]');await enter('#fr-panel input','concept');
    await query('!!document.querySelector(".en-akl-hit")');
    await click('.fr-close');
    console.log('All advanced English shards indexed alongside full dictionary library');
   }

  }
 }

 await enter('#q','parler');
 await query('document.querySelector("#out h1")?.textContent==="parler" && [...document.querySelectorAll("#out .body")].some(h=>h.shadowRoot?.querySelector(".namespace-test"))');
 const namespaceResult=await evaluate(()=>{
   const root=[...document.querySelectorAll('#out .body')].find(h=>h.shadowRoot?.querySelector('.namespace-test')).shadowRoot;
   const node=root.querySelector('.namespace-test');
   return {color:getComputedStyle(node).color,background:getComputedStyle(node).backgroundImage,css:[...root.querySelectorAll('style')].map(e=>e.textContent).join('\n'),errors:window.__openErrors};
 });
 assert.equal(namespaceResult.color,'rgb(21, 65, 123)');
 assert.equal(namespaceResult.background,'none');
 assert.match(namespaceResult.css,/@namespace d url\("http:\/\/www\.apple\.com\//);
 assert.deepEqual(namespaceResult.errors,[]);
 await click('#home-button');
 // Force the CSSOM to reject an unrelated rule removal. Only that stylesheet
 // may be lost, never the article text or all results.
 await evaluate(()=>{window.__deleteRule=CSSStyleSheet.prototype.deleteRule;CSSStyleSheet.prototype.deleteRule=function(){throw new DOMException('Synthetic CSSOM failure','InvalidStateError');};});
 try{
   await enter('#q','hello');
   await query('document.querySelector("#out h1")?.textContent==="hello" && [...document.querySelectorAll("#out .body")].some(h=>h.shadowRoot?.querySelector(".fallback-test"))');
   assert.ok(await evaluate(()=>[...document.querySelectorAll('#out .body')].some(h=>h.shadowRoot?.textContent.includes('Synthetic hello'))));
   assert.deepEqual(await evaluate(()=>window.__openErrors),[]);
 }finally{await evaluate(()=>{CSSStyleSheet.prototype.deleteRule=window.__deleteRule;});}
 await click('#home-button');

 const inspect=()=>evaluate(()=>({heading:document.querySelector('#out h1')?.textContent,cards:document.querySelectorAll('#out .card').length,home:!!document.querySelector('.home-dashboard'),outHidden:document.querySelector('#out').hidden,errors:window.__openErrors,reader:document.querySelector('.workspace').dataset.reader,profile:document.querySelector('.workspace').dataset.profile,query:document.querySelector('#q').value,visible:document.querySelector('#out').getClientRects().length,scope:document.querySelector('#scope button.on')?.textContent,settings:[localStorage.getItem('unifont'),localStorage.getItem('unicolor')]}));
 for(const [font,color] of [[false,false],[true,true]]){
   await evaluate(([font,color])=>{for(const [id,value] of [['unifont',font],['unicolor',color]]){const el=document.getElementById(id);el.checked=value;el.dispatchEvent(new Event('change'));}},[font,color]);
   for(const word of roots.length?['parler','faire','Geist','hello','être','prendre']:['parler','faire','Geist','hello']){
    try{
      await enter('#q',word);
      await query('document.querySelector("#out h1") && !document.querySelector(".home-dashboard") && document.querySelectorAll("#out .card").length>0');
      const info=await inspect();console.log('OPEN',word,font,color,JSON.stringify(info));
      assert.ok(info.visible);assert.deepEqual(info.errors,[]);
      await click('#home-button');
    }catch(e){console.log('FAILED',word,JSON.stringify(await inspect()));throw e;}
   }
 }
 console.log('Real mixed dictionary opening check OK');
}
