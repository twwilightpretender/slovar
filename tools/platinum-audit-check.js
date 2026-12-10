import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';

export async function checkPlatinumAudit({send,evaluate,query,profile,url,click}){
 // Only the optional index preference is denied. Other persistence remains real.
 await send('Page.enable');
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"(()=>{const read=Storage.prototype.getItem,write=Storage.prototype.setItem;window.indexDenials=0;Storage.prototype.getItem=function(k){if(k==='pd-index-height'){window.indexDenials++;throw new DOMException('test storage denied','SecurityError')}return read.call(this,k)};Storage.prototype.setItem=function(k,v){if(k==='pd-index-height'){window.indexDenials++;throw new DOMException('test storage denied','SecurityError')}return write.call(this,k,v)}})()"});
 await send('Page.navigate',{url:url+'?platinum=1'});
 await query("!!window.__dbg&&document.querySelector('#pd-launcher')?.open");
 // Opening the launcher must not focus a native select or reveal the palette.
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await query("document.activeElement===document.querySelector('#pd-launcher h1')");
 assert.ok(await evaluate(()=>!document.querySelector('#pd-launcher select')&&document.querySelector('#pd-palette-options').hidden));
 await evaluate(()=>document.querySelector('.pd-palette-trigger').click());
 assert.ok(await evaluate(()=>!document.querySelector('#pd-palette-options').hidden));
 await evaluate(()=>document.querySelector('[data-palette-choice=graphite]').click());
 assert.ok(await evaluate(()=>document.querySelector('#pd-palette-options').hidden&&localStorage.getItem('pd-look')==='graphite'));
 await evaluate(()=>{document.querySelector('#pd-launcher button[aria-label=Телефон]').click();document.querySelector('#pd-launcher [data-pd-action=search]').click();document.querySelector('.pd-mobile-home').click();});
 await query("document.querySelector('#pd-launcher').open&&document.activeElement===document.querySelector('#pd-launcher h1')");
 assert.ok(await evaluate(()=>document.querySelector('#pd-palette-options').hidden));
 await evaluate(()=>document.querySelector('#pd-launcher .pd-launch-main>.pd-back').click());
 console.log('Mobile launcher focus, explicit palette selection and return with picker closed PASS');

 assert.ok(await evaluate(()=>window.indexDenials>0),JSON.stringify(await evaluate(()=>({denials:window.indexDenials,href:location.href,method:Storage.prototype.getItem.toString().slice(0,200),pd:document.documentElement.dataset.platinum}))));
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await evaluate(()=>{document.querySelector('#pd-launcher button[aria-label=Компьютер]').click();document.querySelector('#pd-launcher [data-pd-action=search]').click();});
 const first=path.join(profile,'audit-one.gls'),second=path.join(profile,'audit-two.gls');
 await writeFile(first,'### Glossary section:\nPolish\nLanguage entry\n\npolish\nVerb entry\n\nalpha\nFirst example\n');
 await writeFile(second,'### Glossary section:\nalpha\nSecond example\n');
 const drag={items:[],files:[first,second],dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:720,y:350,data:drag});
 await query('window.__dbg.state.ready&&window.__dbg.state.sources.length===2');
 await evaluate(()=>window.__dbg.show('alpha'));
 await query("document.querySelectorAll('#out .card').length===2");
 // Two sources with the identical GLS internal title must still have distinct stable covers.
 const covers=await evaluate(()=>Array.from(document.querySelectorAll('#out .card')).map(card=>({id:window.__dbg.state.sources[Number(card.querySelector('.body').dataset.dict)].id,src:card.querySelector('header img.pd-cover').src})));
 assert.equal(new Set(covers.map(c=>c.src)).size,2);
 assert.ok(covers.every(c=>c.src.startsWith('data:image/svg+xml,')));
 assert.equal(await evaluate(()=>Array.from(document.querySelectorAll('.pd-index-list img.pd-cover')).length),2);
 assert.deepEqual(await evaluate(()=>Array.from(document.querySelectorAll('.pd-index-list img.pd-cover')).map(i=>i.src)),covers.map(c=>c.src));
 await query("document.querySelector('.pd-scope').textContent.includes('2')");
 await evaluate(()=>document.querySelector('.pd-nav [data-pd-action=library]').click());
 await query("document.querySelector('#library-dialog').open");
 for(const cover of covers)assert.equal(await evaluate(id=>Array.from(document.querySelectorAll('.library-item')).find(r=>r.dataset.id===id).querySelector('img.pd-cover').src,cover.id),cover.src);
 assert.ok(await evaluate(()=>Array.from(document.querySelectorAll('.pd-library-tools>button')).filter(b=>b.hidden).length>=2));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await query("innerWidth===390");
 const geometry=await evaluate(()=>{const input=document.querySelector('.library-search'),box=input.closest('.library-filters');return {input:input.clientWidth,box:box.clientWidth,flex:getComputedStyle(input).flex,width:getComputedStyle(input).width,padding:getComputedStyle(box).padding,viewport:innerWidth};});assert.ok(geometry.input>=geometry.box-44,JSON.stringify(geometry));
 assert.ok(await evaluate(()=>document.querySelector('#library-dialog').scrollWidth<=document.querySelector('#library-dialog').clientWidth+2));
 // Actual Platinum advanced tools and pixel controls at narrow widths.
 await evaluate(()=>{const extra=document.querySelector('.pd-lib-extra');extra.open=true;[...extra.querySelectorAll('button')].find(b=>b.textContent==='Проверка словаря').click();});
 await query("document.activeElement===document.querySelector('.library-diagnostics h3')");
 await evaluate(()=>{const panel=document.querySelector('.library-diagnostics');panel.querySelectorAll('select')[1].value='16';[...panel.querySelectorAll('button')].find(b=>b.textContent==='Проверить').click();});
 await query("document.querySelector('.library-diagnostics [role=status]').textContent==='Проверка завершена'");
 for(const width of [320,390,844,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:width>390?900:568,deviceScaleFactor:1,mobile:width<1030});
   await query('innerWidth==='+width);
   const layout=await evaluate(()=>{const d=document.querySelector('#library-dialog');return {client:d.clientWidth,scroll:d.scrollWidth};});
   assert.ok(layout.scroll<=layout.client+2,JSON.stringify({width,...layout}));
 }
 await evaluate(()=>document.querySelector('.library-diagnostics > button').click());
 await query("document.querySelectorAll('.library-item').length===2");
 await evaluate(()=>document.querySelector('#library-dialog .library-close').click());
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});


 const prior=await evaluate(()=>window.indexDenials);
 await evaluate(()=>{const r=document.querySelector('.pd-index-resize');r.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));});
 assert.ok(await evaluate(before=>window.indexDenials>before&&!!document.querySelector('.pd-source-index').dataset.pdSized,prior));
 // Public card source fallback: stale identifier and exact heading, then case mismatch.
 // Inject only synthetic card data in this disposable browser profile.
 const source=await evaluate(()=>window.__dbg.state.sources.find(s=>s.main.name==='audit-one.gls'));
 const card={id:'00000000-0000-4000-8000-000000000001',sourceId:source.id,sourceName:'Audit fixture',heading:'Polish',entryId:999999999,front:'Polish',back:'Language entry',deck:'Audit',createdAt:1,due:1,interval:0,reviews:0};
 await evaluate(c=>localStorage.setItem('flashcards-v1',JSON.stringify([c])),card);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await query("getComputedStyle(document.querySelector('.pd-mobile')).display!=='none'");
 await evaluate(()=>document.querySelector('.pd-mobile [data-pd-action=cards]').click());
 await query("document.querySelector('.pd-flash-word')?.textContent==='Polish'");
 assert.equal(await evaluate(()=>document.querySelector('.pd-card-source-line img.pd-cover').src),covers.find(c=>c.id===source.id).src);

 await evaluate(()=>Array.from(document.querySelectorAll('.pd-card-footer button')).find(b=>b.textContent==='К словарной статье').click());
 await query("!document.querySelector('#pd-card-workspace').open&&document.querySelector('#out h1')?.textContent==='Polish'&&!!document.querySelector('#out .card .body')?.shadowRoot");
 assert.ok(await evaluate(()=>{const t=document.querySelector('#out .card .body').shadowRoot.querySelector('.art').textContent;return t.includes('Language entry')&&!t.includes('Verb entry');}));
 // Verify repeat entry into reader is idempotent on desktop and does not lose text.
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await query("typeof document.querySelector('#reader-open').onclick==='function'");
 await evaluate(()=>document.querySelector('.pd-nav [data-pd-action=reader]').click());
 await query("document.querySelector('.workspace').dataset.reader==='reading'");
 await evaluate(()=>{document.querySelector('#reader-text').value='Audit reader text';document.querySelector('#reader-text').dispatchEvent(new Event('input',{bubbles:true}));});
 await evaluate(()=>document.querySelector('.pd-nav [data-pd-action=reader]').click());
 assert.equal(await evaluate(()=>document.querySelector('.workspace').dataset.reader),'reading');
 assert.equal(await evaluate(()=>document.querySelector('#reader-text').value),'Audit reader text');
 await evaluate(()=>{const page=document.querySelector('#reader-page');if(page.hidden)document.querySelector('#reader-edit').click();});
 await query("!document.querySelector('#reader-page').hidden&&document.querySelector('#reader-page').textContent.includes('Audit reader text')");
 assert.ok(await evaluate(()=>{const p=document.querySelector('#reader-page');return p.scrollWidth<=p.clientWidth+2&&parseFloat(getComputedStyle(p).paddingLeft)>=18;}));
 if(process.env.SLOVAR_POLISH_SHOT){const {data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(process.env.SLOVAR_POLISH_SHOT,Buffer.from(data,'base64'));}

 console.log('Public Platinum: unique source covers, consistent library/index/cards, mobile controls, scope summary, index storage denied, case-sensitive card fallback, repeated reader selection PASS');
}
