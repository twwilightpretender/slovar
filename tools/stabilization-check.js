import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

export async function checkStabilization({send,evaluate,query,click,profile,url}){
  await send('Emulation.setDeviceMetricsOverride',{width:1450,height:950,deviceScaleFactor:1,mobile:false});
  await send('Page.enable');
  console.log('Running stabilization browser fixtures');
  const results=await evaluate(async()=>{
    const {runStabilization}=await import('./stabilization-fixture.js');
    return Promise.race([runStabilization(),new Promise((_,reject)=>setTimeout(()=>reject(Error('Fixture timeout after stage '+window.__stabilizationStage)),15000))]);
  });
  for(const result of results)console.log('PASS',result);

  // Independent tab/module/IDB connection: editing after another tab deletes must conflict.
  const {targetId}=await send('Target.createTarget',{url:url+'stabilization-frame.html'});
  try{
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const other=async expression=>{
      const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);
      return r.result.value;
    };
    for(let i=0;i<100&&!await other('!!window.fixture');i++)await new Promise(r=>setTimeout(r,20));
    const old=await evaluate(async()=>{
      const f=await import('./stabilization-fixture.js');
      const n={id:crypto.randomUUID(),documentId:'two-tabs',title:'Synthetic',language:'de',start:0,end:5,quote:'quote',before:'',after:'',comment:'original',created:'2026',updated:'2026'};
      await f.putNote(n);return (await f.readNotes('two-tabs'))[0];
    });
    await other(`fixture.putNote({...${JSON.stringify(old)},comment:'other tab'},${old.revision})`);
    assert.equal(await evaluate(async n=>{const f=await import('./stabilization-fixture.js');try{await f.putNote({...n,comment:'stale'},n.revision);return false;}catch(e){return e.name==='NoteConflict';}},old),true);
    await other(`(async()=>fixture.deleteNote((await fixture.readNotes('two-tabs'))[0]))()`);
    assert.equal(await evaluate(async n=>{const f=await import('./stabilization-fixture.js');try{await f.putNote({...n,comment:'resurrect'},n.revision);return false;}catch(e){return e.name==='NoteConflict';}},old),true);
    console.log('PASS two independent browser tabs: edit/edit and edit/delete revision conflicts');
  }finally{await send('Target.closeTarget',{targetId});}

  // Reload corrupted startup preferences, keeping a real synthetic reader library.
  await click('#reader-open');
  await query('!document.querySelector("#reader-panel").hidden');
  const reader=await evaluate(()=>Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('reader-')).map(k=>[k,localStorage.getItem(k)])));
  assert.ok(Object.keys(reader).length>0);
  for(const value of ['{','null','{}','[null]']){
    await evaluate(value=>{for(const key of ['off','recent','loads'])localStorage.setItem(key,value);},value);
    await send('Page.navigate',{url:url+'?platinum=0'});
    await query('!!window.__dbg && !!document.querySelector("#reader-open")');
    await evaluate(()=>{if(document.querySelector('#reader-panel').hidden)document.querySelector('#reader-open').click();});
    await query('!document.querySelector("#reader-panel").hidden');
    assert.deepEqual(await evaluate(keys=>Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)])),Object.keys(reader)),reader);
    await click('#reader-close');
  }
  console.log('PASS corrupt off/recent/history startup reloads; synthetic reader storage preserved');

  const folders=[];
  for(const [index,color] of [[1,'red'],[2,'blue']]){
    const folder=path.join(profile,'source-'+index);await mkdir(folder);folders.push(folder);
    await writeFile(path.join(folder,'synthetic.gls'),'### Glossary section:\nword\n<link rel="stylesheet" href="article.css"><div class="fixture">source-'+index+'</div><img src="picture.svg"><a href="sound://voice.wav">audio</a>\n');
    await writeFile(path.join(folder,'article.css'),'.fixture{color:'+color+'} @font-face{font-family:Source'+index+';src:url(font.woff)}');
    await writeFile(path.join(folder,'picture.svg'),'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="'+color+'"/></svg>');
    await writeFile(path.join(folder,'font.woff'),'synthetic invalid font');
  }
  const drop=async folder=>{
    const data={items:[],files:[folder],dragOperationsMask:1};
    for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
  };

  // A fresh worker stub fails before loaded; the explicit retry uses the real worker.
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`{
    window.__stabilizationInjected=true;window.__loadCount=0;
    const RealWorker=window.Worker;let first=true;
    window.__revoked=[];const revoke=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=u=>{window.__revoked.push(u);revoke(u);};
    window.Worker=class extends RealWorker {
      constructor(url,options){
        if(String(url).includes('engine.worker')&&first){
          first=false;
          return {terminate(){},postMessage(){setTimeout(()=>this.onerror?.({message:'synthetic engine failure',preventDefault(){}}),0)}};
        }
        super(url,options);
      }
      postMessage(message){
        if(message.t==='load')window.__loadCount++;
        if(window.__holdResource&&message.t==='resource'&&message.name==='article.css'){window.__heldResource=true;return;}
        return super.postMessage(message);
      }
    };
  }`});
  await send('Page.navigate',{url:url+'?platinum=0'});await query('!!window.__dbg && window.__stabilizationInjected');
  await drop(folders[0]);
  try{await query('!!document.querySelector("#worker-retry")');}
  catch(error){console.error(await evaluate(()=>({ready:window.__dbg.state.ready,sources:window.__dbg.state.sources.length,text:document.querySelector('#out')?.textContent,workers:String(window.Worker).slice(0,100)})));throw error;}
  assert.match(await evaluate(()=>document.querySelector('#worker-retry').previousElementSibling.textContent),/synthetic engine failure/);
  assert.equal(await evaluate(()=>localStorage.getItem('reader-stabilization-sentinel')),'synthetic-reader-data');
  await click('#worker-retry');
  await query('window.__dbg.state.ready && !document.querySelector("#q").disabled');
  await evaluate(()=>window.__dbg.show('word'));
  await query('!!document.querySelector(".body")?.shadowRoot?.querySelector("img[src^=blob]")');
  const first=await evaluate(()=>{
    const root=document.querySelector('.body').shadowRoot;
    return {image:root.querySelector('img').src,color:getComputedStyle(root.querySelector('.fixture')).color,text:root.textContent};
  });
  assert.equal(first.color,'rgb(255, 0, 0)');
  const loads=await evaluate(()=>window.__loadCount);
  await drop(folders[0]);await query('window.__loadCount>'+loads+' && window.__dbg.state.ready');
  await evaluate(()=>{window.__holdResource=true;window.__oldBuildDone=false;window.__dbg.show('word').finally(()=>window.__oldBuildDone=true);});
  await query('window.__heldResource');
  await evaluate(()=>window.__holdResource=false);
  const nextLoads=await evaluate(()=>window.__loadCount);
  await drop(folders[1]);await query('window.__loadCount>'+nextLoads+' && window.__dbg.state.ready');
  await query('window.__oldBuildDone');
  assert.equal(await evaluate(()=>!!document.querySelector('.body')),false,'Obsolete async card build cannot render');
  await evaluate(()=>window.__dbg.show('word'));
  await query('document.querySelector(".body")?.shadowRoot?.textContent.includes("source-2") && !!document.querySelector(".body").shadowRoot.querySelector("img[src^=blob]")');
  const second=await evaluate(()=>{
    const root=document.querySelector('.body').shadowRoot;
    return {image:root.querySelector('img').src,color:getComputedStyle(root.querySelector('.fixture')).color,revoked:window.__revoked,fontText:document.head.textContent};
  });
  assert.equal(second.color,'rgb(0, 0, 255)');assert.notEqual(first.image,second.image);
  assert.ok(second.revoked.includes(first.image));assert.ok(!second.fontText.includes('font-family: Source1'));
  console.log('PASS worker failure before loaded; visible retry/recovery; source switch replaces images/CSS and releases obsolete resources');
}
