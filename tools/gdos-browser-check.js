import assert from 'node:assert/strict';
export async function checkGdos({send,evaluate,query}){
 const data={items:[],files:[process.env.SLOVAR_GDOS_FOLDER],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query("window.__dbg.state.ready&&window.__dbg.state.status.some(s=>s.s==='ready')");
 const search=q=>evaluate(q=>window.__dbg.call({t:'search',q,enabled:[true]}),q);
 assert.equal((await search('27q')).items.length,0);
 assert.ok((await search('floozy')).items.some(x=>x.h==='floozy'));
 assert.ok(!(await search('floozy')).items.some(x=>/^[a-z0-9]{7}$/.test(x.h)&&x.h!=='floozie'));
 assert.ok((await search('007')).items.some(x=>x.h==='007'));
 const browse=prefix=>evaluate(prefix=>window.__dbg.call({t:'browse',generation:window.__dbg.state.thematicGeneration,sourceId:window.__dbg.state.sources[0].id,offset:0,prefix,locale:'en'}),prefix);
 assert.equal((await browse('')).total,154710);
 assert.equal((await browse('27q')).total,0);
 const coverage=await evaluate(async()=>{const r=await window.__dbg.call({t:'coverage',generation:window.__dbg.state.thematicGeneration,sourceIds:[window.__dbg.state.sources[0].id],words:[{word:'floozy'},{word:'27qxvjq'},{word:'sources_6595'}],detail:true});return {matches:[...r.matches],headings:r.headings};});
 assert.deepEqual(coverage.matches,[3,0,0]);assert.equal(coverage.headings[0],'floozy');

 const show=async word=>{await evaluate(w=>window.__dbg.show(w),word);await query("document.querySelector('.result h1')?.textContent==="+JSON.stringify(word)+"&&!!document.querySelector('.body')?.shadowRoot?.querySelector('.gdos-native')");};
 await show('floozy');
 const measured=await evaluate(()=>{const root=document.querySelector('.body').shadowRoot;return {heads:[...root.querySelectorAll('h2.head')].map(e=>e.textContent),quotes:root.querySelectorAll('.quotation').length,controls:root.querySelectorAll('.gdos-controls button').length};});
 console.log('Floozy',JSON.stringify(measured));assert.ok(measured.heads.length>=2&&measured.quotes>0&&measured.controls>0);
 assert.equal(await evaluate(()=>{const root=document.querySelector('.body').shadowRoot;const btn=root.querySelector('.gdos-controls button');btn.click();return root.querySelector('table.gdos-collapsed')!==null;}),true);
 assert.equal(await evaluate(()=>{const root=document.querySelector('.body').shadowRoot;root.querySelector('.gdos-controls button').click();return root.querySelector('table.gdos-collapsed')===null;}),true);
 await show('battle');
 const target=await evaluate(()=>{const root=document.querySelector('.body').shadowRoot;const a=root.querySelector('a.xref[data-w]');if(!a)return null;const t=a.dataset.w;a.click();return t;});
 assert.ok(target);await query("!!document.querySelector('.result h1')&&!/^[a-z0-9]{7}$/.test(document.querySelector('.result h1').textContent)&&document.querySelector('.result h1').textContent!=='battle'");
 console.log('Scoped cross-reference',await evaluate(()=>document.querySelector('.result h1').textContent));
 await show('floozy');
 const bib=await evaluate(()=>{const root=document.querySelector('.body').shadowRoot;const a=root.querySelector('a[data-w^="sources_"]');if(!a)return null;const t=a.dataset.w;a.click();return t;});
 assert.ok(bib);await query("!!document.querySelector('.result h1')&&!document.querySelector('.result h1').textContent.startsWith('sources_')&&document.querySelector('.result h1').textContent!=='floozy'");
 console.log('Bibliography link',await evaluate(()=>document.querySelector('.result h1').textContent));
 await show('floozy');
 for(const width of [390,1280]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});
  await query('innerWidth==='+width);
  const overflow=await evaluate(()=>{const art=document.querySelector('.body').shadowRoot.querySelector('.art');return art.scrollWidth>art.clientWidth+3;});
  assert.equal(overflow,false,'article overflow at '+width);
 }
 console.log('GDoS browser: lexical search, numeric headword, browse, homonyms, toggles, cross-reference and responsive widths OK');
}
