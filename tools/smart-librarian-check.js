import assert from 'node:assert/strict';
export async function smartCheck({send,evaluate,query,click}){
 await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
 await evaluate(async()=>{
  const base=await navigator.storage.getDirectory(),dir=await base.getDirectoryHandle('smart-fixture',{create:true});
  async function write(path,text){const parts=path.split('/'),name=parts.pop();let target=dir;for(const p of parts)target=await target.getDirectoryHandle(p,{create:true});const w=await (await target.getFileHandle(name,{create:true})).createWritable();await w.write(text);await w.close();}
  const words='### Glossary section:\nword001\nBody\n\n';
  await write('English/Historical/Oxford English Dictionary (2nd ed. 1989, conversion rev. 2024)/OED2024❹V2(网络版).gls',words);
  await write('German/Monolingual/Duden Universalwörterbuch/technical_file.gls',words);
  await write('French/Bilingual/FR-RU/Manual title.gls',words);
  await write('French/Monolingual/Le Grand Robert.gls',words);
  await write('French/Monolingual/French synonymes.gls',words);
  await write('Slovar names.json',JSON.stringify({version:1,names:{'French/Monolingual/Le Grand Robert.gls':'Protected catalog title'}}));
  window.showDirectoryPicker=async()=>({name:dir.name,kind:'directory',entries:dir.entries.bind(dir),getDirectoryHandle:dir.getDirectoryHandle.bind(dir),getFileHandle:dir.getFileHandle.bind(dir),requestPermission:async()=>'granted'});
 });
 await click('#pick');await query('window.__dbg.state.ready&&window.__dbg.state.sources.length===5');
 await click('main [data-workspace-action=library]');
 await query('document.querySelectorAll(".library-item").length===5');
 const manual='French/Bilingual/FR-RU/Manual title.gls';
 await evaluate(id=>{
  const r=[...document.querySelectorAll('.library-item')].find(x=>x.dataset.id===id);
  r.querySelector('.library-rename').click();r.querySelector('.library-naming input').value='Manual protected';[...r.querySelectorAll('button')].find(b=>b.textContent==='Сохранить название').click();
 },manual);
 await evaluate(id=>{
  const r=[...document.querySelectorAll('.library-item')].find(x=>x.dataset.id===id);
  const a=r.querySelector('select[aria-label^="Тип:"]');a.value='philosophy';a.dispatchEvent(new Event('change'));
 },manual);
 const before=await evaluate(()=>Object.fromEntries(['layout','dnames','library-meta-v1','off','fav','library-collections-v1'].map(k=>[k,localStorage.getItem(k)])));
 await click('.library-smart-open');await query('!document.querySelector(".library-smart").hidden&&document.querySelectorAll(".library-smart-row").length===5');
 assert.equal(await evaluate(()=>localStorage.getItem('smart-librarian-v1')),null);
 assert.ok(await evaluate(()=>[...document.querySelectorAll('.library-smart-row')].find(x=>x.textContent.includes('Manual protected')).querySelector('input').disabled));
 assert.ok(await evaluate(()=>[...document.querySelectorAll('.library-smart-row')].find(x=>x.textContent.includes('Protected catalog title')).querySelector('input').disabled));
 assert.ok(await evaluate(()=>document.querySelector('.library-smart').textContent.includes('Oxford English Dictionary (2nd ed., conversion 2024)')));
 await evaluate(()=>document.querySelector('.library-smart button.btn').click());
 await query('document.querySelector(".library-smart [role=status]").textContent.includes("Каталог применён")');
 const after=await evaluate(()=>({prefs:Object.fromEntries(['layout','dnames','library-meta-v1','off','fav','library-collections-v1'].map(k=>[k,localStorage.getItem(k)])),catalog:JSON.parse(localStorage.getItem('smart-librarian-v1')),titles:[...document.querySelectorAll('.library-item h3')].map(e=>e.textContent),scope:document.querySelector('#scope').textContent}));
 assert.deepEqual(after.prefs,before);assert.ok(after.catalog.current.academic);assert.ok(after.catalog.current.groups.some(g=>g.id==='lib:smart-fr'));assert.ok(after.scope.includes('Авто · Французский'));assert.ok(after.titles.includes('Oxford English Dictionary (2nd ed., conversion 2024)'));
 assert.ok(after.titles.indexOf('Protected catalog title')<after.titles.indexOf('Manual protected'),'definitions before philosophical sources');
 assert.ok(after.titles.indexOf('Manual protected')<after.titles.indexOf('French synonymes'),'philosophy before synonyms');
 const side=await evaluate(()=>[...document.querySelectorAll('#dictlist .dict')].map(e=>e.dataset.id));
 assert.ok(side.indexOf('French/Monolingual/Le Grand Robert.gls')<side.indexOf(manual));
 await evaluate(()=>{const s=document.querySelector('select[aria-label="Коллекция"]');s.value='lib:smart-fr';s.dispatchEvent(new Event('change'));});
 await query('document.querySelectorAll(".library-item").length===3');
 await evaluate(()=>{const s=document.querySelector('select[aria-label="Коллекция"]');s.value='';s.dispatchEvent(new Event('change'));});

 for(const [width,height] of [[320,568],[390,844],[844,390],[1450,950]]){
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1030});
  await query('innerWidth==='+width);
  assert.ok(await evaluate(()=>{const d=document.querySelector('#library-dialog');return d.scrollWidth<=d.clientWidth+1;}),'smart panel overflow '+width);
 }
 await evaluate(()=>[...document.querySelectorAll('.library-smart button')].find(b=>b.textContent==='Отменить последнее применение').click());
 await query('document.querySelector(".library-smart [role=status]").textContent.includes("отменено")');
 assert.ok(await evaluate(()=>!JSON.parse(localStorage.getItem('smart-librarian-v1')).current.academic));
 assert.deepEqual(await evaluate(()=>Object.fromEntries(['layout','dnames','library-meta-v1','off','fav','library-collections-v1'].map(k=>[k,localStorage.getItem(k)]))),before);
 await click('.library-close');
 await click('#settingsbtn');
 await click('#smart-library-settings');
 await query('document.querySelector("#library-dialog").open&&!document.querySelector(".library-smart").hidden');
 console.log('Smart librarian: preview, protected manual/catalog names, metadata, generated language collections, academic overlay, undo, mobile widths, unchanged manual storage OK');
}
