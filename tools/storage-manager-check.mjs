import assert from 'node:assert/strict';import {createServer} from 'node:http';import {readFile,mkdtemp,rm} from 'node:fs/promises';import {spawn} from 'node:child_process';import path from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';
import {mdxFixture} from './mdx-fixture.js';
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
 const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(pages.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no;});let serial=0;const pending=new Map(),errors=[],cloud=[];ws.onmessage=({data})=>{const r=JSON.parse(data);const p=pending.get(r.id);if(p){pending.delete(r.id);r.error?p.reject(Error(JSON.stringify(r.error))):p.resolve(r.result);}if(r.method==='Runtime.exceptionThrown')errors.push(r.params.exceptionDetails.text);if(r.method==='Network.requestWillBeSent'&&/yandex/.test(r.params.request.url))cloud.push(r.params.request.url);};
 function send(method,params={}){return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});}
 async function ev(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
 await send('Runtime.enable');await send('Network.enable');await send('Page.enable');
 await until(()=>ev("!!window.__dbg"),'initial page');
const link='https://disk.yandex.ru/d/testfixture',otherLink='https://disk.yandex.ru/d/otherfixture';
const fixture={
 'Alpha.gls':Buffer.from('### Glossary section:\nalpha\nalpha article\n'),
 'Beta.mdx':mdxFixture([['beta','<p>beta article</p>']]).bytes,
 'Beta.mdd':mdxFixture([['\\style.css',Buffer.from('p{color:inherit}')]],{mdd:true}).bytes,
 'Gamma.gls':Buffer.from('### Glossary section:\ngamma\ngamma article\n'),
 'shared.css':Buffer.from('p{font-size:inherit}'),
 'Slovar names.json':Buffer.from(JSON.stringify({version:1,names:{'Beta.mdx':'Beta displayed name'}}))
};
const payload=Object.entries(fixture).map(([name,b])=>({name,base64:b.toString('base64'),size:b.length}));
const fixtureJson=JSON.stringify(payload);
const seed=`(async()=>{const files=${fixtureJson};const root=await navigator.storage.getDirectory(),cloud=await root.getDirectoryHandle('cloud',{create:true});const write=async(d,n,v)=>{const w=await(await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close();};const dir=await cloud.getDirectoryHandle('d_testfixture',{create:true}),manifest={link:${JSON.stringify(link)},name:'Main fixture',items:{}};for(let i=0;i<files.length;i++){const f=files[i],stored='f'+(i+1).toString(16)+'_0';manifest.items[f.name]={path:f.name,stored,size:f.size,md5:'',modified:'2026-01-01'};if(f.name!=='Gamma.gls')await write(dir,stored,Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0)));}await write(dir,'manifest.json',JSON.stringify(manifest));const other=await cloud.getDirectoryHandle('d_otherfixture',{create:true});await write(other,'fa_0','unrelated copy');await write(other,'manifest.json',JSON.stringify({link:${JSON.stringify(otherLink)},name:'Other fixture',items:{'Other.gls':{path:'Other.gls',stored:'fa_0',size:14,md5:'',modified:'2026-01-01'}}}));const unrelated=await root.getDirectoryHandle('unrelated-user-data',{create:true});await write(unrelated,'keep','protected');localStorage.setItem('src','cloud');localStorage.setItem('cloudlink',${JSON.stringify(link)});localStorage.setItem('dnames',JSON.stringify({'Alpha.gls':'Alpha custom'}));localStorage.setItem('storage-test-card','sentinel');return true;})()`;
await ev(seed);
await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});await send('Network.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
const check=async(expr,label)=>assert.ok(await ev(expr),label);
const open=async()=>{await until(()=>ev("!!document.querySelector('#mobile-cloud-storage')"),'picker');await ev("document.querySelector('#mobile-cloud-storage').click()");await until(()=>ev("document.querySelector('#sm-list [data-source]')&&!document.querySelector('#sm-refresh').disabled"),'storage rows');};
const row=name=>'#sm-list [data-source='+JSON.stringify(name)+']';
const state=async(name)=>ev('document.querySelector('+JSON.stringify(row(name))+')?.dataset.state');
const pick=async name=>ev('document.querySelector('+JSON.stringify(row(name)+' input')+').click()');
const click=async selector=>ev('document.querySelector('+JSON.stringify(selector)+').click()');
const snapshot=()=>ev("(async()=>{const r=await navigator.storage.getDirectory(),d=await(await r.getDirectoryHandle('cloud')).getDirectoryHandle('d_testfixture'),m=JSON.parse(await(await(await d.getFileHandle('manifest.json')).getFile()).text()),files=[];for await(const h of d.values())files.push(h.name);return {m,files};})()");
const close=async()=>ev("document.querySelector('#storage-manager .workspace-dialog-head button').click()");
const mock=`(()=>{const fixtures=${fixtureJson},native=window.fetch.bind(window);window.downloads=[];window.fetch=async (input,opts)=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.href);if(u.hostname==='cloud-api.yandex.net'){if(u.pathname.endsWith('/download'))return Response.json({href:'https://storage-fixture.test/'+encodeURIComponent(u.searchParams.get('path').slice(1))});return Response.json({name:'Main fixture',type:'dir',_embedded:{total:fixtures.length,items:fixtures.map(f=>({name:f.name,type:'file',size:f.size,md5:'',modified:'2026-01-01'}))}});}if(u.hostname==='storage-fixture.test'){const name=decodeURIComponent(u.pathname.slice(1)),f=fixtures.find(x=>x.name===name);window.downloads.push(name);if(!f)return new Response('',{status:404});return new Response(Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0)));}return native(input,opts);};})()`;
await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('.mobile-source img.pd-cover')"),'picker covers');const betaPickerCover=await ev("Array.from(document.querySelectorAll('.mobile-source')).find(x=>x.textContent.includes('Beta displayed name'))?.querySelector('img.pd-cover')?.src");
await open();
assert.equal(await ev("document.querySelector('#sm-library').options.length"),2);
assert.ok(betaPickerCover&&betaPickerCover.startsWith('data:image/svg+xml,'));
assert.equal(await ev("document.querySelector('[data-source=\"Beta.mdx\"] img.pd-cover').src"),betaPickerCover);
assert.equal(await ev("document.querySelectorAll('#sm-list [data-source]').length"),3);
assert.equal(await state('Gamma.gls'),'missing');
await check("document.querySelector('#sm-list').textContent.includes('Beta displayed name')",'cached display label');
await check("document.querySelector('#sm-list').textContent.includes('Alpha custom')",'custom display label');
await check("document.querySelector('#storage-manager').scrollWidth<=document.querySelector('#storage-manager').clientWidth+2",'mobile overflow');
const initial=await snapshot();
await pick('Beta.mdx');await ev("window.confirm=()=>false");await click('#sm-remove');assert.deepEqual(await snapshot(),initial,'cancel must not modify files');
await ev("window.confirm=()=>true;localStorage.setItem('forcesync','1');window.lockReady=false;void navigator.locks.request('slovar-cloud:d_testfixture',async()=>{window.lockReady=true;await new Promise(r=>window.releaseCloudLock=r);});");
await until(()=>ev("window.lockReady"),'held lock');
await click('#sm-remove');await until(()=>ev("document.querySelector('#sm-refresh').disabled"),'queued eviction');
assert.deepEqual(await snapshot(),initial,'mutation waits for the existing sync lock');
await ev("window.releaseCloudLock()");
await until(async()=>await state('Beta.mdx')==='removed'&&await ev("!document.querySelector('#sm-refresh').disabled"),'remove completed');
let snap=await snapshot();
assert.deepEqual([...snap.m.excluded].sort(),['Beta.mdd','Beta.mdx']);
assert.ok(!snap.files.includes(initial.m.items['Beta.mdx'].stored));assert.ok(!snap.files.includes(initial.m.items['Beta.mdd'].stored));
assert.ok(snap.files.includes(initial.m.items['shared.css'].stored));assert.ok(snap.files.includes('manifest.previous.json'));
assert.ok(snap.files.includes(initial.m.items['Alpha.gls'].stored));
await check("localStorage.getItem('storage-test-card')==='sentinel'&&JSON.parse(localStorage.getItem('dnames'))['Alpha.gls']==='Alpha custom'",'unrelated settings preserved');
await check("(async()=>{const r=await navigator.storage.getDirectory();return await(await(await(await r.getDirectoryHandle('unrelated-user-data')).getFileHandle('keep')).getFile()).text()==='protected'})()",'unrelated OPFS retained');
await close();
// Simulate an interrupted primary-manifest write. The verified fallback must
// preserve the explicit eviction, not automatically restore the dictionary.
await ev("(async()=>{const r=await navigator.storage.getDirectory(),d=await(await r.getDirectoryHandle('cloud')).getDirectoryHandle('d_testfixture'),w=await(await d.getFileHandle('manifest.json')).createWritable();await w.write('{');await w.close();})()");
await send('Page.reload',{ignoreCache:true});await open();assert.equal(await state('Beta.mdx'),'removed');
const extraBytes=mdxFixture([['\\more.css',Buffer.from('p{font-weight:normal}')]],{mdd:true}).bytes;
const extra={name:'Beta.1.mdd',base64:extraBytes.toString('base64'),size:extraBytes.length};
const extraPayload=[...payload,extra],mockExtra=mock.replace(fixtureJson,JSON.stringify(extraPayload));
await ev(mockExtra);await click('#sm-sync');await until(()=>ev("!!document.querySelector('#mobile-cloud-open')&&!document.querySelector('#storage-manager').open"),'normal sync');
assert.deepEqual(await ev("window.downloads"),['Gamma.gls'],'normal sync repairs missing physical file without restoring evicted dictionary');
await open();assert.equal(await state('Gamma.gls'),'downloaded');assert.equal(await state('Beta.mdx'),'removed');
await pick('Beta.mdx');await ev("window.confirm=()=>true");await click('#sm-restore');
await until(()=>ev("!!document.querySelector('#mobile-cloud-open')&&!document.querySelector('#storage-manager').open"),'restore sync');
assert.deepEqual((await ev("window.downloads")).sort(),['Beta.1.mdd','Beta.mdd','Beta.mdx','Gamma.gls']);
await open();assert.equal(await state('Beta.mdx'),'downloaded');assert.deepEqual((await snapshot()).m.excluded,[]);
// Updating two owned MDX components must never publish half a revision.
const oldGroup=await snapshot();
const newer=extraPayload.map(f=>['Beta.mdx','Beta.mdd'].includes(f.name)?{...f,modified:'2026-02-01'}:f);
const newMock=mock.replace(fixtureJson,JSON.stringify(newer)).replace("modified:'2026-01-01'","modified:f.modified||'2026-01-01'");
await close();await ev(newMock);
await ev("(()=>{const base=window.fetch,delay=window.setTimeout;window.setTimeout=(fn,ms,...a)=>delay(fn,[1500,3000,4500,6000].includes(ms)?1:ms,...a);window.fetch=async(input,opts)=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.href);if(u.hostname==='storage-fixture.test'&&decodeURIComponent(u.pathname.slice(1))==='Beta.mdd')return new Response('',{status:404});return base(input,opts);};})()");
await click('#mobile-cloud-sync');await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'failed grouped revision');
const failedGroup=await snapshot();
for(const name of ['Beta.mdx','Beta.mdd','Beta.1.mdd']){assert.deepEqual(failedGroup.m.items[name],oldGroup.m.items[name]);assert.ok(failedGroup.files.includes(oldGroup.m.items[name].stored));}
await ev(newMock);await click('#mobile-cloud-sync');await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'complete grouped revision');
const committedGroup=await snapshot();
for(const name of ['Beta.mdx','Beta.mdd']){assert.equal(committedGroup.m.items[name].modified,'2026-02-01');assert.notEqual(committedGroup.m.items[name].stored,oldGroup.m.items[name].stored);assert.ok(!committedGroup.files.includes(oldGroup.m.items[name].stored));}
await open();assert.equal(await state('Beta.mdx'),'downloaded');
// Later fixture scenarios expect the original dates; restore original versions.
await close();await ev(mockExtra);await click('#mobile-cloud-sync');await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'restore fixture dates');await open();
// A stale plan cannot delete a dictionary changed by another writer.
await pick('Alpha.gls');await ev("(async()=>{const r=await navigator.storage.getDirectory(),d=await(await r.getDirectoryHandle('cloud')).getDirectoryHandle('d_testfixture'),m=JSON.parse(await(await(await d.getFileHandle('manifest.json')).getFile()).text()),w=await(await d.getFileHandle(m.items['Alpha.gls'].stored)).createWritable();await w.write('changed');await w.close();})()");
await click('#sm-remove');await until(()=>ev("!document.querySelector('#sm-refresh').disabled&&document.querySelector('#sm-status').textContent.length>0"),'stale plan rejected');
assert.equal((await snapshot()).m.excluded.length,0);assert.equal(await state('Alpha.gls'),'partial');
await close();await ev(mockExtra);await ev("document.querySelector('#mobile-cloud-sync').click()");await until(()=>ev("!!document.querySelector('#mobile-cloud-open')"),'repair changed file');
assert.deepEqual(await ev("window.downloads"),['Alpha.gls']);
await open();assert.equal(await state('Alpha.gls'),'downloaded');
// The old cloud listing must be refreshed under the mutation lock.
await close();await ev(mockExtra);
await ev("(()=>{const base=window.fetch;window.listCalls=0;window.fetch=async (input,opts)=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.href);const r=await base(input,opts);if(u.hostname==='cloud-api.yandex.net'&&!u.pathname.endsWith('/download')){window.listCalls++;if(window.listCalls===1){const data=await r.json();data._embedded.items=data._embedded.items.filter(f=>f.name!=='Alpha.gls');data._embedded.total=data._embedded.items.length;return Response.json(data);}}return r;};window.lockReady=false;void navigator.locks.request('slovar-cloud:d_testfixture',async()=>{window.lockReady=true;await new Promise(r=>window.releaseCloudLock=r);});})()");
await until(()=>ev("window.lockReady"),'stale listing lock');
await click('#mobile-cloud-sync');await until(()=>ev("window.listCalls===1&&!!document.querySelector('#cbar')"),'old cloud list planned');
const oldAlpha=(await snapshot()).m.items['Alpha.gls'].stored;
await ev("(async()=>{const r=await navigator.storage.getDirectory(),d=await(await r.getDirectoryHandle('cloud')).getDirectoryHandle('d_testfixture'),m=JSON.parse(await(await(await d.getFileHandle('manifest.json')).getFile()).text()),w=await(await d.getFileHandle('manifest.json')).createWritable();m.name='Newer concurrent revision';await w.write(JSON.stringify(m));await w.close();window.releaseCloudLock();})()");
await until(()=>ev("window.listCalls>=2&&!!document.querySelector('#mobile-cloud-open')"),'refreshed listing applied');
assert.equal((await snapshot()).m.items['Alpha.gls'].stored,oldAlpha);
assert.ok((await snapshot()).files.includes(oldAlpha));
await open();
// Remove all dictionaries, preserve common resources and the other library, and ensure the empty library remains manageable.
await click('#sm-select-visible');await click('#sm-remove');await until(()=>ev("document.querySelectorAll('#sm-list [data-state=removed]').length===3&&!document.querySelector('#sm-refresh').disabled"),'remove all');
snap=await snapshot();assert.equal(snap.m.excluded.length,5);assert.ok(snap.files.includes(initial.m.items['shared.css'].stored));
await close();await until(()=>ev("!!document.querySelector('#cstorage')"),'empty library screen');
await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!document.querySelector('#cstorage')"),'empty library retained after reload');await click('#cstorage');
await until(()=>ev("document.querySelectorAll('#sm-list [data-state=removed]').length===3"),'all removed visible after reload');
await ev("document.querySelector('#sm-library').value="+JSON.stringify(otherLink)+";document.querySelector('#sm-library').dispatchEvent(new Event('change'))");assert.equal(await state('Other.gls'),'downloaded');
await check("!document.querySelector('#storage-manager').scrollWidth||document.querySelector('#storage-manager').scrollWidth<=document.querySelector('#storage-manager').clientWidth+2",'mobile layout');
await close();
await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
await send('Emulation.setTouchEmulationEnabled',{enabled:false});
await send('Network.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0 Safari/537.36'});
await send('Page.reload',{ignoreCache:true});await until(()=>ev("!!window.__dbg&&!!document.querySelector('#cstorage')"),'desktop empty library');
await ev("document.querySelector('#settingsbtn').click();document.querySelector('#storage-settings').click()");
await until(()=>ev("document.querySelector('#storage-manager').open&&!document.querySelector('#sm-refresh').disabled"),'desktop settings entry');
await check("document.querySelector('#storage-manager').scrollWidth<=document.querySelector('#storage-manager').clientWidth+2",'desktop overflow');
// An unreadable cache does not hide healthy libraries, and an IFO without IDX/DICT is incomplete.
await ev("(async()=>{const r=await navigator.storage.getDirectory(),cloud=await r.getDirectoryHandle('cloud');const write=async(d,n,v)=>{const w=await(await d.getFileHandle(n,{create:true})).createWritable();await w.write(v);await w.close();};const bad=await cloud.getDirectoryHandle('d_brokenfixture',{create:true});await write(bad,'manifest.json','{');await write(bad,'fa_0','orphan');const star=await cloud.getDirectoryHandle('d_starfixture',{create:true});await write(star,'fa_0','test');await write(star,'manifest.json',JSON.stringify({name:'Star fixture',link:'https://disk.yandex.ru/d/starfixture',items:{'Star.ifo':{path:'Star.ifo',stored:'fa_0',size:4,md5:'',modified:'2026-01-01'}}}));const fresh=await cloud.getDirectoryHandle('d_firstfixture',{create:true});await write(fresh,'manifest.json','{');})()");
await click('#sm-refresh');await until(()=>ev("!document.querySelector('#sm-refresh').disabled&&document.querySelector('#sm-library').options.length===3"),'healthy libraries after isolated corruption');
await check("document.querySelector('#sm-status').textContent.includes('d_brokenfixture')",'corruption reported separately');
await ev("document.querySelector('#sm-library').value='https://disk.yandex.ru/d/starfixture';document.querySelector('#sm-library').dispatchEvent(new Event('change'))");
assert.equal(await state('Star.ifo'),'partial');
await close();
// First-time sync through Safari writer: the backup must exist before any actual download.
await ev(mockExtra);await ev("(()=>{const base=window.fetch;window.firstBackupVerified=false;window.fetch=async(input,opts)=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.href);if(u.hostname==='cloud-api.yandex.net'&&u.pathname.endsWith('/download')){const r=await navigator.storage.getDirectory(),d=await(await r.getDirectoryHandle('cloud')).getDirectoryHandle('d_firstfixture'),m=JSON.parse(await(await(await d.getFileHandle('manifest.previous.json')).getFile()).text());window.firstBackupVerified=m.link==='https://disk.yandex.ru/d/firstfixture';}return base(input,opts);};})()");
await ev("document.querySelector('#clink').value='https://disk.yandex.ru/d/firstfixture';document.querySelector('#cgo').click()");
await until(()=>ev("window.__dbg.state.ready&&window.__dbg.state.sources.some(s=>s.id==='Alpha.gls')"),'first cache initialization');
await check("window.firstBackupVerified",'verified first manifest fallback before download');
assert.equal(await ev("localStorage.getItem('cloudlink')"),'https://disk.yandex.ru/d/firstfixture');
// Attempt B without a cache, leave A active, then remove A's dictionary.
await ev("window.fetch=async()=>new Response(JSON.stringify({message:'fixture unavailable'}),{status:404});document.querySelector('#cloud').click();");
await until(()=>ev("!!document.querySelector('#clink')"),'switch cloud screen');
await ev("document.querySelector('#clink').value='https://disk.yandex.ru/d/failedfixture';document.querySelector('#cgo').click()");
await until(()=>ev("!!document.querySelector('#cstorage')&&!document.querySelector('#cgo').disabled"),'failed switch');
assert.equal(await ev("localStorage.getItem('cloudlink')"),'https://disk.yandex.ru/d/firstfixture');
await click('#cstorage');await until(()=>ev("!document.querySelector('#sm-refresh').disabled&&document.querySelector('#sm-library').value==='https://disk.yandex.ru/d/firstfixture'"),'actual active library selected');
await pick('Alpha.gls');await ev("window.confirm=()=>true");await click('#sm-remove');
await until(async()=>await state('Alpha.gls')==='removed'&&await ev("!document.querySelector('#sm-refresh').disabled&&window.__dbg.state.ready"),'active index refreshed after failed switch');
await check("!window.__dbg.state.sources.some(s=>s.id==='Alpha.gls')",'deleted source not left active');
// Google origin policy and real StarDict paired update: the old index/body
// must remain readable after a failed download of the replacement body.
await close();
const starIdx=(off,len)=>{const b=Buffer.alloc(14);b.write('alpha');b.writeUInt32BE(off,6);b.writeUInt32BE(len,10);return b;};
const starFiles=(rev)=>[
 ['Pair.ifo',Buffer.from('StarDict\nbookname=Pair\nwordcount=1\nsametypesequence=m\n')],
 ['Pair.idx',starIdx(rev===1?0:5,5)],
 ['Pair.dict',Buffer.from(rev===1?'FIRSTwrong':'wrongFINAL')]
].map(([name,b],i)=>({id:'f'+i,name,size:b.length,base64:b.toString('base64'),modifiedTime:rev===1?'2026-01-01':'2026-02-01'}));
const googleMock=(rev,fail)=>"(()=>{const data="+JSON.stringify(starFiles(rev))+",native=window.fetch.bind(window);window.googlePolicies=[];window.fetch=async(input,opts)=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,location.href);if(u.hostname!=='www.googleapis.com')return native(input,opts);window.googlePolicies.push(opts?.referrerPolicy);if(u.pathname.endsWith('/star-pair'))return Response.json({name:'Pair fixture',mimeType:'application/vnd.google-apps.folder'});if(u.searchParams.get('alt')==='media'){const id=u.pathname.split('/').pop(),f=data.find(x=>x.id===id);if("+JSON.stringify(fail)+"&&id==='f2')return new Response('',{status:404});return new Response(Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0)));}return Response.json({files:data.map(f=>({...f,mimeType:'application/octet-stream'}))});};})()";
const googleLink='https://drive.google.com/drive/folders/star-pair';
const connectGoogle=async()=>{const before=await ev('window.__dbg.state.thematicGeneration');await ev("document.querySelector('#cloud').click();");await until(()=>ev("!!document.querySelector('#clink')"),'Google screen');await ev("localStorage.setItem('gkey','fixture-not-real-key');document.querySelector('#clink').value="+JSON.stringify(googleLink)+";document.querySelector('#cgo').click();");await until(()=>ev("window.__dbg.state.ready&&window.__dbg.state.sources.some(s=>s.id==='Pair.ifo')&&!document.querySelector('#clink')&&window.__dbg.state.thematicGeneration!=="+JSON.stringify(before)),'Google StarDict ready');};
const alpha=()=>ev("(async()=>{const r=await window.__dbg.call({t:'article',h:'alpha',enabled:[true],exact:true});return r.parts.flatMap(p=>p.entries).map(e=>e.html).join(' ');})()");
await ev(googleMock(1,false));await connectGoogle();assert.match(await alpha(),/FIRST/);assert.ok((await ev("window.googlePolicies")).every(x=>x==='origin'));
await ev(googleMock(2,true));await connectGoogle();assert.match(await alpha(),/FIRST/);assert.ok(!(await alpha()).includes('wrong'));
await ev(googleMock(2,false));await connectGoogle();assert.match(await alpha(),/FINAL/);assert.ok((await ev("window.googlePolicies")).every(x=>x==='origin'));
if(process.env.SLOVAR_STORAGE_SCREENSHOT){const {writeFile}=await import('node:fs/promises');const shot=await send('Page.captureScreenshot',{format:'png'});await writeFile(process.env.SLOVAR_STORAGE_SCREENSHOT,Buffer.from(shot.data,'base64'));}
console.log('Storage manager: real OPFS, legacy manifest, multi-library, names, cancellation, MDX/MDD grouped eviction, shared assets, settings, Safari writer fallback, cross-tab lock, interrupted manifest recovery, offline reload, ordinary sync skip, exact missing-file repair, restoration, stale plan, remove all, desktop settings, responsive layout, dynamic companion exclusion, stale remote listing, first manifest, isolated corruption, StarDict completeness and failed switch PASS');
assert.equal(errors.length,0,errors.join(';'));

}finally{ws?.close();browser.kill();await new Promise(r=>srv.close(r));await wait(300);await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200});}
