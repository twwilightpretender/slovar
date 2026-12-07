import assert from 'node:assert/strict';
export async function checkTableaux({send,evaluate,query,click}){
 const data={items:[],files:[process.env.SLOVAR_ROBERT_FOLDER],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query("window.__dbg.state.ready&&window.__dbg.state.sources.length===1");
 await evaluate(()=>window.__dbg.show('algèbre'));
 await query("document.querySelector('.card .body')?.shadowRoot?.querySelectorAll('[data-tableau]').length===2");
 const titles=await evaluate(()=>[...document.querySelector('.card .body').shadowRoot.querySelectorAll('[data-tableau]')].map(e=>e.dataset.tableau));
 assert.ok(titles.includes("Mots français d'origine arabe"));assert.ok(titles.includes("Noms de sciences et d'activités à caractère scientifique"));
 const i=await evaluate(async()=>{const {sources,thematicGeneration:g}=window.__dbg.state;return (await window.__dbg.call({t:'robert-tableaux',generation:g,sourceId:sources[0].id})).index});
 console.log('TABLEAUX',JSON.stringify({scanned:i.scanned,failed:i.failed,groups:i.groups.length,arabic:i.groups.find(g=>g.title==="Mots français d'origine arabe").words.length,sciences:i.groups.find(g=>g.title==="Noms de sciences et d'activités à caractère scientifique").words.length}));
 assert.equal(i.scanned,83373);assert.equal(i.failed,0);assert.equal(i.groups.length,48);assert.equal(i.groups.find(g=>g.title==="Mots français d'origine arabe").words.length,423);assert.equal(i.groups.find(g=>g.title==="Noms de sciences et d'activités à caractère scientifique").words.length,210);
 await evaluate(()=>document.querySelector('.card .body').shadowRoot.querySelector('[data-tableau]').click());
 await query("document.querySelector('.tableaux-detail h4')?.textContent===\"Mots français d'origine arabe\"");
 assert.equal(await evaluate(()=>document.querySelectorAll('.tableaux-words button').length),100);
 await evaluate(()=>{const e=document.querySelector('[aria-label="Фильтр слов таблицы"]');e.value='algebre';e.dispatchEvent(new Event('input'));});
 assert.deepEqual(await evaluate(()=>[...document.querySelectorAll('.tableaux-words button')].map(b=>b.textContent)),['algèbre']);
 await evaluate(()=>document.querySelector('.tableaux-detail button').click());
 await query("document.querySelectorAll('.tableaux-group').length===48");
 await evaluate(()=>{const e=document.querySelector('[aria-label="Поиск по таблицам"]');e.value='algèbre';e.dispatchEvent(new Event('input'));});
 assert.ok(await evaluate(()=>document.querySelector('.tableaux-list').textContent.includes("Mots français d'origine arabe")));
 await evaluate(()=>[...document.querySelectorAll('.tableaux-group')].find(e=>e.textContent.startsWith("Mots français d'origine arabe")).click());
 await evaluate(()=>{const e=document.querySelector('[aria-label="Фильтр слов таблицы"]');e.value='abricot';e.dispatchEvent(new Event('input'));document.querySelector('.tableaux-words button').click();});
 await query("document.querySelector('.result h1')?.textContent==='abricot'&&document.querySelector('.card .body')?.shadowRoot?.querySelector('[data-tableau]')");
 await evaluate(()=>[...document.querySelectorAll('.result > button')].find(b=>b.textContent.startsWith('← Tableaux')).click());
 await query("document.querySelector('.tableaux-detail h4')?.textContent===\"Mots français d'origine arabe\"");
 await click('.fr-close');await click('#fr-open');await query("!!document.querySelector('[data-section=tableaux]')");
 await click('[data-section=tableaux]');await query("document.querySelectorAll('.tableaux-group').length===48");
 for(const width of [320,390,768,1450]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<768});
 await query('innerWidth==='+width);
 assert.ok(await evaluate(()=>{const p=document.querySelector('.fr-content');return p.scrollWidth<=p.clientWidth+2;}),'overflow '+width);
 }
 console.log('Tableaux: full index, exact links, accent-insensitive search, source entry navigation, independent profile access, responsive widths OK');
}
