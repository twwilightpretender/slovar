import assert from 'node:assert/strict';
export async function extended({send,evaluate,query}){
 const root=process.env.SLOVAR_EXT_ROOT;
 const minReady=Number(process.env.SLOVAR_EXT_MIN_READY||1);
 assert.ok(Number.isInteger(minReady)&&minReady>0);
 const data={items:[],files:[root],dragOperationsMask:1};
 await evaluate(()=>{const original=Worker.prototype.postMessage;Worker.prototype.postMessage=function(m,...a){if(m.t==='load')window.dictWorker=this;return original.call(this,m,...a);};});
 for(const type of ['dragEnter','dragOver','drop'])await send('Input.dispatchDragEvent',{type,x:660,y:300,data});
 await query('window.__dbg?.state.ready && window.__dbg.state.sources.length>='+minReady);
 const original=await evaluate(()=>({ready:window.__dbg.state.status.filter(s=>s.s==='ready').length,entries:window.__dbg.state.status.reduce((n,s)=>n+(s.count||0),0)}));
 assert.ok(original.ready>=minReady);
 const result=await evaluate(async()=>{
  const {sources,status}=window.__dbg.state,w=window.dictWorker;
  const list=sources.map((s,i)=>({i,format:s.format,count:status[i].count||0})).filter(s=>s.count);
  const selected=['mdx','stardict','dsl','gls'].map(f=>list.filter(s=>s.format===f).sort((a,b)=>b.count-a.count)[0]).filter(Boolean);
  let id=1000000;
  async function ft(q,order,cancel=false){
   const current=++id,t=performance.now(),enabled=sources.map((_,i)=>order.includes(i));
   return new Promise((ok,no)=>{
    let first=null,hits=0,cancelAt=null;const limit=setTimeout(()=>{w.removeEventListener('message',on);w.postMessage({t:'ftcancel',id:current});no(Error('fulltext timeout'));},110000);
    const on=({data:m})=>{if(m.id!==current||m.t!=='ft')return;if(first===null)first=performance.now()-t;hits+=m.hits.length;
     if(cancel&&!m.finished&&cancelAt===null){cancelAt=performance.now();w.postMessage({t:'ftcancel',id:current});}
     if(m.finished){clearTimeout(limit);w.removeEventListener('message',on);ok({ms:performance.now()-t,first,scanned:m.scanned,hits,capped:!!m.capped,stopped:!!m.stopped,cancelRequested:cancelAt!==null,cancelMs:cancelAt===null?null:performance.now()-cancelAt});}
    };w.addEventListener('message',on);w.postMessage({t:'ftsearch',id:current,q,all:false,enabled,order});
   });
  }
  const ftRows=[];
  for(const s of selected){
   ftRows.push({format:s.format,count:s.count,common:await ft('the',[s.i]),cancel:await ft('zzqxxvzzqxxv',[s.i],true)});
  }
  return {ftRows,selected};
 });
 console.log('FT',JSON.stringify(result));
 const opfs=await evaluate(async()=>{
  const {cloudEntries,groupSources}=await import('./extended-fixture.js');
  const src=window.__dbg.state.sources;
  const files=new Map();
  for(const s of src){files.set(s.id,s.main);for(const f of [...s.mdd,...Object.values(s.aux)])files.set((s.folder?s.folder+'/':'')+f.name,f);for(const [rel,f] of Object.entries(s.res))files.set((s.folder?s.folder+'/':'')+rel,f);}
  const link='https://drive.google.com/drive/folders/slovar-perf-fixture';
  const base=await navigator.storage.getDirectory(),cloud=await base.getDirectoryHandle('cloud',{create:true}),dir=await cloud.getDirectoryHandle('g_slovar-perf-fixture',{create:true});
  const items={};let bytes=0,n=0;const t=performance.now();
  for(const [path,f] of files){const stored='f'+n++;const h=await dir.getFileHandle(stored,{create:true}),w=await h.createWritable();await f.stream().pipeTo(w);items[path]={path,stored,modified:new Date(f.lastModified).toISOString(),size:f.size,md5:''};bytes+=f.size;}
  const manifest=await (await dir.getFileHandle('manifest.json',{create:true})).createWritable();await manifest.write(JSON.stringify({link,name:'perf',items}));await manifest.close();
  const copyMs=performance.now()-t;
  const times=[];let entries;for(let i=0;i<3;i++){const t=performance.now();entries=await cloudEntries(link);times.push(performance.now()-t);}
  const sources=groupSources(entries.entries);
  const signatures=src.map(s=>s.id+'|'+s.main.size).sort(),actual=sources.map(s=>s.id+'|'+s.main.size).sort();
  if(JSON.stringify(signatures)!==JSON.stringify(actual))throw Error('OPFS source mismatch');
  const t2=performance.now();const loaded=await window.__dbg.call({t:'load',sources});const indexMs=performance.now()-t2;
  const h=await window.__dbg.call({t:'search',q:'Geist',enabled:sources.map(()=>true)});
  const estimate=await navigator.storage.estimate();
  // Add a nonexistent manifest item after the benchmark. The remaining files
  // must retain their original ordering; the fixture origin is temporary.
  items['__missing_test__.idx']={path:'__missing_test__.idx',stored:'missing-fixture',modified:'2026-01-01',size:1,md5:''};
  const checkManifest=await (await dir.getFileHandle('manifest.json')).createWritable();
  await checkManifest.write(JSON.stringify({link,name:'perf',items}));await checkManifest.close();
  const missing=await cloudEntries(link);
  if(JSON.stringify(missing.entries.map(e=>e.path))!==JSON.stringify(entries.entries.map(e=>e.path)))throw Error('OPFS missing-file order mismatch');
  return {files:n,bytes,copyMs,enumerationMs:times,indexMs,loaded:loaded.total,phases:loaded.phases,search:h.items.length,storage:estimate,missingFileOrder:true};
 });
 console.log('OPFS',JSON.stringify(opfs));
 assert.equal(opfs.loaded,original.entries);
 for(const row of result.ftRows){assert.ok(!row.common.stopped);if(row.cancel.cancelRequested)assert.ok(row.cancel.stopped);}
 console.log('EXTENDED DONE');
}
