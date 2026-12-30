import {pageSocket} from './browser-page.mjs';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { releaseProfile } from './release-browser-fixture.js';
import { checkArticleNavigation } from './article-navigation-check.js';
import { checkOfflineReader, checkReader, checkSynonyms } from './reader-synonyms-check.js';

const dist = fileURLToPath(new URL('../dist/',import.meta.url));
// Optional historical production artifact, served at exactly the same origin
// until the first update in the PWA test. All profile data is synthetic.
const previousDist=process.env.SLOVAR_PWA_ONLY&&process.env.SLOVAR_PREVIOUS_DIST;
const profile = await mkdtemp(path.join(tmpdir(),'slovar-test-'));
const edge = process.env.SLOVAR_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const wait = (ms=60) => new Promise(resolve=>setTimeout(resolve,ms));
async function until(task, description){
  const limit=Date.now()+((process.env.SLOVAR_SMART_ROOT||process.env.SLOVAR_EXT_ROOT||process.env.SLOVAR_PERF_ROOT||process.env.SLOVAR_PERF_CACHE_ONLY)?360000:(process.env.SLOVAR_ARTICLE_OPENING_ONLY||process.env.SLOVAR_EN_LEX_ONLY||process.env.SLOVAR_EN_LEX_INSPECT)?90000:14000);
  while(Date.now()<limit){
    const value=await task();
    if(value)return value;
    await wait();
  }
  throw Error('Timed out: '+description);
}
const page = await readFile(path.join(dist,'index.html'),'utf8');
const sw = await readFile(path.join(dist,'sw.js'),'utf8');
const previousSw=previousDist?await readFile(path.join(previousDist,'sw.js'),'utf8'):sw;
const manifest = JSON.parse(await readFile(path.join(dist,'fr/manifest.json'),'utf8'));
const lefff = await readFile(path.join(dist,'fr/lefff.json'),'utf8')+'\n';
const digest = createHash('sha256').update(lefff).digest('hex');
const contentType={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.css':'text/css','.json':'application/json'};
let extendedFixture;
if(process.env.SLOVAR_EXT_ROOT){
  const {build}=await import('vite');
  const result=await build({configFile:false,publicDir:false,logLevel:'silent',build:{write:false,minify:false,lib:{entry:fileURLToPath(new URL('./extended-fixture.js',import.meta.url)),formats:['es'],fileName:'extended-fixture'}}});
  extendedFixture=(Array.isArray(result)?result[0]:result).output.find(item=>item.type==='chunk').code;
}
let stabilizationFixture;
if(process.env.SLOVAR_STABILIZATION_ONLY){
  const {build}=await import('vite');
  const result=await build({configFile:false,publicDir:false,logLevel:'silent',build:{write:false,minify:false,lib:{entry:fileURLToPath(new URL('./stabilization-fixture.js',import.meta.url)),formats:['es'],fileName:'stabilization-fixture'}}});
  stabilizationFixture=(Array.isArray(result)?result[0]:result).output.find(item=>item.type==='chunk').code;
}
let englishFail=false,englishAdvance=false,lexiconFail=false,plusFail=false;
let newShell=0, newPack=false, failAsset=false, failPart=false, refetches=0, futurePack=false, badManifest=false, unexpectedParts=0;
const server=createServer(async (req,res)=>{
  if(req.url==='/outside'){res.writeHead(200,{'content-type':'text/html'}).end('<!doctype html><title>Outside app</title>');return;}
  const relative=new URL(req.url,'http://localhost').pathname.slice('/slovar/'.length)||'index.html';
  const servingRoot=path.resolve(!newShell&&previousDist?previousDist:dist);
  const file=path.resolve(servingRoot,relative);
  if(!file.startsWith(servingRoot+path.sep) || !req.url.startsWith('/slovar/')){res.writeHead(404).end();return;}
  res.setHeader('content-type',contentType[path.extname(file)] || 'application/octet-stream');
  res.setHeader('cache-control','no-store');
  try{
    if(relative==='extended-fixture.js'&&extendedFixture){res.end(extendedFixture);return;}
    if(relative==='stabilization-fixture.js'&&stabilizationFixture){res.end(stabilizationFixture);return;}
    if(relative==='stabilization-frame.html'&&stabilizationFixture){res.end('<script type="module">import * as fixture from "./stabilization-fixture.js";window.fixture=fixture;</script>');return;}
    if(relative==='sw.js'){
      const script=newShell?sw.replace(/slovar-shell-[a-f0-9]{16}/,'slovar-shell-regression-v'+(newShell+1)):previousSw;
      res.end(script.replace("self.addEventListener('install'", "SHELL.push('assets/__pwa-lazy-"+newShell+".txt');\nself.addEventListener('install'"));return;
    }
    if(relative.startsWith('assets/__pwa-lazy-')){
      if(!failAsset && relative==='assets/__pwa-lazy-'+newShell+'.txt')res.end('shell-'+newShell);else res.writeHead(404).end();return;
    }
    if(relative==='index.html' && newShell){res.end(page.replace('<head>', '<head><meta name="fixture-shell" content="'+newShell+'">'));return;}
    if(relative.startsWith('assets/') && failAsset){res.writeHead(503).end();return;}
    if(relative==='en-plus/manifest.json'&&plusFail){
      const m=JSON.parse(await readFile(file,'utf8'));m['academic.gz']='a'.repeat(64);res.end(JSON.stringify(m));return;
    }
    if(relative==='en-plus/academic.gz'&&plusFail){res.end('bad data');return;}
    if(relative==='en-lex/manifest.json'&&lexiconFail){
      const m=JSON.parse(await readFile(file,'utf8'));m['corpus.gz']='a'.repeat(64);res.end(JSON.stringify(m));return;
    }
    if(relative==='en-lex/corpus.gz'&&lexiconFail){res.end('bad data');return;}
    if(relative==='en/manifest.json'&&englishAdvance){res.end(JSON.stringify({'paradigms.gz':'a'.repeat(64)}));return;}
    if(relative==='en/paradigms.gz'&&englishFail){res.end('bad data');return;}
    if(relative==='fr/manifest.json' && newPack){
      res.end(JSON.stringify({...manifest,'lefff.json':digest,
        ...(futurePack?{'future-module.gz':'a'.repeat(64)}:{}),
        ...(badManifest?{'../unsafe.json':'b'.repeat(64)}:{})}));return;
    }
    if(relative==='fr/future-module.gz'){unexpectedParts++;res.writeHead(404).end();return;}
    if(relative==='fr/lefff.json' && newPack){refetches++;if(failPart)res.writeHead(503).end();else res.end(lefff);return;}
    res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/slovar/';
const browser=spawn(edge,['--headless','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,process.env.SLOVAR_PUBLIC_ANALYTICS_ONLY?'about:blank':url+'?platinum=0'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let browserLog='';
browser.stderr.on('data',chunk=>{browserLog=(browserLog+chunk).slice(-6000)});
browser.on('error',error=>{browserLog+=String(error)});
let socket;
try{
  const port=await until(async()=>{
    try{return (await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\s/)[0];}catch{return false;}
  },'Edge startup');
  socket=await pageSocket(port);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let id=0;
  const pending=new Map();
  socket.onclose=()=>{
    for(const item of pending.values())item.reject(Error('Edge debugging connection closed'));
    pending.clear();
  };
  socket.onmessage=({data})=>{
    const reply=JSON.parse(data), item=pending.get(reply.id);
    if(!item)return;
    pending.delete(reply.id);
    if(reply.error)item.reject(Error(JSON.stringify(reply.error)));else item.resolve(reply.result);
  };
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
    if(socket.readyState!==WebSocket.OPEN){reject(Error('Edge debugging connection is not open: '+method));return;}
    const requestId=++id;
    const timeout=setTimeout(()=>{pending.delete(requestId);reject(Error('CDP timeout: '+method));},process.env.SLOVAR_SMART_ROOT||process.env.SLOVAR_EXT_ROOT||process.env.SLOVAR_PERF_ROOT||(process.env.SLOVAR_PERF_CACHE_ONLY||process.env.SLOVAR_SYNTHETIC_BENCH)?360000:30000);
    pending.set(requestId,{resolve:value=>{clearTimeout(timeout);resolve(value);},reject:error=>{clearTimeout(timeout);reject(error);}});
    socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
  });
  async function run(expression){
    const reply=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(reply.exceptionDetails)throw Error(reply.exceptionDetails.exception?.description ?? JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  }
  const evaluate=(fn,...args)=>run('('+fn.toString()+')('+args.map(arg=>JSON.stringify(arg)).join(',')+')');
  const query=expression=>until(async()=>{try{return await run(expression);}catch{return false;}},expression);
  async function click(selector){
    if(selector!=='#reader-settings-toggle'&&await evaluate(s=>{const el=document.querySelector(s),menu=document.querySelector('#reader-settings');return !!el&&!!menu&&menu.contains(el)&&!menu.getClientRects().length;},selector))await click('#reader-settings-toggle');
    const center=await until(()=>evaluate(async s=>{
      const element=document.querySelector(s);
      if(!element || !element.getClientRects().length)return null;
      const current=element.getBoundingClientRect();
      if(current.top < 0 || current.bottom > innerHeight || current.left < 0 || current.right > innerWidth) {
        element.scrollIntoView({block:'center'});
      }
      const r=element.getBoundingClientRect();
      const x=r.x+r.width/2,y=r.y+r.height/2;
      // The next paint can still move a control after a viewport or font change.
      // CDP clicks a fixed point, so confirm it still targets the same control.
      if(!document.hidden)await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(!element.isConnected)return null;
      const currentRect=element.getBoundingClientRect();
      if(Math.abs(x-currentRect.x-currentRect.width/2)>1||Math.abs(y-currentRect.y-currentRect.height/2)>1)return null;
      if(!element.contains(document.elementFromPoint(x,y))){
        element.scrollIntoView({block:'center',inline:'nearest'});
        return null;
      }
      return {x,y};
    },selector),selector);
    for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...center});
  }
  async function key(key,code=key,modifiers=0){
    const vk={Enter:13,Escape:27,ArrowDown:40,a:65}[key];
    for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key,code,modifiers,windowsVirtualKeyCode:vk});
  }
  async function enter(selector,value){
    await click(selector);
    await key('a','KeyA',2);
    await send('Input.insertText',{text:value});
    if(selector.startsWith('#fr-panel'))await click('#fr-panel form button');
    else await key('Enter');
  }
  const panel='.fr-result';
  const snapshot=()=>evaluate(()=>[...document.querySelectorAll('.fr-result > section')].map(e=>({
    lemma:e.querySelector('h3')?.textContent,
    readings:[...e.querySelectorAll('.fr-reading')].map(r=>[...r.querySelectorAll('strong,small')].map(part=>part.textContent).join(' · ')),
    text:e.textContent,
    marked:[...e.querySelectorAll('.fr-match')].map(r=>r.textContent),
  })));
  async function search(word){
    const before=(await send('Runtime.evaluate',{expression:'document.querySelector(".fr-result").firstChild'})).result.objectId;
    await enter('#fr-panel input',word);
    if(before){
      await until(async()=>!(await send('Runtime.callFunctionOn',{objectId:before,functionDeclaration:'function(){return this.isConnected}',returnByValue:true})).result.value,'new result for '+word);
      await send('Runtime.releaseObject',{objectId:before});
    }
    await query('document.querySelector(".fr-result").textContent && !document.querySelector(".fr-result").textContent.trimStart().startsWith("Разбор…")');
    return snapshot();
  }
  async function lookup(word,lemma,...patterns){
    const records=await search(word);
    const named=records.filter(card=>card.lemma===lemma);
    const match=named.find(card=>patterns.every(pattern=>pattern.test(card.text))) || named[0];
    assert.ok(match,word+': '+records.map(c=>c.lemma).join(', ')+ ' '+await run('document.querySelector(".fr-result").textContent.slice(0,100)'));
    for(const pattern of patterns)assert.match([match.text,...match.readings].join('\n'),pattern,word);
    return match;
  }
  async function checkPwaUpdate(){
    await query('!!navigator.serviceWorker.controller');
    assert.equal(await evaluate(async()=>await (await fetch('assets/__pwa-lazy-0.txt')).text()),'shell-0');
    const foreign=await evaluate(async()=>{const name='slovar-scoped-shell:'+encodeURIComponent(new URL('/other-app/',location.href).href)+':foreign-build';const c=await caches.open(name);await c.put(new URL('/other-app/index.html',location.href),new Response('foreign shell'));return name;});
    const profileBefore=await evaluate(releaseProfile,true);
    failAsset=true;newShell=1;
    const update=()=>evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update();});
    await update();await wait(800);
    assert.equal(await evaluate(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting),false);
    failAsset=false;await update();
    await query('(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting)()');
    await query('!document.querySelector("#pwa-update-notice").hidden');
    const oldTitle=await run('document.title');
    newShell=2;await update();
    await query("(async()=>{const cache=await caches.open('slovar-scoped-shell:'+encodeURIComponent(new URL('./',location.href).href)+':slovar-shell-regression-v3');return !!(await cache.match(new URL('assets/__pwa-lazy-2.txt',location.href)));})()");
    await wait(400);
    assert.equal(await run('document.title'),oldTitle);
    assert.equal(await evaluate(async n=>await (await (await caches.open(n)).match(new URL('/other-app/index.html',location.href))).text(),foreign),'foreign shell');

    await send('Network.enable');
    await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    assert.equal(await evaluate(async()=>await (await fetch('assets/__pwa-lazy-0.txt')).text()),'shell-0');
    await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await send('Page.navigate',{url:new URL('../outside',url).href});
    await until(async()=>{try{return await evaluate(async app=>{if(location.pathname!=='/outside'||!navigator.serviceWorker)return false;const r=await navigator.serviceWorker.getRegistration(app);return !!r?.active&&!r.waiting&&!r.installing;},url);}catch{return false;}},'waiting shell activates after last old page closes');
    assert.equal(await evaluate(async n=>await (await (await caches.open(n)).match(new URL('/other-app/index.html',location.href))).text(),foreign),'foreign shell');
    await send('Page.navigate',{url:url+'?platinum=0'});
    await query("window.__dbg && document.querySelector('meta[name=fixture-shell]')?.content==='2'");
    await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await send('Page.reload');await query("window.__dbg && document.querySelector('meta[name=fixture-shell]')?.content==='2'");
    assert.equal(await evaluate(async()=>await (await fetch('assets/__pwa-lazy-2.txt')).text()),'shell-2');
    await query("window.__dbg?.state.ready && window.__dbg.state.sources.some(s=>s.id==='Synthetic.gls')");
    assert.deepEqual(await evaluate(releaseProfile,false),profileBefore);
    await evaluate(()=>window.__dbg.show('école'));
    await query("document.querySelector('.card .body')?.shadowRoot?.textContent.includes('Synthetic article.')");
    console.log('PWA: user preferences, favorites/history, card, reader catalogue, TXT/view, EPUB section, note, bookmarks and offline dictionary PASS');
    console.log('PWA: failed install, two waiting updates, old lazy asset offline, activation and new offline reload OK');
  }
  try {
    if(!process.env.SLOVAR_PUBLIC_ANALYTICS_ONLY)await query('!!navigator.serviceWorker.controller && !!window.__dbg && !!document.querySelector("#fr-open")');
  } catch(error) {
    console.error(browserLog);
    if(socket.readyState===WebSocket.OPEN)console.error(await evaluate(async()=>({url:location.href,title:document.title,text:document.body?.textContent?.slice(0,200),worker:navigator.serviceWorker?.controller?.scriptURL,registrations:await navigator.serviceWorker?.getRegistrations().then(list=>list.map(r=>({scope:r.scope,active:r.active?.state,waiting:r.waiting?.state,installing:r.installing?.state})))})));
    throw error;
  }
  if(process.env.SLOVAR_EXAM_ONLY){
    const {checkExam}=await import('./exam-browser-check.js');
    await checkExam({send,evaluate,query,click,url});
  } else if(process.env.SLOVAR_READING_BRIDGES_ONLY){
    const {checkReadingBridges}=await import('./reading-bridges-browser-check.js');
    await checkReadingBridges({send,evaluate,query,click,profile,url});
  } else if(process.env.SLOVAR_READER_GRAMMAR_ONLY){
    const {checkReaderGrammar}=await import('./reader-grammar-browser-check.js');
    await checkReaderGrammar({send,evaluate,query,click,profile,url});
  } else if(process.env.SLOVAR_WEB_READERS_ONLY){
    const {checkWebReaders}=await import('./web-readers-check.mjs');
    await checkWebReaders({send,evaluate,query,click,url});
  } else if(process.env.SLOVAR_LESSONS_ONLY){
    const {checkLessons}=await import('./lesson-browser-check.js');
    await checkLessons({send,evaluate,query,click,profile,url});
  } else if(process.env.SLOVAR_STUDY_FLOW_ONLY){
    const {checkStudyFlow}=await import('./study-flow-check.js');
    await checkStudyFlow({send,evaluate,query,url});
  } else if(process.env.SLOVAR_STUDY_ONLY){
    const {checkStudy}=await import('./study-browser-check.js');
    await checkStudy({send,evaluate,query,url});
  } else if(process.env.SLOVAR_PUBLIC_ANALYTICS_ONLY){
    const endpoint='https://144.31.183.52/public-analytics/v2/events';
    const mock=`(()=>{const original=window.fetch.bind(window);window.__analyticsBatches=[];window.fetch=(input,init)=>{if(String(input)===${JSON.stringify(endpoint)}){window.__analyticsBatches.push({body:JSON.parse(init.body),credentials:init.credentials,referrerPolicy:init.referrerPolicy});return Promise.resolve(new Response(null,{status:204}));}return original(input,init);};})()`;
    await send('Page.enable');await send('Page.addScriptToEvaluateOnNewDocument',{source:mock});
    await send('Emulation.setDeviceMetricsOverride',{width:1440,height:960,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:url+'?platinum=0&analytics-fixture=1'});
    await query('!!window.__dbg && Array.isArray(window.__analyticsBatches)');
    const dictionary=path.join(profile,'Synthetic.gls');
    await writeFile(dictionary,'### Glossary section:\nfixtureword\nSynthetic article.\n\nsecondword\nSecond article.\n\n');
    const loadDictionary=async()=>{
      // Startup checks IndexedDB after __dbg is exposed. Replacing the drag
      // target between dragOver and drop cancels the gesture in Chromium.
      await query('window.__dbg?.state.ready || !!document.querySelector("#drop")');
      if(await run('!!window.__dbg?.state.ready'))return;
      const drag={items:[],files:[dictionary],dragOperationsMask:1};
      for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data:drag});
      await query('window.__dbg?.state.ready');
    };
    await loadDictionary();
    await enter('#q','fixtureword');
    await query("document.querySelector('.card .body')?.shadowRoot?.textContent.includes('Synthetic article.')");
    assert.equal(await run("localStorage.getItem('pd-public-analytics-id-v2')"),null);
    await query('window.__analyticsBatches.length>=1');
    const first=await run('window.__analyticsBatches[0]');
    assert.equal(first.body.counts.app_open,1);assert.equal(first.body.counts.shell_classic,1);
    assert.equal(first.credentials,'omit');assert.equal(first.referrerPolicy,'no-referrer');
    assert.equal(first.body.version,3);assert.ok(!Object.hasOwn(first.body,'browser'));
    await enter('#q','secondword');
    await query("document.querySelector('.card .body')?.shadowRoot?.textContent.includes('Second article.')");
    await evaluate(()=>{document.querySelector('.card>header').click();if(document.querySelector('.card').classList.contains('closed'))document.querySelector('.card>header').click();});
    await evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await query('window.__analyticsBatches.length>=2');
    const batches=await run('window.__analyticsBatches');
    assert.ok(batches.some(x=>x.body.counts.search_submitted>=1));
    assert.ok(batches.some(x=>x.body.counts.article_view>=1));
    assert.ok(batches.some(x=>x.body.counts.source_access>=1));
    assert.ok(!JSON.stringify(batches).includes('fixtureword')&&!JSON.stringify(batches).includes('Synthetic'));
    await click('#settingsbtn');
    await click('#settings [data-group=data]');
    assert.equal(await run("document.querySelector('#public-analytics-basic').checked"),true);
    assert.equal(await run("document.querySelector('#public-analytics-optin').checked"),false);
    const n=await run('window.__analyticsBatches.length');
    await click('label.sw:has(#public-analytics-optin)');await query('window.__analyticsBatches.length>'+n);
    const browserId=await run('window.__analyticsBatches.at(-1).body.browser');assert.match(browserId,/^[a-f0-9]{32}$/);
    await send('Page.navigate',{url:url+'?platinum=0'});await query('window.__analyticsBatches?.length>=1');
    assert.equal(await run('window.__analyticsBatches[0].body.browser'),browserId);
    await click('#settingsbtn');await click('#settings [data-group=data]');
    await click('label.sw:has(#public-analytics-basic)');await click('#setclose');
    assert.equal(await run("localStorage.getItem('pd-public-analytics-id-v2')"),null);
    const before=await run('window.__analyticsBatches.length');
    await loadDictionary();
    await enter('#q','fixtureword');await query("document.querySelector('.card .body')?.shadowRoot?.textContent.includes('Synthetic article.')");
    await evaluate(()=>window.dispatchEvent(new Event('pagehide')));await wait(300);
    assert.equal(await run('window.__analyticsBatches.length'),before);
    await send('Page.navigate',{url:url+'?platinum=1'});await query("document.querySelector('#pd-launcher')?.open");
    await click('#public-analytics-notice');await query("document.querySelector('#settings').open");
    assert.equal(await run("document.querySelector('#public-analytics-optin').checked"),false);
    assert.equal(await run("document.querySelector('#public-analytics-basic').checked"),false);
    assert.equal(await run("window.__analyticsBatches.length"),0);
    console.log('PASS real Edge: aggregate counters default on without ID, explicit audience consent, stable ID, both modes respect persisted opt-out, no lexical payload (mock receiver)');
  } else if(process.env.SLOVAR_COVERAGE_ONLY){
    const {checkCoverage}=await import('./coverage-browser-check.js');await checkCoverage({send,evaluate,query,profile,url,click});
  } else if(process.env.SLOVAR_GDOS_FOLDER){
    const {checkGdos}=await import('./gdos-browser-check.js');await checkGdos({send,evaluate,query});
  } else if(process.env.SLOVAR_PLATINUM_AUDIT_ONLY){
    const {checkPlatinumAudit}=await import('./platinum-audit-check.js');await checkPlatinumAudit({send,evaluate,query,profile,url,click});
  } else if(process.env.SLOVAR_EXT_ROOT){
    const {extended}=await import('./extended-perf.js');await extended({send,evaluate,query});
  } else if(process.env.SLOVAR_PERF_ROOT){
    const {perf}=await import('./perf-real-library.js'); await perf({send,evaluate,query,profile});
  } else if(process.env.SLOVAR_SYNTHETIC_BENCH){
    const {syntheticBenchmark}=await import('./perf-cache-check.js');
    console.log(JSON.stringify(await evaluate(syntheticBenchmark)));
  } else if(process.env.SLOVAR_PERF_CACHE_ONLY){
    const {checkPerfCache}=await import('./perf-cache-check.js'); await checkPerfCache({evaluate});
    const {starCacheCheck}=await import('./stardict-cache-check.js');await starCacheCheck({evaluate});
  } else if(process.env.SLOVAR_EN_PLUS_ONLY){
    const {checkEnglishPlus}=await import('./en-plus-browser-check.js');
    await checkEnglishPlus({send,evaluate,query,click,enter,failPlus:v=>plusFail=v});
  } else if(process.env.SLOVAR_EN_LEX_ONLY){
    const {checkEnglishLexicon}=await import('./en-lex-browser-check.js');
    await checkEnglishLexicon({send,evaluate,query,click,enter,profile,failLexicon:v=>lexiconFail=v});
  } else if(process.env.SLOVAR_EN_LEX_INSPECT){
    const {inspectEnglish}=await import('./en-lex-inspect.js');
    await inspectEnglish({send,evaluate,query,profile});
  } else if(process.env.SLOVAR_EN_ONLY){
    const {checkEnglish}=await import('./en-browser-check.js');
    await checkEnglish({send,evaluate,query,click,enter,profile,url,failEnglish:v=>englishFail=v,advanceEnglish:v=>englishAdvance=v});
  } else if(process.env.SLOVAR_ARTICLE_OPENING_ONLY){
    const {checkArticleOpening}=await import('./article-opening-check.js');
    await checkArticleOpening({send,evaluate,query,click,enter,key,profile});
  } else if(process.env.SLOVAR_VISUAL_POLISH_ONLY){
    const {checkVisualPolish}=await import('./visual-polish-check.js');
    await checkVisualPolish({send,evaluate,query,click,enter,profile});
  } else if(process.env.SLOVAR_SMART_ROOT){
    const {smartRealCheck}=await import('./smart-librarian-real-check.js');await smartRealCheck({send,evaluate,query,click});
  } else if(process.env.SLOVAR_SMART_ONLY){
    const {smartCheck}=await import('./smart-librarian-check.js');await smartCheck({send,evaluate,query,click});
  } else if(process.env.SLOVAR_LIBRARY_STUDIO_ONLY){
    const {checkLibraryStudio}=await import('./library-studio-check.js');
    await checkLibraryStudio({send,evaluate,query,click,profile});
  } else if(process.env.SLOVAR_STABILIZATION_ONLY){
    const {checkStabilization}=await import('./stabilization-check.js');
    await checkStabilization({send,evaluate,query,click,profile,url});
  } else if(process.env.SLOVAR_PWA_ONLY){
    await checkPwaUpdate();
  } else if(process.env.SLOVAR_FINAL_RENAISSANCE){
    const {checkFinal}=await import('./final-renaissance-check.js');await checkFinal({send,evaluate,query});
  } else if(process.env.SLOVAR_CORPUS_LINKS){
    const {checkCorpusLinks}=await import('./corpus-links-check.js');await checkCorpusLinks({send,evaluate,query});
  } else if(process.env.SLOVAR_REY_LEGENDS){
    const {checkReyLegends}=await import('./rey-legends-check.js');await checkReyLegends({send,evaluate,query});
  } else if(process.env.SLOVAR_RENAISSANCE){
    const {checkRenaissance}=await import('./renaissance-check.js');await checkRenaissance({send,evaluate,query});
  } else if(process.env.SLOVAR_ROBERT_FOLDER){
    const {checkTableaux}=await import('./robert-tableaux-check.js');await checkTableaux({send,evaluate,query,click});
  } else if(process.env.SLOVAR_GRIMM_FOLDER){
    const {checkGrimm}=await import('./grimm-native-check.js');await checkGrimm({send,evaluate,query,profile});
  } else if(process.env.SLOVAR_OED_FOLDER){
    const {checkOed}=await import('./oed-native-check.js');await checkOed({send,evaluate,query,profile});
  } else if(process.env.SLOVAR_CLE_FOLDER){
    const {checkCle}=await import('./robert-cle-check.js');
    await checkCle({send,evaluate,query,profile});
  } else if(process.env.SLOVAR_DISPLAY_NAMES_ONLY){
    const {checkDisplayNames}=await import('./display-names-check.js');
    await checkDisplayNames({send,evaluate,query,click,enter,profile});
  } else if(process.env.SLOVAR_REAL_BOOKS){
    const {checkRealBooks}=await import('./reader-real-books-check.js');
    await checkRealBooks({send,evaluate,query,click});
  } else if(process.env.SLOVAR_PDF_ONLY){
    const {checkPdf}=await import('./reader-pdf-check.js');
    await checkPdf({send,evaluate,query,click,profile});
  } else if(process.env.SLOVAR_EPUB_ONLY){
    const {checkEpub}=await import('./reader-epub-check.js');
    await checkEpub({send,evaluate,query,click,profile});
  } else if(process.env.SLOVAR_HELP_ONLY){
    const {checkHelp}=await import('./help-browser-check.js');
    await checkHelp({send,evaluate,query,click});
  } else if(process.env.SLOVAR_MOBILE_READER_ONLY){
    const {checkMobileReader}=await import('./reader-mobile-check.js');
    await checkMobileReader({send,evaluate,query,click});
  } else if(process.env.SLOVAR_DORNSEIFF_ONLY){
    const {checkDornseiff}=await import('./dornseiff-check.js');
    await checkDornseiff({send,evaluate,query,click,enter,profile});
  } else if(process.env.SLOVAR_RESEARCH_ONLY){
    const {checkResearch}=await import('./reader-research-check.js');
    await checkResearch({send,evaluate,query,click,profile});
  } else if(process.env.SLOVAR_WORKSPACE_ONLY){
    const {checkWorkspace}=await import('./workspace-check.js');
    await checkWorkspace({send,evaluate,query,click,enter,profile});
  } else if(process.env.SLOVAR_DE_ONLY){
    const {checkGerman}=await import('./de-browser-check.js');
    await checkGerman({send,evaluate,query,click,enter,profile});
  } else if (process.env.SLOVAR_READING_DEPTH_ONLY) {
    const { checkReaderLibrary, checkThematicMentions } = await import('./reading-depth-check.js');
    const harness = { send, evaluate, query, enter, click, profile };
    await checkReaderLibrary(harness);
    await checkThematicMentions(harness);
  } else if (process.env.SLOVAR_LOCAL_THESAURI) {
    const {checkRealThesauri}=await import('./local-thesauri-check.js');
    await checkRealThesauri({send,evaluate,query,enter,key,click,profile,run,lookup});
  } else if (process.env.SLOVAR_NAV_ONLY) {
    await checkArticleNavigation({ send, evaluate, query, enter, key, click, profile });
  } else {
  await click('#fr-open');
  await enter('#fr-panel input','résolvions');
  await click(panel+' button');
  await query('document.querySelectorAll(".fr-match").length===2');
  const ambiguous=await lookup('résolvions','résoudre',/Indicatif · imparfait · 1ʳᵉ pers. · pluriel/,/Subjonctif · présent · 1ʳᵉ pers. · pluriel/);
  assert.equal(ambiguous.marked.length,2);
  const suis=await search('suis');
  assert.deepEqual(new Set(suis.filter(c=>c.lemma==='suivre').flatMap(c=>c.readings)),new Set([
    'Indicatif · présent · 1ʳᵉ pers. · singulier','Indicatif · présent · 2ᵉ pers. · singulier','Impératif · présent · 2ᵉ pers. · singulier',
  ]));
  assert.ok(suis.some(c=>c.lemma==='être' && c.readings.includes('Indicatif · présent · 1ʳᵉ pers. · singulier')));
  for(const [word,lemma,pattern] of [
    ['vint','venir',/Indicatif · passé simple/],['vînt','venir',/Subjonctif · imparfait/],
    ['du','du',/du/],['dû','devoir',/Participe · passé/],['cru','croire',/Participe · passé/],['crû','croître',/Participe · passé/],
    ['acquerraient','acquérir',/Conditionnel · présent/],['acquérraient','acquérir',/приблизительное/i],
    ['asseoir','asseoir',/asseyons[\s\S]*assoyons/],['payer','payer',/paie[\s\S]*paye/],
    ['mouds','moudre',/Indicatif · présent/],['cousons','coudre',/Indicatif · présent/],['enverrai','envoyer',/futur simple/],
    ["s’habiller",'s’habiller',/en s’habillant/],["s’habituer",'s’habituer',/en s’habituant/],["s’honorer",'s’honorer',/en s’honorant/],
    ["se haïr",'se haïr',/en se haïssant/],['vient-il','venir',/3ᵉ pers./],
    ['accourir','accourir',/variante avec être/],['paraître','paraître',/Publication · résultat/],
    ['falloir','falloir',/Дефектный/],['clore','clore',/Дефектный/],['frire','frire',/friant/],
    ...['sortir','descendre','monter','passer','rentrer'].map(w=>[w,w,/Emploi transitif[\s\S]*Déplacement intransitif/]),
  ]){
    const card=await lookup(word,lemma,pattern);
    if(word==='frire')assert.doesNotMatch(card.text,/frisons|frisaient/);
    if(word==='clore')assert.doesNotMatch(card.text,/closons/);
    if(word==='se haïr')assert.doesNotMatch(card.text,/[stm]’haïr/);
    if(word==='vint'||word==='vînt')assert.equal(card.readings.length,1);
  }
  for(const [word,lemma] of [
    ['elles se sont vues','se voir'],['elles se sont parlé','se parler'],
    ['elles se sont lavées','se laver'],['elles se sont lavé les mains','se laver'],['elles se sont souvenues','se souvenir'],
    ['elles se sont rendu compte','se rendre compte'],['elles se sont plu','se plaire'],
    ['elles se sont enfuies','s’enfuir'],['s’est-elle habillée','s’habiller'],
    ['elles y sont descendues','descendre'],['elle a descendu','descendre'],
    ['elles sont sorties','sortir'],['elles ont sorti','sortir'],
    ['elles sont montées','monter'],['elles ont monté','monter'],
    ['elles sont passées','passer'],['elles ont passé','passer'],
    ['elles sont rentrées','rentrer'],['elles ont rentré','rentrer'],
    ["il l’a acquise",'acquérir'],
    ['en s’étant lavée','se laver'],['avoir clos','clore'],['ont frit','frire'],['il a fallu','falloir'],
    ['aie clos','clore'],['ayons clos','clore'],['ayez clos','clore'],['sois-toi clos','se clore'],
    ['aie frit','frire'],['ayons frit','frire'],['ayez frit','frire'],
    ['convainc-t-il','convaincre'],['a-t-elle clos','clore'],['je me lave','se laver'],
  ])await lookup(word,lemma,/passé|Participe composé|présent/);
  await lookup('clos','clore',/Impératif · présent · 2ᵉ pers. · singulier/);
  await lookup('fris','frire',/Impératif · présent · 2ᵉ pers. · singulier/);
  for(const [ending,lemma] of [['clos','clore'],['frit','frire']]){
    for(const [aux,person,number] of [['aie','2','singulier'],['ayons','1','pluriel'],['ayez','2','pluriel']]){
      const card=await lookup(aux+' '+ending,lemma);
      assert.ok(card.readings.includes('Impératif · passé · '+(person==='1'?'1ʳᵉ':'2ᵉ')+' pers. · '+number),aux+' '+ending);
    }
    await query('Array.from(document.querySelectorAll(".fr-grid table")).some(table=>table.getAttribute("aria-label")==="Impératif · passé" && table.querySelectorAll("tr").length===3)');
  }
  await lookup('clorons','clore',/Indicatif · futur simple · 1ʳᵉ pers. · pluriel · редкая форма/);
  await lookup('frisant','frire',/Participe · présent · историческая форма/);
  const friant=await lookup('friant','frire',/Participe · présent/);
  assert.ok(friant.readings.every(reading=>!reading.includes('историческая')));
  await lookup('closons','clore',/современное употребление не подтверждено/);
  await lookup('sortir','sortir',/формы здесь могут относиться к разным значениям/);
  for(const word of [
    'je se lave','tu se laves','nous se lavons','elles se sommes lavées',
    'm’est-elle lavée','vous s’êtes habillés','je te suis arrivé',
    'se habiller','s’laver','s’ haïr','s’ habiller','je aime','j’parle','tu’laves','il l’voit',
    'a-elle clos','a-t-ils clos','a-t-tu clos','vient-t-elle','viens-t-il',
    'sont-t-elles lavées','s’est-t-elle habillée','elle vient-il','aime-je',
  ])assert.deepEqual(await search(word),[],word+' was incorrectly accepted');
  assert.equal((await search("s’haïr")).length,0);
  assert.equal((await search('se lavés')).length,0);
  assert.equal((await search('elles se sont lavées les mains')).length,0);
  assert.equal((await search("elles se sont parlées")).length,0);
  await lookup('finir','finir');
  await click('.fr-sections [data-section=conjugation]');
  await click(panel+' .fr-segments');
  await query('document.querySelector(".fr-result").textContent.includes("finiss·ons")');
  await lookup('payer','payer');
  await click('.fr-sections [data-section=conjugation]');
  await click(panel+' .fr-segments');
  await query('document.querySelector(".fr-result").textContent.includes("pai·e")');
  await lookup('se voir','se voir');
  await click('.fr-sections [data-section=conjugation]');
  await click('.fr-conj > .fr-choice button:last-child');
  await query('document.querySelector(".fr-result").textContent.includes("s’être vu")');
  assert.match((await snapshot())[0].text,/en s’étant vu/);
  const fallback = await lookup('recataloguer','recataloguer');
  assert.match(fallback.text,/Wiktionnaire/);
  await click('.fr-sections [data-section=conjugation]');
  await evaluate(()=>[...document.querySelectorAll('.fr-conj button')].find(x=>x.textContent==='Составные формы')?.click());
  await query('Array.from(document.querySelectorAll(".fr-conj:not([hidden]) table")).some(t=>t.textContent.includes("recatalogué"))');
  await lookup('j’ai recatalogué','recataloguer',/passé composé/);
  const extended=await lookup('bissecter','bissecter');
  assert.match(extended.text,/Wiktionnaire/);
  await lookup('j’ai bissecté','bissecter',/passé composé/);
  console.log('Morphology and conjugation OK (Wiktionnaire fallback and compound analysis)');

  // New French modules: test the actual worker, UI, and bundled licensed data.
  const button = (label, group) => evaluate(({label,group}) => {
    const node=[...document.querySelectorAll(group+' button')].find(e=>e.getClientRects().length && e.textContent===label);
    if(!node)throw Error('Missing button '+label);
    node.click();
  },{label,group});
  const visibleText = selector => run('Array.from(document.querySelectorAll('+JSON.stringify(selector)+')).filter(e=>e.getClientRects().length).map(e=>e.innerText).join("\\n")');
  const simplePresent = '.fr-conj:not([hidden]) table[aria-label="Indicatif · présent"]';
  const modeGroup = '[aria-label="Утверждение, отрицание или вопрос"]';
  await lookup('parler','parler');
  await click('.fr-sections [data-section=conjugation]');
  await button('Отрицание',modeGroup);
  assert.match(await visibleText(simplePresent),/je ne parle pas/);
  await button('Вопрос',modeGroup);
  assert.match(await visibleText(simplePresent),/est-ce que tu parles \?/);
  await button('Утверждение',modeGroup);
  await click('.fr-phonetics');
  assert.ok(await run('!!document.querySelector(".fr-phonetic")'),'Original Morphalou phonetics');
  await lookup('s’habiller','s’habiller');
  await click('.fr-sections [data-section=conjugation]');
  await button('Отрицание',modeGroup);
  assert.match(await visibleText(simplePresent),/je ne m’habille pas/);
  await button('Составные формы','[aria-label="Тип формы"]');
  await query('Array.from(document.querySelectorAll(".fr-conj:not([hidden]) table[aria-label=\\"Indicatif · passé composé\\"]")).some(e=>e.getClientRects().length)');
  assert.match(await visibleText('.fr-conj:not([hidden]) table[aria-label="Indicatif · passé composé"]'),/je ne me suis pas habill/);
  await lookup('je ne parle pas','parler',/Indicatif · présent/);
  await lookup('est-ce que tu parles ?','parler',/Indicatif · présent/);
  await lookup('elles ne se sont pas lavées','se laver',/passé composé/);
  await lookup('parler','parler');
  await click('.fr-sections [data-section=government]');
  await query('Array.from(document.querySelectorAll("[data-profile-section=government] .fr-evidence-card")).some(e=>e.getClientRects().length)');
  assert.match(await visibleText('[data-profile-section=government]'),/parler à quelqu’un \/ quelque chose/);
  assert.match(await visibleText('[data-profile-section=government]'),/de \+ infinitif/);
  assert.match(await visibleText('[data-profile-section=government]'),/Lefff 3\.4/);
  assert.match(await visibleText('[data-profile-section=government]'),/en parler/);
  assert.doesNotMatch(await visibleText('[data-profile-section=government]'),/клитик/);
  await click('[data-profile-section=government]:not([hidden]) .fr-technical summary');
  assert.match(await visibleText('.fr-technical[open]'),/Подлежащее/);
  await click('[data-profile-section=government]:not([hidden]) .fr-technical summary');
  await lookup('besoin','besoin');
  await click('.fr-sections [data-section=government]');
  await query('Array.from(document.querySelectorAll("[data-profile-section=government] .fr-evidence-card")).some(e=>e.getClientRects().length)');
  assert.match(await visibleText('[data-profile-section=government]'),/avoir besoin/);
  await lookup('fier','fier');
  await click('.fr-sections [data-section=government]');
  await query('Array.from(document.querySelectorAll("[data-profile-section=government] .fr-evidence-card")).some(e=>e.getClientRects().length)');
  assert.match(await visibleText('[data-profile-section=government]'),/de \+ infinitif/);
  await lookup('décision','décision');
  await click('.fr-sections [data-section=collocations]');
  await query('Array.from(document.querySelectorAll(".fr-associations li")).some(e=>e.getClientRects().length)');
  assert.match(await visibleText('.fr-associations'),/prendre · décision[\s\S]*3/);
  const initialAssociations=await run('Array.from(document.querySelectorAll(".fr-associations li")).filter(e=>e.getClientRects().length).length');
  await click('.fr-singletons input');
  assert.ok(await run('Array.from(document.querySelectorAll(".fr-associations li")).filter(e=>e.getClientRects().length).length')>initialAssociations);
  await click('.fr-associations li details summary');
  assert.match(await visibleText('.fr-associations li details[open]'),/UD French GSD r2\.18/);
  assert.ok(await run('document.querySelector(".fr-associations li details[open] blockquote").textContent.length>10'),'Attested corpus example');
  console.log('New French modules: negative/interrogative and reflexive forms, phonetics, Lefff government, corpus evidence OK');

  await click('.fr-close');
  const dictionary=path.join(profile,'test.gls');
  await writeFile(dictionary,'### Glossary section:\nêtre\narticle etre\n\nété\nsaison\n\nrésoudre\narticle resoudre\n\nrésolvions\nforme source\n');
  const drag={items:[],files:[dictionary],dragOperationsMask:1};
  for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data:drag});
  await query('window.__dbg?.state.ready');
  await enter('#q','ete');
  await query('document.querySelector("#out h1")?.textContent==="été"');
  await enter('#q','résolvions');
  await query('document.querySelector("#out h1")?.textContent==="résolvions"');
  await click('#fr-open');
  await query('document.querySelectorAll(".fr-match").length===2');
  await click(panel+' > section:first-child > header > button');
  await query('document.querySelector("#out h1")?.textContent==="résoudre"');
  await query('document.querySelector("#out .card .body")?.shadowRoot?.textContent.includes("article resoudre")');
  console.log('GLS search and panel integration OK');

  const featureHarness = {send, evaluate, query, enter, key, click, profile};
  await evaluate(async () => {
    // The prior release shipped the same parts except for myThes.
    const cache = await caches.open('slovar-fr-pack-v2');
    const marker = new URL('fr/.active-release',location.href);
    const files = await (await cache.match(marker)).json();
    delete files['synonyms.gz'];
    await cache.put(marker, Response.json(files));
  });
  if (await run('document.querySelector("#fr-panel").hidden')) await click('#fr-open');
  await enter('#fr-panel input', 'parler');
  await query('!document.querySelector(".fr-update-needed").hidden && !!document.querySelector("[data-section=synonyms]")');
  await click('[data-section=synonyms]');
  await query('document.querySelector(".fr-synonyms").textContent.includes("Обновите французский пакет")');
  await click('.fr-update-needed');
  await query('document.querySelector(".fr-status").textContent === "Пакет готов" && document.querySelector(".fr-update-needed").hidden');
  await checkSynonyms(featureHarness);
  const {checkLocalThesauri}=await import('./thesaurus-check.js');
  await checkLocalThesauri({evaluate,query,click,enter,lookup,run});
  const savedReader = await checkReader(featureHarness);

  const active=()=>evaluate(async()=>{
    const cache=await caches.open('slovar-fr-pack-v2');
    return (await (await cache.match(new URL('fr/.active-release',location.href))).json())['lefff.json'];
  });
  newPack=true;
  futurePack=true;
  failPart=true;
  if(await run('document.querySelector("#fr-panel").hidden'))await click('#fr-open');
  if (!await run('document.querySelector(".fr-sources").open')) await click('.fr-sources summary');
  await query('document.querySelector(".fr-sources").open && !document.querySelector(".fr-update").disabled');
  await wait(300);
  await click('.fr-update');
  try { await query('document.querySelector(".fr-status").textContent.startsWith("Не удалось")'); }
  catch(e) { console.error('Package test diagnostics',await evaluate(()=>({status:document.querySelector('.fr-status').textContent,reader:document.querySelector('.workspace').dataset.reader,profile:document.querySelector('.workspace').dataset.profile,dialog:document.querySelector('.fr-sources').open,rect:document.querySelector('.fr-update').getBoundingClientRect().toJSON(),top:(()=>{const r=document.querySelector('.fr-update').getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,200)})()})),{refetches,unexpectedParts});throw e;}
  assert.equal(await active(),manifest['lefff.json']);
  await lookup('chevaux','cheval');
  await evaluate(async hash=>{
    const cache=await caches.open('slovar-fr-pack-v2');
    await cache.put(new URL('fr/.data/'+hash+'/lefff.json',location.href),new Response('corrupt'));
  },digest);
  failPart=false;
  badManifest=true;
  await click('.fr-update');
  await query('document.querySelector(".fr-status").textContent.includes("Некорректный манифест")');
  assert.equal(await active(),manifest['lefff.json'],'Unsafe names cannot replace the active package');
  badManifest=false;
  await click('.fr-update');
  await query('document.querySelector(".fr-status").textContent==="Пакет готов"');
  assert.equal(unexpectedParts,0,'Unknown future files are never downloaded');
  assert.ok(await evaluate(async()=>{
    const cache=await caches.open('slovar-fr-pack-v2');
    const marker=new URL('fr/.active-release',location.href);
    const files=await (await cache.match(marker)).json();
    if(Object.hasOwn(files,'future-module.gz'))return false;
    await cache.put(marker,Response.json({...files,'future-module.gz':'a'.repeat(64)}));
    return true;
  }));
  await lookup('chevaux','cheval'); // older shell can read a newer installed manifest
  console.log('Forward-compatible French manifest: unknown safe parts ignored, invalid paths rejected, old release preserved');
  assert.equal(await active(),digest);
  assert.equal(refetches,2);

  await checkPwaUpdate();
  await checkOfflineReader(featureHarness, savedReader);
  await click('#fr-open');
  await lookup('chevaux','cheval');
  await lookup('parler','parler');
  await click('.fr-sections [data-section=government]');
  await query('Array.from(document.querySelectorAll("[data-profile-section=government] .fr-evidence-card")).some(e=>e.getClientRects().length)');
  assert.match(await visibleText('[data-profile-section=government]'),/parler à quelqu’un \/ quelque chose/);
  await lookup('décision','décision');
  await click('.fr-sections [data-section=collocations]');
  await query('Array.from(document.querySelectorAll(".fr-associations li")).some(e=>e.getClientRects().length)');
  assert.match(await visibleText('.fr-associations'),/prendre · décision/);
  await lookup('parler','parler');
  await click('[data-section=synonyms]');
  await query('document.querySelector(".fr-synonym-groups button")?.textContent === "bavarder"');
  await click('.fr-sections [data-section=morphology]');
  console.log('Package recovery, PWA update and offline reload including new lexical modules OK');
  await query('document.fonts.ready.then(()=>true)');
  if(process.env.SLOVAR_SCREENSHOTS){
    async function viewport(width,height) {
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await wait(180);
    }
    async function capture(name) {
      await query('document.fonts.ready.then(()=>true)');
      await wait(240);
      const {data}=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,name+'.png'),Buffer.from(data,'base64'));
    }
    await viewport(1512,960);
    await click('.fr-close');
    const lexicon=path.join(profile,'lexique-français.gls');
    const article=[
      '<i>Verbe transitif · troisième groupe</i>',
      '<ol><li><b>Trouver la solution à une difficulté.</b> <i>Résoudre une équation, une énigme.</i></li>',
      '<li><b>Mettre fin à une situation difficile.</b> <i>Résoudre un conflit par la discussion.</i></li></ol>',
      '<p><b>Se résoudre à</b> <i>+ infinitif</i>. Accepter de prendre une décision difficile.</p>',
      '<blockquote>Nous résolvions ce problème en décomposant la question en deux parties.</blockquote>',
      '<p><b>Usages</b> · Résoudre un problème, une énigme, une contradiction, un conflit, une crise.</p>',
      '<p><i>Mathématiques.</i> Pour résoudre cette équation, commençons par isoler l’inconnue.</p>',
      '<p><i>Enquête.</i> Un détail que personne n’avait relevé a permis de résoudre l’énigme.</p>',
      '<p><i>Discussion.</i> Le désaccord a été résolu après une nouvelle lecture du texte.</p>',
      '<p><b>En contexte</b></p>',
      '<p>Cette distinction aide à résoudre une difficulté de méthode, encore faut-il préciser le sens des termes.</p>',
      '<p>En résolvant le premier problème, on découvre une seconde question que l’énoncé laissait de côté.</p>',
      '<p>Le groupe cherchait une solution durable et refusait de résoudre le conflit par un simple vote.</p>',
      '<p>Elle s’est résolue à reprendre l’argument depuis le début et à expliciter les prémisses.</p>',
      '<p>Nous ne nous résoudrons à cette hypothèse que si les documents la confirment.</p>',
      '<p>Une fois l’objection résolue, l’attention se porte sur la portée de la conclusion.</p>',
      '<p>Cet accord règle le différend immédiat. Il reste à résoudre les questions qu’il a soulevées.</p>',
    ].join('');
    await writeFile(lexicon,'### Glossary title: Lexique français\n### Glossary section:\nrésoudre\n'+article+'\n');
    const glossary={items:[],files:[lexicon],dragOperationsMask:1};
    for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data:glossary});
    await query('window.__dbg?.state.ready && document.querySelector("#dictlist").textContent.includes("Lexique français")');
    await enter('#q','résoudre');
    await query('document.querySelector("#out .card .body")?.shadowRoot?.textContent.includes("une énigme")');
    await capture('01-dictionnaire');
    await click('#fr-open');
    await lookup('résolvions','résoudre');
    await click('.fr-sections [data-section=morphology]');
    await query('document.querySelector(".fr-example").textContent==="nous résolvions" && !document.querySelector("main").inert');
    await capture('02-article-et-morphologie');
    const profileWidth = () => run('Math.round(document.querySelector("#fr-panel").getBoundingClientRect().width)');
    const initialWidth = await profileWidth();
    const dragDivider = async dx => {
      const start = await evaluate(() => {
        const r = document.querySelector('#fr-resizer').getBoundingClientRect();
        return {x:r.x+r.width/2,y:r.y+200};
      });
      assert.equal(await evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,start),'fr-resizer');
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'none',buttons:0,...start});
      await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...start});
      for (const fraction of [.25,.5,.75,1]) {
        await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'none',buttons:1,x:start.x+dx*fraction,y:start.y});
        await wait(35);
      }
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:start.x+dx,y:start.y});

    };
    await dragDivider(-130);
    assert.ok(Math.abs(await profileWidth()-initialWidth-130)<3, 'Dragging left widens the profile: '+initialWidth+' -> '+await profileWidth());
    await dragDivider(90);
    const resizedWidth = await profileWidth();
    assert.ok(Math.abs(resizedWidth-initialWidth-40)<3, 'Dragging right narrows the profile');
    assert.equal(await run('Number(localStorage.getItem("fr-split-width"))'),resizedWidth);
    await click('.fr-close');
    assert.ok(await run('document.querySelector("#fr-resizer").hidden'));
    await click('#fr-open');
    assert.equal(await profileWidth(),resizedWidth,'Width restored on reopen');
    await evaluate(()=>document.querySelector('#fr-resizer').focus());
    await key('ArrowLeft','ArrowLeft');
    assert.equal(await profileWidth(),resizedWidth+24,'Keyboard resizes profile');
    await key('End','End');
    assert.equal(await profileWidth(),await run('Number(document.querySelector("#fr-resizer").getAttribute("aria-valuemax"))'),'Maximum width is clamped');
    assert.ok(await run('document.querySelector("main").getBoundingClientRect().width >= 359'),'Article retains usable width');
    await dragDivider(700);
    assert.equal(await profileWidth(),340,'Minimum width is clamped');
    assert.ok(await run('document.querySelector("#fr-panel").scrollWidth <= document.querySelector("#fr-panel").clientWidth+1'),'Narrow profile does not overflow');
    await evaluate(()=>document.querySelector('#fr-resizer').focus());
    await key('Home','Home');
    assert.equal(await profileWidth(),initialWidth,'Home resets width');
    assert.equal(await run('localStorage.getItem("fr-split-width")'),null);
    console.log('Profile divider: pointer drag both directions, saved width, reopen, keyboard reset OK');
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:536,y:745,deltaX:0,deltaY:480});
    await wait(350);
    const scroll=await query('window.scrollY > 200 && window.scrollY');
    const articleHeading=await run('document.querySelector("#out h1").textContent');
    await click('.fr-expand');
    assert.equal(await run('document.querySelector(".workspace").dataset.profile'),'expanded');
    assert.equal(await run('document.querySelector("#fr-panel input").value'),'résolvions');
    await click('.fr-sections [data-section=conjugation]');
    await query('document.querySelectorAll(".fr-conj:not([hidden]) .fr-match").length===2');
    const moodTitles=await run('[...document.querySelectorAll(".fr-conj:not([hidden]) > div:not([hidden]) .fr-mood > summary b")].map(node=>node.textContent)');
    assert.equal(new Set(moodTitles).size,moodTitles.length,'One card per mood');
    await click('.fr-conj:not([hidden]) > div:not([hidden]) .fr-mood > summary');
    assert.equal(await run('document.querySelector(".fr-conj:not([hidden]) > div:not([hidden]) .fr-mood").open'),false);
    await click('.fr-conj:not([hidden]) > div:not([hidden]) .fr-mood > summary');
    await evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__copiedTables=text}}});
    });
    await click('.fr-conj:not([hidden]) .fr-copy');
    assert.match(await run('window.__copiedTables'),/Indicatif · imparfait[\s\S]*résolvions/);
    // Restore the real Clipboard API before the native Ctrl+V/Ctrl+C navigation suite.
    await evaluate(()=>{delete navigator.clipboard;});
    const cardStyle=await evaluate(()=>{
      const style=getComputedStyle(document.querySelector('.fr-mood'));
      const original=getComputedStyle(document.querySelector('#out .card'));
      return ['backgroundColor','borderRadius','border','boxShadow'].every(key=>style[key]===original[key]);
    });
    assert.ok(cardStyle,'Mood cards match original dictionary surface, border, radius and shadow');
    assert.ok(await run('document.querySelector("#fr-panel").getBoundingClientRect().left===document.querySelector("body > aside").getBoundingClientRect().right'),'Expanded view preserves dictionary sidebar');
    await capture('03-conjugaison');
    await click('.fr-expand');
    const restored=await run('window.scrollY');
    assert.ok(Math.abs(restored-scroll)<3,'Split/expanded scroll changed from '+scroll+' to '+restored);
    assert.equal(await run('document.querySelector("#out h1").textContent'),articleHeading);
    await capture('07-conjugaison-panneau');
    await click('.fr-expand');
    await lookup('suis','être');
    await click('.fr-sections [data-section=morphology]');
    await capture('04-ambiguite');
    await viewport(390,844);
    assert.ok(await run('document.querySelector("#fr-resizer").hidden'), 'No divider in mobile mode');
    await lookup('résolvions','résoudre');
    await click('.fr-sections [data-section=morphology]');
    assert.equal(await run('document.documentElement.scrollWidth'),390);
    await capture('05-mobile');
    await click('.fr-sections [data-section=conjugation]');
    assert.equal(await run('document.querySelector("#fr-panel").scrollWidth'),390);
    await capture('08-conjugaison-mobile');
    await click('.fr-close');
    assert.equal(await run('document.querySelector("#out h1").textContent'),articleHeading);
    await viewport(1512,960);
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:530,y:500,deltaX:0,deltaY:-1500});
    await query('window.scrollY===0');
    await click('#settingsbtn');
    await click('#settings [data-group=appearance]');
    await click('#theme');
    await click('#setclose');
    await click('#fr-open');
    await lookup('résolvions','résoudre');
    await click('.fr-expand');
    await click('.fr-sections [data-section=conjugation]');
    await capture('06-sombre');
    await lookup('parler','parler');
    await click('.fr-sections [data-section=government]');
    await query('Array.from(document.querySelectorAll("[data-profile-section=government] .fr-evidence-card")).some(e=>e.getClientRects().length)');
    await capture('09-government');
    await lookup('décision','décision');
    await click('.fr-sections [data-section=collocations]');
    await query('Array.from(document.querySelectorAll(".fr-associations li")).some(e=>e.getClientRects().length)');
    await click('.fr-associations li details summary');
    await capture('10-collocations');
    await lookup('s’habiller','s’habiller');
    await click('.fr-sections [data-section=conjugation]');
    await button('Отрицание',modeGroup);
    await capture('11-negative');
    console.log('Eleven UI states captured; mood collapse, copy, dictionary styling, mobile overflow, article, query and scroll verified across modes');
  }
  await checkArticleNavigation({ send, evaluate, query, enter, key, click, profile });
  }
} finally {
  socket?.close();
  browser.kill();
  server.closeAllConnections();
  server.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
