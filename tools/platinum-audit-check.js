import assert from 'node:assert/strict';
import path from 'node:path';
import {writeFile} from 'node:fs/promises';
import {fixturePng} from './cover-pack-fixture.mjs';

export async function checkPlatinumAudit({send,evaluate,query,profile,url,click}){
 async function shot(name){
   if(!process.env.SLOVAR_RELEASE_SHOTS)return;
   await evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   const geo=await evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,x:scrollX,visualX:visualViewport.offsetLeft,scale:visualViewport.scale}));
   console.log('VISUAL',name,JSON.stringify(geo));
   await writeFile(path.join(process.env.SLOVAR_RELEASE_SHOTS,name+'.png'),Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 }
 async function fonts(chrome,content){
   const result=await evaluate(async(labels,values)=>{
     const faces=await document.fonts.load('16px PlatinumPixel','Йё Éé 0123456789');
     const wrong=[];
     for(const [selectors,pixel] of [[labels,true],[values,false]]){
       for(const selector of selectors){
         const node=document.querySelector(selector);
         if(!node||getComputedStyle(node).fontFamily.startsWith('PlatinumPixel')!==pixel)wrong.push(selector);
       }
     }
     return {loaded:faces.some(f=>f.status==='loaded'),wrong};
   },chrome,content);
   assert.deepEqual(result,{loaded:true,wrong:[]});
 }
 // Only the optional index preference is denied. Other persistence remains real.
 await send('Page.enable');
 await send('Page.addScriptToEvaluateOnNewDocument',{source:"(()=>{const read=Storage.prototype.getItem,write=Storage.prototype.setItem;window.indexDenials=0;Storage.prototype.getItem=function(k){if(k==='pd-index-height'){window.indexDenials++;throw new DOMException('test storage denied','SecurityError')}return read.call(this,k)};Storage.prototype.setItem=function(k,v){if(k==='pd-index-height'){window.indexDenials++;throw new DOMException('test storage denied','SecurityError')}return write.call(this,k,v)}})()"});
 await send('Page.navigate',{url:url+'?platinum=1'});
 await query("!!window.__dbg&&document.querySelector('#pd-launcher')?.open");
 await fonts(['#pd-launcher h1','.pd-launch-top button','.pd-nav-item span'],['#q']);
 await shot('01-launcher');
 // Opening the launcher must not focus a native select or reveal the palette.
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await query("document.activeElement===document.querySelector('#pd-launcher h1')");
 assert.ok(await evaluate(()=>{
   const controls=document.querySelectorAll('#pd-launcher select');
   return controls.length===1&&controls[0].matches('.pd-window-choice select')&&
     document.activeElement!==controls[0]&&document.querySelector('#pd-palette-options').hidden;
 }));
 await shot('02-mobile-launcher');
 await evaluate(()=>document.querySelector('.pd-palette-trigger').click());
 assert.ok(await evaluate(()=>!document.querySelector('#pd-palette-options').hidden));
 await evaluate(()=>document.querySelector('[data-palette-choice=graphite]').click());
 assert.ok(await evaluate(()=>document.querySelector('#pd-palette-options').hidden&&localStorage.getItem('pd-look')==='graphite'));
 await evaluate(()=>{document.querySelector('#pd-launcher button[aria-label=Телефон]').click();document.querySelector('#pd-launcher [data-pd-action=search]').click();document.querySelector('.pd-mobile-home').click();});
 await query("document.querySelector('#pd-launcher').open&&document.activeElement===document.querySelector('#pd-launcher h1')");
 assert.ok(await evaluate(()=>document.querySelector('#pd-palette-options').hidden));
 await evaluate(()=>document.querySelector('#pd-launcher .pd-launch-prefs button[aria-label="Сменить устройство"]').click());
 await query("!!document.querySelector('#pd-launcher .pd-choice button')");
 console.log('Mobile launcher focus, explicit palette selection and return with picker closed PASS');

 assert.ok(await evaluate(()=>window.indexDenials>0),JSON.stringify(await evaluate(()=>({denials:window.indexDenials,href:location.href,method:Storage.prototype.getItem.toString().slice(0,200),pd:document.documentElement.dataset.platinum}))));
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 await evaluate(()=>{document.querySelector('#pd-launcher button[aria-label=Компьютер]').click();document.querySelector('#pd-launcher [data-pd-action=search]').click();});
 await query("innerWidth===1440&&!document.querySelector('#pd-launcher').open&&document.elementFromPoint(720,350)!==null");
 await evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const first=path.join(profile,'audit-one.gls'),second=path.join(profile,'audit-two.gls');
 await writeFile(first,'### Glossary section:\nPolish\nLanguage entry\n\npolish\nVerb entry\n\nalpha\nFirst example\n');
 await writeFile(second,'### Glossary section:\nalpha\nSecond example\n');
 const packed=process.env.SLOVAR_TEST_COVER_PACK==='1'?{
   'audit-one.gls':fixturePng(150),
   'audit-two.gls':fixturePng(200)
 }:undefined;
 const files=[first,second];
 if(packed){const pack=path.join(profile,'Slovar covers.json');await writeFile(pack,JSON.stringify({version:1,covers:packed}));files.push(pack);}
 const drag={items:[],files,dragOperationsMask:1};
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:720,y:350,data:drag});
 await query('window.__dbg.state.ready&&window.__dbg.state.sources.length===2');
 await evaluate(()=>window.__dbg.show('alpha'));
 await query("document.querySelectorAll('#out .card').length===2");
 await shot('02-article');
 await fonts(['.pd-nav-item span','#mode'],['#out h1','.pd-index-item','#q']);
 assert.ok(await evaluate(()=>!getComputedStyle(document.querySelector('.card .body').shadowRoot.querySelector('.art')).fontFamily.includes('PlatinumPixel')));
 // Two sources with the identical GLS internal title must still have distinct stable covers.
 const covers=await evaluate(()=>Array.from(document.querySelectorAll('#out .card')).map(card=>({id:window.__dbg.state.sources[Number(card.querySelector('.body').dataset.dict)].id,src:card.querySelector('header img.pd-cover').src})));
 assert.equal(new Set(covers.map(c=>c.src)).size,2);
 if(packed)for(const cover of covers)assert.equal(cover.src,'data:image/png;base64,'+packed[cover.id]);
 else assert.ok(covers.every(c=>c.src.startsWith('data:image/svg+xml,')));
 assert.equal(await evaluate(()=>Array.from(document.querySelectorAll('.pd-index-list img.pd-cover')).length),2);
 assert.deepEqual(await evaluate(()=>Array.from(document.querySelectorAll('.pd-index-list img.pd-cover')).map(i=>i.src)),covers.map(c=>c.src));
 await query("document.querySelector('.pd-scope').textContent.includes('2')");
 await shot('03-dictionary');
 await evaluate(()=>document.querySelector('.pd-nav [data-pd-action=library]').click());
 await query("document.querySelector('#library-dialog').open");
 await fonts(['#library-storage'],[]);
 await shot('03-library');
 for(const cover of covers)assert.equal(await evaluate(id=>Array.from(document.querySelectorAll('.library-item')).find(r=>r.dataset.id===id).querySelector('img.pd-cover').src,cover.id),cover.src);
 assert.ok(await evaluate(()=>Array.from(document.querySelectorAll('.pd-library-tools>button')).filter(b=>b.hidden).length>=2));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await query("innerWidth===390");
 const geometry=await evaluate(()=>{const input=document.querySelector('.library-search'),box=input.closest('.library-filters');return {input:input.clientWidth,box:box.clientWidth,flex:getComputedStyle(input).flex,width:getComputedStyle(input).width,padding:getComputedStyle(box).padding,viewport:innerWidth};});assert.ok(geometry.input>=geometry.box-44,JSON.stringify(geometry));
 assert.ok(await evaluate(()=>document.querySelector('#library-dialog').scrollWidth<=document.querySelector('#library-dialog').clientWidth+2));
 await shot('04-mobile-library');
 // Actual Platinum advanced tools and pixel controls at narrow widths.
 await evaluate(()=>{const extra=document.querySelector('.pd-lib-extra');extra.open=true;[...extra.querySelectorAll('button')].find(b=>b.textContent==='Проверка словаря').click();});
 await query("document.activeElement===document.querySelector('.library-diagnostics h3')");
 await evaluate(()=>{const panel=document.querySelector('.library-diagnostics');panel.querySelectorAll('select')[1].value='16';[...panel.querySelectorAll('button')].find(b=>b.textContent==='Проверить').click();});
 await query("document.querySelector('.library-diagnostics [role=status]').textContent==='Проверка завершена'");
 for(const width of [320,390,844,1440]){
   await send('Emulation.setDeviceMetricsOverride',{width,height:width>390?900:568,deviceScaleFactor:1,mobile:width<1030});
   await query('innerWidth==='+width);
   await fonts(['.library-diagnostics h3','.library-controls label .pd-ui-label','.library-diagnostics button','.library-diagnostics select.pd-ui-label'],
     ['.library-diagnostics select:first-of-type:not(.pd-ui-label)','.library-diagnostics [role=status]+div>p']);
   const layout=await evaluate(()=>{const d=document.querySelector('#library-dialog');return {client:d.clientWidth,scroll:d.scrollWidth};});
   assert.ok(layout.scroll<=layout.client+2,JSON.stringify({width,...layout}));
   if(width===390)await shot('05-mobile-diagnostics');
 }
 // Inspect actual rendered glyph sources. getComputedStyle only gives the family list.
 await evaluate(()=>{
   const probe=document.createElement('span');probe.id='fixture-type';probe.className='pd-ui-label';
   probe.textContent='Йё 0123456789 Éé ç 日本語';document.querySelector('.library-diagnostics').append(probe);
 });
 await evaluate(async()=>{const probe=document.querySelector('#fixture-type'); await document.fonts.ready; probe.getBoundingClientRect(); await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
 await send('DOM.enable');await send('CSS.enable');
 const {root}=await send('DOM.getDocument');
 const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'#fixture-type'});
 const {fonts:used}=await send('CSS.getPlatformFontsForNode',{nodeId});
 assert.ok(used.some(f=>f.isCustomFont&&f.glyphCount>0)&&used.some(f=>!f.isCustomFont&&f.glyphCount>0),JSON.stringify(used));
 await evaluate(()=>document.querySelector('#fixture-type').remove());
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
 await evaluate(()=>document.querySelector('.pd-study-nav [data-page=browse]').click());
 await fonts(['#pd-card-workspace h1'],['.pd-deck-option[data-deck-value="Audit"] span']);
 await evaluate(()=>document.querySelector('.pd-word-row').click());
 await query("document.querySelector('.pd-flash-word')?.textContent==='Polish'");
 await fonts(['.pd-study-summary-current','.pd-card-footer button'],
   ['.pd-flash-word','.pd-card-source-line span']);
 const savedCover=await evaluate(()=>document.querySelector('.pd-card-source-line img.pd-cover').src);
 if(packed)assert.match(savedCover,/^data:image\/svg\+xml,/,'legacy cards cannot resolve custom artwork by relative ID');
 else assert.equal(savedCover,covers.find(c=>c.id===source.id).src);
 await shot('06-mobile-cards');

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
 await fonts(['#reader-edit','#reader-count','#reader-settings .reader-menu-label'],['#reader-document','#reader-text','#reader-page','.reader-word']);
 await shot('07-reader');
 if(process.env.SLOVAR_POLISH_SHOT){const {data}=await send('Page.captureScreenshot',{format:'png'});await writeFile(process.env.SLOVAR_POLISH_SHOT,Buffer.from(data,'base64'));}

 await evaluate(()=>document.querySelector('#settingsbtn').click());
 await fonts(['#pd-settings-font'],['#settings [data-settings=dictionaries] .srow>span[data-ui-label]','#q']);
 await shot('08-settings');
 await evaluate(()=>document.querySelector('#pd-settings-font').click());
 assert.ok(await evaluate(()=>!getComputedStyle(document.querySelector('#settitle')).fontFamily.includes('PlatinumPixel')));
 await send('Page.navigate',{url:url+'?platinum=0'});
 await query('!!window.__dbg && !document.documentElement.hasAttribute("data-platinum")');
 assert.ok(await evaluate(()=>!getComputedStyle(document.querySelector('#settitle')).fontFamily.includes('PlatinumPixel')));
 console.log('Pixel chrome, content and article shadow typography, native glyph fallback, editorial and Classic PASS');
 console.log('Public Platinum: unique source covers, consistent library/index/cards, mobile controls, scope summary, index storage denied, case-sensitive card fallback, repeated reader selection PASS');
}
