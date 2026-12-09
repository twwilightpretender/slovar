import assert from 'node:assert/strict';
export async function starCacheCheck({evaluate}){
 const result=await evaluate(async()=>{
  const dbg=window.__dbg,call=m=>dbg.call(m),sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const encode=s=>new TextEncoder().encode(s);
  function idx(words){const parts=words.map(([word,off,len])=>{const w=encode(word),b=new Uint8Array(w.length+9);b.set(w);const dv=new DataView(b.buffer);dv.setUint32(w.length+1,off);dv.setUint32(w.length+5,len);return b;});return new Blob(parts);}
  function syn(word,index){const w=encode(word),b=new Uint8Array(w.length+5);b.set(w);new DataView(b.buffer).setUint32(w.length+1,index);return b;}
  const file=(bytes,name)=>new File([bytes],name,{lastModified:12345});
  const main=file('StarDict\nbookname=Test\nwordcount=2\nsametypesequence=m\n','test.ifo'),body=file('firstsecond','test.dict');
  const src=(words,alias='alias')=>({id:'test.ifo',format:'stardict',folder:'',main,mdd:[],res:{},aux:{idx:file(idx(words),'test.idx'),syn:file(syn(alias,0),'test.syn'),dict:body}});
  const a=src([['alpha',0,5],['bravo',5,6]]),b=src([['delta',0,5],['bravo',5,6]]),c=src([['delta',0,5],['bravo',5,6]],'other');
  if(a.aux.idx.size!==b.aux.idx.size||a.aux.syn.size!==c.aux.syn.size)throw Error('test fixture must retain size');
  const load=async source=>{const r=await call({t:'load',sources:[source]});await sleep(250);return r;};
  const search=async q=>(await call({t:'search',q,enabled:[true]})).items;
  const article=async h=>(await call({t:'article',h,enabled:[true],exact:true})).parts.flatMap(p=>p.entries).map(e=>e.html);
  const a1=await load(a);if(a1.total!==3||!(await search('alpha')).some(x=>x.h==='alpha'))throw Error('original StarDict index');
  const warm=await load(a);if(warm.phases.merged===undefined)throw Error('unchanged cache missed');
  const b1=await load(b);if(b1.phases.merged!==undefined||!(await search('delta')).some(x=>x.h==='delta')||(await search('alpha')).some(x=>x.h==='alpha'))throw Error('changed idx not invalidated');
  if(!(await article('delta')).some(x=>x.includes('first')))throw Error('changed idx body');
  const c1=await load(c);if(c1.phases.merged!==undefined||!(await search('other')).some(x=>x.h==='delta')||(await search('alias')).some(x=>x.h==='delta'))throw Error('changed syn not invalidated');
  const dsl=(word)=>({id:'same.dsl',format:'dsl',folder:'',main:file('#NAME "Test"\n'+word+'\n  body\n','same.dsl'),mdd:[],aux:{},res:{}});
  const d1=dsl('alpha'),d2=dsl('delta');if(d1.main.size!==d2.main.size)throw Error('DSL fixture size');
  await load(d1);if(!(await search('alpha')).some(x=>x.h==='alpha'))throw Error('DSL original');
  const dw=await load(d1);if(dw.phases.merged===undefined)throw Error('DSL unchanged cache missed');
  const dc=await load(d2);if(dc.phases.merged!==undefined||!(await search('delta')).some(x=>x.h==='delta')||(await search('alpha')).some(x=>x.h==='alpha'))throw Error('DSL same size/mtime not invalidated');
  return {unchangedCache:true,sameSizeMtimeIdx:true,sameSizeMtimeSyn:true,sameSizeMtimeDSL:true,body:true};
 });
 assert.ok(result.body);console.log('STARDICT CACHE',JSON.stringify(result));
}
