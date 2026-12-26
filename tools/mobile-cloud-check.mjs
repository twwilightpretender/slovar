import {pageSocket} from './browser-page.mjs';
import assert from 'node:assert/strict';import {createServer} from 'node:http';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {spawn} from 'node:child_process';import path from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const srv=createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1');const f=path.resolve(root,u.pathname==='/'?'index.html':u.pathname.slice(1));if(!f.startsWith(root)){res.writeHead(404).end();return;}
 const data=await readFile(f);res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2','.json':'application/json','.wasm':'application/wasm'}[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(data);
 }catch{if(!res.headersSent)res.writeHead(404);res.end();}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const profile=await mkdtemp(path.join(tmpdir(),'slovar-mobile-hotfix-'));
const edge=process.env.SLOVAR_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',url='http://127.0.0.1:'+srv.address().port+'/';
const browser=spawn(edge,['--headless','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,url],{windowsHide:true,stdio:'ignore'});
let ws;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,desc){for(let i=0;i<200;i++){const r=await fn();if(r)return r;await wait(100);}throw Error('Timeout: '+desc);}
try{
 const port=await until(async()=>{try{return (await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\s/)[0];}catch{return false;}},'Edge startup');
 ws=await pageSocket(port);
 await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no;});let serial=0;const pending=new Map(),errors=[],cloud=[];ws.onmessage=({data})=>{const r=JSON.parse(data);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.text);if(r.method==='Network.requestWillBeSent'&&/yandex/.test(r.params.request.url))cloud.push(r.params.request.url);};
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});}
 async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
 await send('Runtime.enable');await send('Network.enable');await send('Page.enable');
 await until(()=>ev("!!window.__dbg"),'initial page');
 await ev("(async()=>{const link='https://disk.yandex.ru/d/testfixture';const root=await navigator.storage.getDirectory(),cloud=await root.getDirectoryHandle('cloud',{create:true}),dir=await cloud.getDirectoryHandle('d_testfixture',{create:true});const manifest={link,name:'Cached test',items:{}};for(let i=0;i<8;i++){const p='French/Dictionary '+i+'.gls',stored='f'+i+'_0',body='### Glossary section:\\nword'+i+'\\narticle '+i+'\\n';const f=await dir.getFileHandle(stored,{create:true}),w=await f.createWritable();await w.write(body);await w.close();manifest.items[p]={path:p,stored,size:new Blob([body]).size,md5:'',modified:'2026-01-01'};}const f=await dir.getFileHandle('manifest.json',{create:true}),w=await f.createWritable();await w.write(JSON.stringify(manifest));await w.close();localStorage.setItem('src','cloud');localStorage.setItem('cloudlink',link);return true;})()");
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await send('Network.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
 await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'cached picker');
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input').length"),8);
 await ev("document.querySelector('#mobile-cloud-list input').click();document.querySelector('#mobile-cloud-open').click()");
 await until(()=>ev("window.__dbg?.state?.ready===true"),'first selected source');assert.equal(await ev("window.__dbg.state.sources.length"),1);assert.equal(await ev("document.querySelector('#q').disabled"),false);
 await ev("window.__dbg.show('word0')");await until(()=>ev("document.querySelector('.card .body')?.shadowRoot?.textContent.includes('article 0')"),'first article');
 await ev("[...document.querySelectorAll('aside button')].find(x=>x.textContent==='Выбрать скачанные словари').click()");
 await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'switch picker');
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input:checked').length"),1);
 await ev("document.querySelectorAll('#mobile-cloud-list input')[0].click();document.querySelectorAll('#mobile-cloud-list input')[1].click();document.querySelector('#mobile-cloud-open').click()");
 await until(()=>ev("window.__dbg?.state?.ready===true"),'second selected source');await ev("window.__dbg.show('word1')");await until(()=>ev("document.querySelector('.card .body')?.shadowRoot?.textContent.includes('article 1')"),'second article');
 assert.equal(await ev("(async()=>{const root=await navigator.storage.getDirectory(),cloud=await root.getDirectoryHandle('cloud'),d=await cloud.getDirectoryHandle('d_testfixture');let n=0;for await(const _ of d.values())n++;return n})()"),9);
 await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'reload cached picker');
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input:checked').length"),1);
 // A named preset must round-trip without modifying the downloaded files.
 await ev("document.querySelector('#mobile-cloud-name').value='Daily';document.querySelector('#mobile-cloud-save').click()");
 await ev("document.querySelector('#mobile-cloud-all').click()");
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input:checked').length"),8);
 assert.ok(await ev("document.querySelector('#mobile-cloud-count').textContent.includes('8 из 8')"));
 await ev("document.querySelector('#mobile-cloud-name').value='All eight';document.querySelector('#mobile-cloud-save').click();document.querySelector('#mobile-cloud-open').click()");
 await until(()=>ev("window.__dbg?.state?.ready===true"),'all eight load');
 assert.equal(await ev("window.__dbg.state.sources.length"),8);
 const k="https://disk.yandex.ru/d/testfixture";
 assert.equal(await ev("localStorage.getItem('mobile-cloud-pending:"+k+"')"),'');
 assert.equal(await ev("JSON.parse(localStorage.getItem('mobile-cloud-good:"+k+"')).length"),8);
 assert.equal(await ev("Object.keys(JSON.parse(localStorage.getItem('mobile-cloud-counts:"+k+"'))).length"),8);
 await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'observed counts');
 assert.ok(await ev("document.querySelector('#mobile-cloud-warning').textContent.includes('Число заголовков известно')"));
 await ev("document.querySelector('#mobile-cloud-preset').value='0';document.querySelector('#mobile-cloud-use').click()");
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input:checked').length"),1);
 await ev("document.querySelector('#mobile-cloud-open').click()");
 await until(()=>ev("window.__dbg?.state?.ready===true"),'daily load');
 // Simulate process termination during a larger startup; prefer last known good selection.
 await ev("localStorage.setItem('mobile-cloud-pending:"+k+"',JSON.stringify(Array.from({length:8},(_,i)=>'French/Dictionary '+i+'.gls')));localStorage.setItem('mobile-cloud-selection:"+k+"',localStorage.getItem('mobile-cloud-pending:"+k+"'))");
 await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('#mobile-cloud-recovery button')"),'interrupted recovery');
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input:checked').length"),1);
 await ev("document.querySelector('#mobile-cloud-recovery button').click()");
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input:checked').length"),8);
 await ev("document.querySelector('#mobile-cloud-preset').value='0';document.querySelector('#mobile-cloud-use').click();document.querySelector('#mobile-cloud-open').click()");
 await until(()=>ev("window.__dbg?.state?.ready===true"),'recovered load');
 assert.equal(await ev("localStorage.getItem('mobile-cloud-pending:"+k+"')"),'');
 // A huge count must trigger an explicit confirmation, not start a worker.
 await ev("(()=>{const key='mobile-cloud-counts:"+k+"',v=JSON.parse(localStorage.getItem(key));v['French/Dictionary 1.gls'].count=2810126;localStorage.setItem(key,JSON.stringify(v));})()");
 await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'heavy estimate');
 await ev("document.querySelector('#mobile-cloud-all').click()");
 assert.equal(await ev("document.querySelector('#mobile-cloud-meter').dataset.level"),'3');
 assert.ok(await ev("document.querySelector('#mobile-cloud-warning').textContent.includes('вылет')"));
 await ev("window.confirm=()=>false;document.querySelector('#mobile-cloud-open').click()");
 assert.equal(await ev("!!document.querySelector('#mobile-cloud-open')"),true);
 assert.equal(await ev("localStorage.getItem('mobile-cloud-pending:"+k+"')"),'');
 // Preserve all OPFS files, remove only saved link and mode, and reload.
 await ev("localStorage.removeItem('cloudlink');localStorage.removeItem('src')");
 await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'discover existing cache without saved link');
 assert.equal(await ev("localStorage.getItem('cloudlink')"),k);
 assert.equal(await ev("document.querySelectorAll('#mobile-cloud-list input').length"),8);
 assert.equal(await ev("(async()=>{const r=await navigator.storage.getDirectory(),c=await r.getDirectoryHandle('cloud'),d=await c.getDirectoryHandle('d_testfixture');let n=0;for await(const _ of d.values())n++;return n})()"),9);
 console.log('Lost cloud preference recovered from existing OPFS without network or file deletion PASS');
 // Grow the same library to 88 real, one-entry glossaries. Keep the eight original files.
 const evaluate=(fn,...args)=>ev('('+fn+')(...'+JSON.stringify(args)+')');
 await evaluate(async()=>{
  const root=await navigator.storage.getDirectory(),cloud=await root.getDirectoryHandle('cloud');
  const dir=await cloud.getDirectoryHandle('d_testfixture'),file=await dir.getFileHandle('manifest.json');
  const manifest=JSON.parse(await (await file.getFile()).text());
  for(let i=8;i<88;i++){
   const path='French/Dictionary '+i+'.gls',stored='f'+i+'_0';
   const body=new Blob(['### Glossary section:\nword'+i+'\narticle '+i+'\n']);
   const writer=await (await dir.getFileHandle(stored,{create:true})).createWritable();
   await writer.write(body);await writer.close();
   manifest.items[path]={path,stored,size:body.size,md5:'',modified:'2026-01-01'};
  }
  const writer=await file.createWritable();await writer.write(JSON.stringify(manifest));await writer.close();
  // Undo the deliberately inflated estimate used by the preceding warning test.
  localStorage.removeItem('mobile-cloud-counts:'+manifest.link);
  localStorage.setItem('pd-public-analytics-basic-v3','no');
 });
 const snapshot=()=>evaluate(async()=>{
  const root=await navigator.storage.getDirectory(),cloud=await root.getDirectoryHandle('cloud');
  const dir=await cloud.getDirectoryHandle('d_testfixture'),files={};
  for await(const file of dir.values())files[file.name]=await (await file.getFile()).text();
  return files;
 });
 const originalFiles=await snapshot();
 assert.equal(Object.keys(originalFiles).length,89);
 const allIds=Array.from({length:88},(_,i)=>'French/Dictionary '+i+'.gls').sort();
 const checked=()=>ev("document.querySelectorAll('#mobile-cloud-list input:checked').length");
 const click=id=>evaluate(id=>document.getElementById(id).click(),id);
 async function restart(){
  await send('Page.reload');
  await until(()=>ev("document.querySelectorAll('#mobile-cloud-list input').length===88 && !!document.querySelector('#pd-launcher[open]')"),'88 cached dictionaries');
  await ev("document.querySelector('#pd-launcher .pd-choice button:last-child').click();document.querySelector('#pd-launcher [data-pd-action=search]').click()");
 }
 async function openSelection(ids){
  assert.equal(await checked(),ids.length);
  await click('mobile-cloud-open');
  await until(()=>evaluate(n=>{
   const state=window.__dbg.state;
   return state.ready&&state.sources.length===n&&!document.querySelector('#q').disabled&&!document.querySelector('#mobile-cloud-open');
  },ids.length),ids.length+' sources ready');
  assert.deepEqual(await ev('window.__dbg.state.sources.map(s=>s.id).sort()'),ids);
  assert.ok(await ev("window.__dbg.state.status.every(st=>st.s==='ready'&&st.count===1)"));
  assert.deepEqual(await evaluate(k=>JSON.parse(localStorage.getItem('mobile-cloud-good:'+k)).sort(),k),ids);
  assert.equal(await evaluate(k=>localStorage.getItem('mobile-cloud-pending:'+k),k),'');
 }
 async function showArticle(i){
  await evaluate(i=>window.__dbg.show('word'+i),i);
  await until(()=>evaluate(i=>document.querySelector('.card .body')?.shadowRoot?.textContent.includes('article '+i),i),'article '+i);
 }
 async function switchSelection(count){
  await click('menubtn');
  await until(()=>evaluate(()=>{
   const button=document.querySelector('#mobile-cloud-switch');
   if(!button||button.hidden||button.disabled)return false;
   button.scrollIntoView({block:'center'});
   const r=button.getBoundingClientRect();
   return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }),'downloaded dictionary switch reachable in the drawer');
  await click('mobile-cloud-switch');
  await until(()=>ev("!!document.querySelector('dialog[open] #mobile-cloud-cancel') && document.querySelectorAll('#mobile-cloud-list input').length===88"),'modal library picker');
  assert.equal(await checked(),count);
  assert.ok(await evaluate(()=>{
   const dialog=document.querySelector('#mobile-cloud-cancel').closest('dialog'),r=dialog.getBoundingClientRect();
   return r.left>=-1&&r.right<=innerWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1;
  }),'picker fits the phone width');
 }
 const selectFive=()=>evaluate(()=>{
  document.querySelector('#mobile-cloud-none').click();
  // The picker rebuilds its rows after every change.
  for(let i=0;i<5;i++)document.querySelectorAll('#mobile-cloud-list input')[i].click();
 });
 const assertPreserved=async()=>{
  assert.ok(await evaluate(()=>{
   const state=window.__dbg.state,old=window.beforePicker;
   return state.ready&&!document.querySelector('#q').disabled&&!old.changed&&
    state.sources===old.sources&&state.sources.length===88&&state.thematicGeneration===old.generation&&
    document.querySelector('.card .body')===old.article&&old.article.shadowRoot.textContent.includes('article 87');
  }),'the original library, search and article must remain active until confirmation');
  assert.deepEqual(await evaluate(k=>JSON.parse(localStorage.getItem('mobile-cloud-selection:'+k)).sort(),k),allIds);
  assert.equal(await evaluate(k=>localStorage.getItem('mobile-cloud-pending:'+k),k),'');
 };
 await until(()=>ev("navigator.serviceWorker.getRegistration().then(r=>r?.active?.state==='activated')"),'offline shell installed');
 await restart();
 await until(()=>ev('!!navigator.serviceWorker.controller'),'offline shell controls the page');
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await click('mobile-cloud-all');
 await openSelection(allIds);
 await showArticle(87);
 await evaluate(()=>{
  const {sources,thematicGeneration:generation}=window.__dbg.state;
  const old=window.beforePicker={sources,generation,article:document.querySelector('.card .body'),changed:false};
  window.addEventListener('library-source-changed',()=>{old.changed=true;},{once:true});
 });
 await switchSelection(88);
 await assertPreserved();
 await selectFive();
 assert.equal(await checked(),5);
 await assertPreserved();
 await click('mobile-cloud-cancel');
 await until(()=>ev("!document.querySelector('#mobile-cloud-open')"),'picker dismissed');
 await assertPreserved();
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
 await switchSelection(88);
 await selectFive();
 await assertPreserved();
 await openSelection(allIds.slice(0,5));
 await showArticle(0);
 await switchSelection(5);
 await click('mobile-cloud-all');
 await openSelection(allIds);
 await restart();
 assert.equal(await ev('navigator.onLine'),false);
 await openSelection(allIds);
 await showArticle(87);
 assert.deepEqual(await snapshot(),originalFiles,'all 88 glossaries and the OPFS manifest stayed intact');
 console.log('Offline mobile picker: cancel with article intact, 88 → 5 → 88, reload and OPFS contents PASS');
 // Reproduce a local folder opened with a smaller, previously used cloud
 // library still on disk. A hidden button must neither be visible nor usable.
 await send('Emulation.clearDeviceMetricsOverride');
 await send('Emulation.setTouchEmulationEnabled',{enabled:false});
 await send('Network.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'});
 await evaluate(async()=>{
  const root=await navigator.storage.getDirectory(),cloud=await root.getDirectoryHandle('cloud');
  const dir=await cloud.getDirectoryHandle('d_testfixture'),file=await dir.getFileHandle('manifest.json');
  const manifest=JSON.parse(await (await file.getFile()).text());
  manifest.items=Object.fromEntries(Object.entries(manifest.items).slice(0,5));
  const writer=await file.createWritable();await writer.write(JSON.stringify(manifest));await writer.close();
 });
 await send('Page.reload');
 await until(()=>ev('window.__dbg?.state.ready && window.__dbg.state.sources.length===5'),'small saved cloud on PC');
 const switchHidden=()=>evaluate(()=>{
  const button=document.querySelector('#mobile-cloud-switch');
  return !button||(button.hidden&&!button.getClientRects().length&&getComputedStyle(button).display==='none');
 });
 assert.ok(await switchHidden(),'desktop cloud does not offer a mobile-only action');
 assert.equal(await ev("document.querySelector('#starter-guide').getAttribute('href')"),'help.html#starter');
 await evaluate(()=>{
  const transfer=new DataTransfer();
  for(let i=0;i<88;i++){
   const file=new File(['### Glossary section:\nlocal'+i+'\nlocal article '+i+'\n'],'Local '+i+'.gls');
   transfer.items.add(file);
  }
  const input=document.querySelector('#fallback');
  input.files=transfer.files;input.dispatchEvent(new Event('change'));
 });
 await until(()=>ev('window.__dbg.state.ready && window.__dbg.state.sources.length===88'),'local folder ready');
 assert.ok(await switchHidden(),'local folder never exposes the mobile cloud button');
 await ev("document.querySelector('#mobile-cloud-switch')?.click();window.__dbg.show('local87')");
 await until(()=>ev("document.querySelector('.card .body')?.shadowRoot?.textContent.includes('local article 87')"),'local search unaffected');
 assert.equal(await ev("localStorage.getItem('src')"),'dir');
 assert.equal(await ev('window.__dbg.state.sources.length'),88);
 console.log('PC folder of 88 cannot be replaced by an old five-dictionary cache via mobile switch PASS');
 assert.equal(cloud.length,0);assert.equal(errors.length,0,errors.join(';'));
 console.log('Mobile offline startup, selection of >6, observed counts, presets, interrupted recovery, heavy warning and preservation of OPFS: PASS');
}finally{ws?.close();browser.kill();await new Promise(r=>srv.close(r));await wait(300);await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200});}
