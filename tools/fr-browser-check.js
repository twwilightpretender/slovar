import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const dist = fileURLToPath(new URL('../dist/',import.meta.url));
const profile = await mkdtemp(path.join(tmpdir(),'slovar-test-'));
const edge = process.env.SLOVAR_BROWSER || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const wait = (ms=60) => new Promise(resolve=>setTimeout(resolve,ms));
async function until(task, description){
  const limit=Date.now()+14000;
  while(Date.now()<limit){
    const value=await task();
    if(value)return value;
    await wait();
  }
  throw Error('Timed out: '+description);
}
const page = await readFile(path.join(dist,'index.html'),'utf8');
const sw = await readFile(path.join(dist,'sw.js'),'utf8');
const manifest = JSON.parse(await readFile(path.join(dist,'fr/manifest.json'),'utf8'));
const lefff = await readFile(path.join(dist,'fr/lefff.json'),'utf8')+'\n';
const digest = createHash('sha256').update(lefff).digest('hex');
const contentType={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'};
let newShell=false, newPack=false, failAsset=false, failPart=false, refetches=0;
const server=createServer(async (req,res)=>{
  const relative=new URL(req.url,'http://localhost').pathname.slice('/slovar/'.length)||'index.html';
  const file=path.resolve(dist,relative);
  if(!file.startsWith(dist) || !req.url.startsWith('/slovar/')){res.writeHead(404).end();return;}
  res.setHeader('content-type',contentType[path.extname(file)] || 'application/octet-stream');
  res.setHeader('cache-control','no-store');
  try{
    if(relative==='sw.js' && newShell){res.end(sw.replace(/slovar-shell-[a-f0-9]{16}/,'slovar-shell-regression-v2'));return;}
    if(relative==='index.html' && newShell){res.end(page.replace('<title>Словарь</title>','<title>Словарь · обновление</title>'));return;}
    if(relative.startsWith('assets/') && failAsset){res.writeHead(503).end();return;}
    if(relative==='fr/manifest.json' && newPack){res.end(JSON.stringify({...manifest,'lefff.json':digest}));return;}
    if(relative==='fr/lefff.json' && newPack){refetches++;if(failPart)res.writeHead(503).end();else res.end(lefff);return;}
    res.end(await readFile(file));
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/slovar/';
const browser=spawn(edge,['--headless','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,url],{windowsHide:true,stdio:'ignore'});
let socket;
try{
  const port=await until(async()=>{
    try{return (await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split(/\s/)[0];}catch{return false;}
  },'Edge startup');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let id=0;
  const pending=new Map();
  socket.onmessage=({data})=>{
    const reply=JSON.parse(data), item=pending.get(reply.id);
    if(!item)return;
    pending.delete(reply.id);
    if(reply.error)item.reject(Error(JSON.stringify(reply.error)));else item.resolve(reply.result);
  };
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    pending.set(++id,{resolve,reject});
    socket.send(JSON.stringify({id,method,params}));
  });
  async function run(expression){
    const reply=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(reply.exceptionDetails)throw Error(reply.exceptionDetails.exception?.description ?? JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  }
  const evaluate=(fn,...args)=>run('('+fn.toString()+')('+args.map(arg=>JSON.stringify(arg)).join(',')+')');
  const query=expression=>until(async()=>{try{return await run(expression);}catch{return false;}},expression);
  async function click(selector){
    const center=await until(()=>evaluate(s=>{
      const element=document.querySelector(s);
      if(!element || !element.getClientRects().length)return null;
      element.scrollIntoView({block:'center'});
      const r=element.getBoundingClientRect();
      return {x:r.x+r.width/2,y:r.y+r.height/2};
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
    readings:[...e.querySelectorAll('.fr-reading')].map(r=>r.textContent),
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
    await query('document.querySelector(".fr-result").textContent && !document.querySelector(".fr-result").textContent.startsWith("Разбор…")');
    return snapshot();
  }
  async function lookup(word,lemma,...patterns){
    const records=await search(word);
    const named=records.filter(card=>card.lemma===lemma);
    const match=named.find(card=>patterns.every(pattern=>pattern.test(card.text))) || named[0];
    assert.ok(match,word+': '+records.map(c=>c.lemma).join(', ')+ ' '+await run('document.querySelector(".fr-result").textContent.slice(0,100)'));
    for(const pattern of patterns)assert.match(match.text,pattern,word);
    return match;
  }
  await query('!!navigator.serviceWorker.controller && !!document.querySelector("#fr-open")');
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
    ['acquerraient','acquérir',/Conditionnel · présent/],['acquérraient','acquérir',/приблизительное/],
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
    await query('Array.from(document.querySelectorAll(".fr-grid section")).some(section=>section.querySelector("h4")?.textContent==="Impératif · passé" && section.querySelectorAll("tr").length===3)');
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
  await click(panel+' .fr-conj > summary');
  await click(panel+' .fr-conj > button');
  await query('document.querySelector(".fr-result").textContent.includes("finiss·ons")');
  await lookup('payer','payer');
  await click(panel+' .fr-conj > summary');
  await click(panel+' .fr-conj > button');
  await query('document.querySelector(".fr-result").textContent.includes("pai·e")');
  await lookup('se voir','se voir');
  await click(panel+' .fr-conj > summary');
  await click(panel+' .fr-conj details > summary');
  await query('document.querySelector(".fr-result").textContent.includes("s’être vu")');
  assert.match((await snapshot())[0].text,/en s’étant vu/);
  console.log('Morphology and conjugation OK');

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
  await click(panel+' > section:first-child > button');
  await query('document.querySelector("#out h1")?.textContent==="résoudre"');
  await query('document.querySelector("#out .card .body")?.shadowRoot?.textContent.includes("article resoudre")');
  console.log('GLS search and panel integration OK');

  const active=()=>evaluate(async()=>{
    const cache=await caches.open('slovar-fr-pack-v2');
    return (await (await cache.match(new URL('fr/.active-release',location.href))).json())['lefff.json'];
  });
  newPack=true;
  failPart=true;
  await click('#fr-open');
  await click('.fr-update');
  await query('document.querySelector(".fr-status").textContent.startsWith("Не удалось")');
  assert.equal(await active(),manifest['lefff.json']);
  await lookup('chevaux','cheval');
  await evaluate(async hash=>{
    const cache=await caches.open('slovar-fr-pack-v2');
    await cache.put(new URL('fr/.data/'+hash+'/lefff.json',location.href),new Response('corrupt'));
  },digest);
  failPart=false;
  await click('.fr-update');
  await query('document.querySelector(".fr-status").textContent==="Пакет готов"');
  assert.equal(await active(),digest);
  assert.equal(refetches,2);

  failAsset=true;
  newShell=true;
  const update=()=>evaluate(async()=>{
    const registration=await navigator.serviceWorker.getRegistration();
    await registration.update();
  });
  await update();
  await wait(800);
  const isNew=()=>evaluate(async()=>{
    const cache=await caches.open('slovar-shell-regression-v2');
    const page=await cache.match(new URL('index.html',location.href));
    return page && (await page.text()).includes('· обновление');
  });
  assert.equal(!!await isNew(),false);
  failAsset=false;
  await update();
  await until(isNew,'new shell installed');
  await wait(400);
  await send('Network.enable');
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await send('Page.reload');
  await query('document.title.includes("обновление")');
  await click('#fr-open');
  await lookup('chevaux','cheval');
  console.log('Package recovery, PWA update and offline reload OK');
  if(process.env.SLOVAR_SCREENSHOTS){
    for(const [name,width,height] of [['desktop',1100,1040],['mobile',390,844]]){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await lookup('résolvions','résoudre');
      await click(panel+' .fr-conj > summary');
      if(name==='mobile'){
        await click(panel+' .fr-tools select');
        await key('ArrowDown');
        await key('ArrowDown');
        await key('Enter');
        await query('document.querySelector(".fr-tools select").value==="Subjonctif"');
      }
      await wait(250);
      const {data}=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(path.join(process.env.SLOVAR_SCREENSHOTS,'fr-'+name+'.png'),Buffer.from(data,'base64'));
    }
  }
} finally {
  socket?.close();
  browser.kill();
  server.closeAllConnections();
  server.close();
  await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}
