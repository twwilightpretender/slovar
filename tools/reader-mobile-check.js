import assert from 'node:assert/strict';
export async function checkMobileReader({send,evaluate,query,click}){
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 await send('Page.enable');
 await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
 async function viewport(width,height){
   await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await wait(150);
 }
 async function tap(selector){
   const point=await evaluate(s=>{const el=document.querySelector(s),r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,visible:!!el.getClientRects().length&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};},selector);
   assert.ok(point.visible,selector+' not tappable');
   const {x,y}=point;
   await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
   await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }
 await viewport(390,844);
 await tap('#reader-open');await query('!document.querySelector("#reader-panel").hidden');
 await evaluate(()=>{const e=document.querySelector('#reader-text');e.value='Geist und Vernunft. '+('Ein weiterer Satz. '.repeat(100));e.dispatchEvent(new Event('input',{bubbles:true}));});
 await tap('#reader-edit');await query('!document.querySelector("#reader-page").hidden');
 const firstWord=()=>evaluate(()=>{
   const page=document.querySelector('#reader-page'),top=page.getBoundingClientRect().top;
   return [...page.querySelectorAll('.reader-word')].find(word=>word.getBoundingClientRect().bottom>top)?.dataset.offset;
 });
 await evaluate(()=>{document.querySelector('#reader-page').scrollTop=380;});
 await query('!!document.querySelector("#reader-show-tools").getClientRects().length');
 const before=await firstWord();
 assert.ok(before);
 await tap('#reader-show-tools');
 await query('!!document.querySelector("#reader-appearance").getClientRects().length');
 assert.equal(await firstWord(),before,'expanding controls preserves the first visible word');
 await evaluate(()=>{document.querySelector('#reader-page').scrollTop=0;});
 // Tap should switch in the click task. Selection and mouse double-click
 // have their own paths and still have to work afterwards.
 await evaluate(()=>document.querySelector('#reader-page').addEventListener('click',()=>{
   window.tapView=document.querySelector('.workspace').dataset.reader;
 },{once:true}));
 await tap('#reader-page .reader-word');
 await query("!!window.tapView");
 assert.equal(await evaluate(()=>window.tapView),'dictionary');
 await tap('#reader-open');await query('document.querySelector(".workspace").dataset.reader==="reading"');
 const sizes=[[320,568],[360,640],[390,844],[430,932],[844,390]];
 async function measure(label,width,height){
   await viewport(width,height);
   const v=await evaluate(()=>{
     const panel=document.querySelector('#reader-panel'),page=document.querySelector('#reader-page'),header=document.querySelector('.reader-header'),notes=document.querySelector('.reader-notes');
     return {width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
       panelWidth:panel.clientWidth,panelScrollWidth:panel.scrollWidth,panelHeight:panel.clientHeight,panelScrollHeight:panel.scrollHeight,
       textHeight:page.clientHeight,headerHeight:header.clientHeight,notesHeight:notes.hidden?0:notes.clientHeight};
   });
   assert.equal(v.width,v.documentWidth,label+' document overflow');
   assert.ok(v.panelScrollWidth<=v.panelWidth+1,label+' panel width');
   assert.ok(v.panelScrollHeight<=v.panelHeight+1,label+' panel height');
   assert.ok(v.textHeight>=height*.5,label+' text too small: '+v.textHeight);
   console.log(JSON.stringify({label,...v}));
 }
 for(const [w,h] of sizes)await measure('reading',w,h);
 await viewport(320,568);
 await tap('#reader-settings-toggle');await query('document.querySelector("#reader-settings-toggle").getAttribute("aria-expanded")==="true"');
 await query('document.querySelector("#reader-german").getClientRects().length>0');
 await tap('#reader-german');
 await tap('#reader-settings-toggle');
 await query('document.querySelector("#reader-settings-toggle").getAttribute("aria-expanded")==="false"');
 await evaluate(()=>{const words=document.querySelectorAll('.reader-word');const r=document.createRange();r.setStart(words[0].firstChild,0);r.setEnd(words[2].firstChild,8);const s=getSelection();s.removeAllRanges();s.addRange(r);});
 await query('!document.querySelector(".reader-research button:nth-child(2)").disabled');
 // CDP cannot dispatch a touch event and accept its synchronous prompt in series.
 const action=tap('.reader-research button:nth-child(2)');
 for(let i=0;i<30;i++){try{await send('Page.handleJavaScriptDialog',{accept:true,promptText:'Test note '.repeat(12)});break;}catch(e){if(i===29)throw e;await wait(50);}}
 await action;
 await query('!document.querySelector(".reader-notes").hidden && document.querySelector(".reader-notes blockquote")?.textContent==="Geist und Vernunft"');
 for(const [w,h] of sizes)await measure('notes',w,h);
 await viewport(320,568);await tap('.reader-notes-head button:last-child');await query('document.querySelector(".reader-notes").hidden');
 await tap('#reader-dictionary');await query('document.querySelector(".workspace").dataset.reader==="dictionary"');
 await tap('#reader-open');await query('document.querySelector(".workspace").dataset.reader==="reading"');
 await viewport(1450,950);
 assert.equal(await evaluate(()=>document.querySelector('#reader-panel').hasAttribute('data-reader-mobile')),false);
 assert.equal(await evaluate(()=>document.querySelector('.reader-research').parentElement===document.querySelector('#reader-panel')),true);
 assert.equal(await evaluate(()=>document.querySelector('.reader-mobile-document').contains(document.querySelector('#reader-document'))),true);

 // Platinum keeps the edit button in the title row, where it must fit
 // alongside the dictionary, close and settings buttons at 320px.
 const platinumUrl=await evaluate(()=>new URL('?platinum=1',location.href).href);
 await viewport(320,568);
 await send('Page.navigate',{url:platinumUrl});
 await query('document.documentElement.dataset.platinum==="1" && !!document.querySelector(".pd-nav [data-pd-action=reader]") && typeof document.querySelector("#reader-open").onclick==="function"');
 await evaluate(()=>document.querySelector('.pd-nav [data-pd-action=reader]').click());
 await query('!document.querySelector("#reader-page").hidden && document.querySelector("#reader-panel").hasAttribute("data-reader-mobile")');
 await evaluate(()=>document.fonts.ready.then(()=>true));
 await tap('#reader-settings-toggle');await query('document.querySelector("#reader-settings-toggle").getAttribute("aria-expanded")==="true"');
 await tap('#reader-settings-toggle');await query('document.querySelector("#reader-settings-toggle").getAttribute("aria-expanded")==="false"');
 await tap('#reader-appearance');
 await tap('[data-paper=warm]');
 assert.equal(await evaluate(()=>getComputedStyle(document.querySelector('#reader-page')).backgroundColor),'rgb(245, 234, 210)');
 await tap('#reader-settings-toggle');
 assert.ok(await evaluate(()=>document.querySelector('#reader-close').getAttribute('aria-label')));
 await tap('#reader-close');await query('document.querySelector("#reader-panel").hidden');
 console.log('Mobile reader: touch controls, settings, citation, notes overlay, dictionary return, desktop restoration and 320px Platinum toolbar OK');
}
