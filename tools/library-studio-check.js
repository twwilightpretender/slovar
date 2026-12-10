import assert from 'node:assert/strict';
export async function checkLibraryStudio({send,evaluate,query,click}){
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 // Only this disposable profile's OPFS. No picker may reach the user's real filesystem.
 await evaluate(async()=>{
   const base=await navigator.storage.getDirectory(),dir=await base.getDirectoryHandle('library-studio-fixture',{create:true});
   const write=async(name,text)=>{const f=await dir.getFileHandle(name,{create:true}),w=await f.createWritable();await w.write(text);await w.close();};
   const words=Array.from({length:165},(_,i)=>'word'+String(i).padStart(3,'0')).reverse();
   await write('en-en.gls','### Glossary section:\n'+words.map(w=>w+'\nOnly primary '+w).join('\n\n')+'\n');
   await write('other-en-en.gls','### Glossary section:\nword001\nOther dictionary\n');
   await write('shared.css','.example{color:red}');
   window.__studioDir=dir;
   window.showDirectoryPicker=async()=>({name:dir.name,kind:'directory',entries:dir.entries.bind(dir),getDirectoryHandle:dir.getDirectoryHandle.bind(dir),getFileHandle:dir.getFileHandle.bind(dir),removeEntry:dir.removeEntry.bind(dir),requestPermission:async()=>window.__studioPermission?'granted':'denied'});
   window.__studioPermission=true;
 });
 await click('#pick');
 await query('window.__dbg.state.ready && window.__dbg.state.sources.length===2');
 await click('main [data-workspace-action=library]');
 await query('document.querySelector("#library-dialog").open && document.querySelectorAll(".library-item").length===2');
 await evaluate(()=>[...document.querySelectorAll('#library-dialog button')].find(b=>b.textContent==='Проверка словаря').click());
 await query('document.activeElement===document.querySelector(".library-diagnostics h3")');
 await evaluate(()=>{
   const panel=document.querySelector('.library-diagnostics'),[source,limit]=panel.querySelectorAll('select');
   source.value='en-en.gls';limit.value='16';
   [...panel.querySelectorAll('button')].find(b=>b.textContent==='Проверить').click();
 });
 await query('document.querySelector(".library-diagnostics [role=status]").textContent==="Проверка завершена"');
 const diagnosticText=await evaluate(()=>document.querySelector('.library-diagnostics').textContent);
 assert.match(diagnosticText,/Попыток чтения статей 16/);
 assert.doesNotMatch(diagnosticText,/Only primary|word001/);
 // Capture the exact browser download blobs (no filesystem access or upload).
 const exports=await evaluate(async()=>{
   const blobs=[],names=[],create=URL.createObjectURL,click=HTMLAnchorElement.prototype.click;
   URL.createObjectURL=function(b){blobs.push(b);return create.call(URL,b);};
   HTMLAnchorElement.prototype.click=function(){names.push(this.download);};
   try{
     const buttons=[...document.querySelectorAll('.library-diagnostics button')];
     buttons.find(b=>b.textContent==='Скачать JSON').click();
     buttons.find(b=>b.textContent==='Скачать CSV').click();
     return {names,json:JSON.parse(await blobs[0].text()),csv:await blobs[1].text()};
   }finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click;}
 });
 assert.deepEqual(exports.names,['dictionary-diagnostics.json','dictionary-diagnostics.csv']);
 assert.equal(exports.json.sourceId,'en-en.gls');
 assert.equal(exports.json.attempted,16);
 assert.equal(exports.json.records,165);
 assert.equal(exports.json.visible,165);
 assert.doesNotMatch(JSON.stringify(exports.json)+exports.csv,/Only primary|word001/);
 assert.match(exports.csv,/sourceId/);

 await send('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
 await query('innerWidth===320');
 const diagLayout=await evaluate(()=>{const e=document.querySelector('#library-dialog'),box=e.getBoundingClientRect();return {width:e.clientWidth,scroll:e.scrollWidth,right:box.right,overflow:[...e.querySelectorAll('*')].filter(n=>n.getClientRects().length&&n.getBoundingClientRect().right>box.right+1).map(n=>({tag:n.tagName,cls:n.className,right:n.getBoundingClientRect().right,width:n.getBoundingClientRect().width,text:n.textContent.slice(0,100)})).slice(0,15)};});
 assert.ok(diagLayout.scroll<=diagLayout.width+1,JSON.stringify(diagLayout));
 await click('.library-diagnostics > button');
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 const row='.library-item[data-id="en-en.gls"]';
 await click(row+' .library-rename');
 await evaluate(selector=>{const r=document.querySelector(selector);const field=r.querySelector('.library-naming input');field.value='Test renamed';[...r.querySelectorAll('button')].find(b=>b.textContent==='Сохранить название').click();},row);
 await query('document.querySelector('+JSON.stringify(row+' h3')+').textContent==="Test renamed"');
 assert.equal(await evaluate(()=>JSON.parse(localStorage.getItem('dnames'))['en-en.gls']),'Test renamed');
 assert.match(await evaluate(()=>document.querySelector('#dictlist').textContent),/Test renamed/);
 await click(row+' .library-rename');
 await evaluate(selector=>[...document.querySelector(selector).querySelectorAll('button')].find(b=>b.textContent==='Сбросить название').click(),row);
 assert.ok(await evaluate(()=>!Object.hasOwn(JSON.parse(localStorage.getItem('dnames')),'en-en.gls')));
 await evaluate(selector=>{const r=document.querySelector(selector);r.querySelector('input[type=checkbox]').click();r.querySelector('.library-primary button').click();},row);
 await query('document.querySelectorAll(".library-headwords button").length===80');
 let items=await evaluate(()=>[...document.querySelectorAll('.library-headwords button')].map(b=>b.textContent));
 assert.deepEqual(items,Array.from({length:80},(_,i)=>'word'+String(i).padStart(3,'0')));
 await evaluate(()=>[...document.querySelectorAll('.library-browser button')].find(b=>b.textContent==='Далее →').click());
 await query('document.querySelector(".library-headwords button").textContent==="word080"');
 await evaluate(()=>[...document.querySelectorAll('.library-browser button')].find(b=>b.textContent==='Далее →').click());
 await query('document.querySelectorAll(".library-headwords button").length===5');
 await evaluate(()=>{const input=document.querySelector('.library-browser input');input.value='word001';input.dispatchEvent(new Event('input'));});
 await query('document.querySelectorAll(".library-headwords button").length===1 && document.querySelector(".library-headwords button").textContent==="word001"');
 await click('.library-headwords button');
 await query('!document.querySelector("#library-dialog").open && document.querySelectorAll("#out .card").length===1 && document.querySelector("#out .body")?.shadowRoot?.textContent.includes("Only primary word001")');
 assert.equal(await evaluate(()=>window.__dbg.state.enabled[window.__dbg.state.sources.findIndex(s=>s.id==='en-en.gls')]),false);
 await click('#out .result > button');
 await query('document.querySelector(".library-headwords button")?.textContent==="word001"');
 await evaluate(()=>document.querySelector('.library-browser > button').click());
 await query('document.querySelectorAll(".library-item").length===2');
 for(const [width,height] of [[320,568],[390,844],[844,390],[1450,950]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1030});
  await query('innerWidth==='+width);
  const sizes=await evaluate(()=>{const e=document.querySelector('#library-dialog');return {width:e.clientWidth,scroll:e.scrollWidth};});
  assert.ok(sizes.scroll<=sizes.width+1,JSON.stringify({width,...sizes}));
 }
 await click(row+' .library-rename');
 await click(row+' .library-danger-button');
 await query('document.querySelector(".library-delete-preview li")?.textContent==="en-en.gls"');
 assert.equal(await evaluate(()=>document.querySelectorAll('.library-delete-preview li').length),1);
 assert.equal(await evaluate(()=>document.querySelector('.library-delete-preview button.library-danger-button').disabled),true);
 await evaluate(()=>{const i=document.querySelector('.library-delete-preview input');i.value='УДАЛИТЬ';i.dispatchEvent(new Event('input'));window.__studioPermission=false;document.querySelector('.library-delete-preview button.library-danger-button').click();});
 await query('document.querySelector(".library-status").textContent.includes("не разрешил")');
 assert.equal(await evaluate(async()=>!!await window.__studioDir.getFileHandle('en-en.gls')),true);
 await click(row+' .library-danger-button');
 await evaluate(()=>{const i=document.querySelector('.library-delete-preview input');i.value='УДАЛИТЬ';i.dispatchEvent(new Event('input'));window.__studioPermission=true;document.querySelector('.library-delete-preview button.library-danger-button').click();});
 await query('window.__dbg.state.ready && window.__dbg.state.sources.length===1 && document.querySelector(".library-status").textContent.includes("Удалено файлов: 1")');
 const names=await evaluate(async()=>{let names=[];for await(const [n] of window.__studioDir.entries())names.push(n);return names.sort();});
 assert.deepEqual(names,['other-en-en.gls','shared.css']);
 console.log('Library studio: rename/reset, disabled source exact browsing, 80-entry pagination, prefix, return, responsive layout, permission denial and confirmed deletion in isolated OPFS, sibling/shared asset preservation OK');
}
