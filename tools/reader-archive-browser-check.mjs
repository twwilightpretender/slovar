// Standalone synthetic browser test: no node_modules, app data or existing profile.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {stripTypeScriptTypes} from 'node:module';
const root=fileURLToPath(new URL('../src/ui/',import.meta.url));
const profile=await mkdtemp(path.join(tmpdir(),'slovar-archive-synthetic-'));
const server=createServer(async(req,res)=>{
  try{
    const name=new URL(req.url,'http://localhost').pathname;
    if(name==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset="utf-8"><div id="settings"></div>');return;}
    if(!/^\/(?:reader-[a-z-]+|locale)(?:\.ts)?$/.test(name)){res.writeHead(404).end();return;}
    const file=path.join(root,name.slice(1).replace(/\.ts$/,'')+'.ts');
    res.setHeader('content-type','text/javascript');res.end(stripTypeScriptTypes(await readFile(file,'utf8'),{mode:'strip'}));
  }catch{res.writeHead(404).end();}
});
let browser,socket;
const wait=()=>new Promise(r=>setTimeout(r,80));
try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  console.log('Synthetic test server listening; starting isolated browser.');
  const origin='http://127.0.0.1:'+server.address().port;
  browser=spawn(process.env.SLOVAR_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,origin],
    {windowsHide:true,stdio:'ignore'});
  let launchError;browser.on('error',e=>launchError=e);
  let port;
  for(let i=0;i<150&&!port;i++){if(launchError)throw launchError;try{port=(await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\s/)[0];}catch{await wait();}}
  assert.ok(port,'isolated browser startup');
  console.log('Isolated browser started; connecting CDP.');
  const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('CDP connection timeout')),10000);socket.onopen=()=>{clearTimeout(timeout);resolve();};socket.onerror=e=>{clearTimeout(timeout);reject(e);};});
  let serial=0;const pending=new Map();
  socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.consoleAPICalled')console.log(...m.params.args.map(a=>a.value??a.description));if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(p)m.error?p.reject(m.error):p.resolve(m.result);}};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;const timeout=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},20000);pending.set(id,{resolve:v=>{clearTimeout(timeout);resolve(v);},reject:e=>{clearTimeout(timeout);reject(e);}});socket.send(JSON.stringify({id,method,params}));});
  await send('Runtime.enable');
  await send('Page.navigate',{url:origin+'/'});
  for(let i=0;i<100;i++){const r=await send('Runtime.evaluate',{expression:'location.origin+":"+!!document.querySelector("#settings")',returnByValue:true});if(r.result?.value===origin+':true')break;await wait();}

  const result=await send('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
    console.log('Loading synthetic test modules');
    const check=(v,label)=>{if(!v)throw Error(label);};
    const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
    const books=await import('${origin}/reader-book-store');
    const journal=await import('${origin}/reader-book-journal');
    const notes=await import('${origin}/reader-research-store');
    const archive=await import('${origin}/reader-archive');
    const format=await import('${origin}/reader-archive-format');
    const files=await import('${origin}/reader-files');
    console.log('Modules loaded');
    check(localStorage.length===0,'fresh synthetic profile');
    const doc=(n,b,f)=>({id:id(n),title:f,book:{id:id(b),title:f,chapter:'Глава',path:'x',part:1,totalParts:1,number:1,total:1,format:f,...(f==='pdf'?{page:1}:{})}});
    const epub=doc(2,20,'epub'),pdf=doc(3,30,'pdf');
    const catalog={active:'legacy',documents:[{id:'legacy',title:'TXT'},epub,pdf]};
    localStorage.setItem(files.libraryKey,JSON.stringify(catalog));
    localStorage.setItem(files.textKey('legacy'),'Synthetic TXT');
    localStorage.setItem(files.textKey(id(4)),'Other TXT');
    localStorage.setItem('reader-bookmarks-v1:'+id(20),JSON.stringify([{id:id(70),documentId:id(2),offset:1,title:'bookmark',created:'2026-12-07'}]));
    localStorage.setItem('reader-book-position-v1:'+id(20),JSON.stringify({documentId:id(2),fraction:.5}));
    localStorage.setItem(files.viewKey('legacy'),JSON.stringify({caret:2,readingScroll:4}));
    localStorage.setItem('reader-preferences-v1',JSON.stringify({size:20,width:50}));
    const original=new Blob(['%PDF-1.7 synthetic original'],{type:'application/pdf'});
    await books.putBookSections([{id:id(2),bookId:id(20),text:'EPUB text'}]);
    await books.putBookSections([{id:id(3),bookId:id(30),text:'PDF text'}],original);
    const n={id:id(60),documentId:id(2),bookId:id(20),title:'EPUB',language:'de',start:0,end:4,quote:'EPUB',before:'',after:' text',comment:'note',created:'2026-12-07',updated:'2026-12-07'};
    await notes.putNote(n);
    await notes.putNote({...n,id:id(61),documentId:id(99),bookId:id(98),comment:'deleted book'});
    console.log('Synthetic data written');
    const blob=await archive.createResearchArchive(),decoded=await format.decodeArchive(blob);
    console.log('Archive decoded');
    check(decoded.manifest.notes.length===2,'all notes including deleted book');
    check(notes.anchorMatches('EPUB text',decoded.manifest.notes[0]),'exact anchor');
    check(decoded.manifest.storage.some(([k,v])=>k===files.textKey(id(4))&&v==='Other TXT'),'all TXT');
    check(await decoded.pdfs[0].text()===await original.text(),'original PDF bytes');
    check(decoded.manifest.sections.length===2,'immutable sections');
    const before=JSON.stringify({...localStorage});
    archive.attachResearchArchive(document.querySelector('#settings'),()=>true,()=>{});
    check(document.querySelector('#reader-archive-export')&&document.querySelector('#reader-archive-preview')&&document.querySelectorAll('#settings button').length===2,'export and preview only; no restore mutation');
    check(JSON.stringify({...localStorage})===before,'preview UI does not mutate live data');
    let rejected=false;try{await format.decodeArchive(blob.slice(0,blob.size-1));}catch{rejected=true;}check(rejected,'malformed archive refused');
    // Interrupted import: exact cleanup, repeatable; live EPUB/PDF and notes survive.
    await books.putBookSections([{id:id(8),bookId:id(80),text:'interrupted'}],original);
    journal.beginBookOperation('import',id(80),[id(8)]);
    await journal.withBookOperationLock(journal.reconcileBookOperations);
    await journal.withBookOperationLock(journal.reconcileBookOperations);
    check(!(await books.allBookRecords()).some(r=>r.bookId===id(80)),'interrupted import cleaned');
    journal.beginBookOperation('delete',id(20),[id(2)]);
    await journal.withBookOperationLock(journal.reconcileBookOperations);
    check(await books.readBookSection(id(2),id(20))==='EPUB text','referenced delete retained');
    journal.beginBookOperation('delete',id(20),[id(2)]);
    localStorage.setItem(files.libraryKey,JSON.stringify({...catalog,documents:catalog.documents.filter(d=>d.id!==id(2))}));
    await journal.withBookOperationLock(journal.reconcileBookOperations);
    await journal.withBookOperationLock(journal.reconcileBookOperations);
    check(!(await books.allBookRecords()).some(r=>r.bookId===id(20)),'interrupted delete cleaned');
    check((await notes.allNotes()).length===2,'delete preserves notes');
    check(await books.readBookSection(id(3),id(30))==='PDF text','neighbor survives');
    check(await(await books.readPdfOriginal(id(30))).text()===await original.text(),'neighbor original survives');
    await journal.withBookOperationLock(async()=>{
      let blocked=false;try{await journal.withBookOperationLock(async()=>{});}catch{blocked=true;}check(blocked,'concurrent book operation refused');
    });
    return 'PASS: isolated IndexedDB/Blob backup round-trip, read-only export/preview, exact import/delete recovery, note/neighbor preservation, Web Lock contention';
  })()`});
  if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));
  console.log(result.result.value);
}finally{
  socket?.close();
  if(browser&&!browser.killed){browser.kill();await new Promise(r=>{browser.once('exit',r);setTimeout(r,2500);});}
  server.closeAllConnections();server.close();
  const resolved=path.resolve(profile),base=path.resolve(tmpdir())+path.sep;
  if(!resolved.startsWith(base)||!path.basename(resolved).startsWith('slovar-archive-synthetic-'))throw Error('Unsafe test cleanup path');
  await rm(resolved,{recursive:true,force:true,maxRetries:3}).catch(e=>console.warn('Synthetic profile cleanup:',e.message));
}
