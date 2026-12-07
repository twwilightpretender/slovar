import assert from 'node:assert/strict';
export async function perf({send,evaluate,query,profile}){
 const root=process.env.SLOVAR_PERF_ROOT;
 const minReady=Number(process.env.SLOVAR_PERF_MIN_READY||1);
 assert.ok(Number.isInteger(minReady)&&minReady>0);
 const round=x=>Math.round(x*10)/10;
 const data={items:[],files:[root],dragOperationsMask:1};
 await evaluate(()=>{window.perfErrors=[];addEventListener('error',e=>perfErrors.push(e.message));addEventListener('unhandledrejection',e=>perfErrors.push(String(e.reason)));});
 console.log('PROFILE',profile);
 async function load(label){
  const t=performance.now();
  for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
  await query('window.__dbg?.state.ready && window.__dbg.state.sources.length>='+minReady);
  const end=performance.now();
  const info=await evaluate(async()=>{const {sources,status}=window.__dbg.state;return {status:document.querySelector('#status').textContent,files:sources.length,ready:status.filter(s=>s.s==='ready').length,cached:status.filter(s=>s.s==='ready'&&s.fromCache).length,slow:status.map((s,i)=>({...s,format:sources[i].format,name:sources[i].main.name})).filter(s=>s.s==='ready').sort((a,b)=>b.ms-a.ms).slice(0,8).map(({name,format,ms,count,fromCache})=>({name,format,ms,count,fromCache})),bad:status.map((s,i)=>({s,name:sources[i].main.name})).filter(x=>x.s.s==='error'||x.s.s==='skipped'),heap:performance.memory?.usedJSHeapSize,storage:await navigator.storage.estimate(),worker:await window.__dbg.call({t:'stats'}),errors:window.perfErrors};});
  console.log('LOAD',label,JSON.stringify({wall:round(end-t),...info}));
  assert.ok(info.ready>=minReady);
  assert.deepEqual(info.errors,[]);
  assert.equal(info.bad.filter(x=>x.s.s==='error').length,0);
  return info;
 }
 async function waitMerged(){
  await query('(async()=>{if(!(await indexedDB.databases()).some(x=>x.name==="slovar-merged"))return false; return new Promise(resolve=>{const r=indexedDB.open("slovar-merged",1);r.onerror=()=>resolve(false);r.onsuccess=()=>{const d=r.result;if(!d.objectStoreNames.contains("m")){d.close();resolve(false);return;}const t=d.transaction("m").objectStore("m").get("sig");t.onsuccess=()=>{d.close();resolve(!!t.result)};t.onerror=()=>{d.close();resolve(false)}}})})()');
 }
 async function look(label){
  const result=await evaluate(async()=>{const dbg=window.__dbg,enabled=dbg.state.status.map(s=>s.s==='ready'),rows=[];for(const [kind,words] of [['exact',['Geist','Wirklichkeit','parler','être','understand','knowledge','λόγος','ratio']],['prefix',['con','trans','ver','philos','epistem','unters','repre','λόγ']],['fuzzy',['philosopgy','understnad','wirklichkiet','connaissnce']]])for(let n=0;n<3;n++)for(const q of words){const t=performance.now();const r=await dbg.call({t:'search',q,enabled});rows.push({kind,q,n,ms:performance.now()-t,hits:r.items.length,fuzzy:r.fuzzy});}const articles=[];for(let n=0;n<3;n++)for(const h of ['Geist','Wirklichkeit','parler','être','knowledge','λόγος','ratio']){const t=performance.now();const r=await dbg.call({t:'article',h,enabled});articles.push({h,n,ms:performance.now()-t,parts:r.parts.length,errors:r.parts.flatMap(p=>p.entries).filter(e=>e.html.includes('Не удалось прочитать статью')).length});}return {rows,articles,heap:performance.memory?.usedJSHeapSize,errors:window.perfErrors};});
  const summary=a=>{const x=a.map(v=>v.ms).sort((a,b)=>a-b);return {n:x.length,median:round(x[Math.floor(x.length/2)]),p95:round(x[Math.ceil(x.length*.95)-1]),max:round(x.at(-1))};};
  assert.deepEqual(result.errors,[]);assert.equal(result.articles.reduce((s,x)=>s+x.errors,0),0);
  console.log('LOOK',label,JSON.stringify({exact:summary(result.rows.filter(x=>x.kind==='exact')),prefix:summary(result.rows.filter(x=>x.kind==='prefix')),fuzzy:summary(result.rows.filter(x=>x.kind==='fuzzy')),article:summary(result.articles),articleErrors:result.articles.reduce((s,x)=>s+x.errors,0),heap:result.heap,errors:result.errors,rows:result.rows,articles:result.articles}));
  return {search:result.rows.map(({kind,q,n,hits,fuzzy})=>({kind,q,n,hits,fuzzy})),articles:result.articles.map(({h,n,parts,errors})=>({h,n,parts,errors}))};
 }
 const cold=await load('cold'); await waitMerged(); const coldLook=await look('cold');
 // Fresh document and worker, same isolated origin and cache; directory reattached explicitly.
 await send('Page.reload'); await query('!!window.__dbg && !!navigator.serviceWorker.controller');
 await evaluate(()=>{window.perfErrors=[];addEventListener('error',e=>perfErrors.push(e.message));addEventListener('unhandledrejection',e=>perfErrors.push(String(e.reason)));});
 const warm=await load('warm'); assert.equal(warm.ready,cold.ready); assert.equal(warm.cached,cold.ready); assert.equal(warm.worker.entries,cold.worker.entries); const warmLook=await look('warm');
 assert.deepEqual(warmLook,coldLook,'cold and warm responses differ');
 console.log('PERF DONE');
}
