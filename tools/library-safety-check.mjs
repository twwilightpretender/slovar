import assert from 'node:assert/strict';
import {rolldown} from 'rolldown';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
globalThis.localStorage={getItem:()=>null,setItem(){}};
const tmp=await mkdtemp(path.join(tmpdir(),'slovar-library-safety-'));
try{
 const b=await rolldown({transform:{define:{'import.meta.env.MODE':'"production"'}},input:{meta:'src/ui/library-meta.ts',role:'src/ui/thesaurus.ts',deletion:'src/storage/local-delete.ts',browse:'src/worker/source-browse.ts'},plugins:[{name:'ignore-css-for-node',load(id){if(id.endsWith('.css'))return {code:'export default ""',moduleType:'js'};}}]});
 await b.write({dir:tmp,format:'esm',entryFileNames:'[name].mjs',chunkFileNames:'[name]-[hash].mjs'});await b.close();
 const load=name=>import(pathToFileURL(path.join(tmp,name+'.mjs')));
 const {inferredMetadata,metadata,setMetadata}=await load('meta');
 const {defaultRole,roleOf,setRole}=await load('role');
 const {SourceBrowse}=await load('browse');
 const {planLocalDeletion,executeLocalDeletion,askDeletePermission}=await load('deletion');
 const fixture=new SourceBrowse(['z','a','a','b']);
 assert.deepEqual(fixture.page(0,'','en').items.map(x=>x.entry),[1,2,3,0]);
 assert.deepEqual(fixture.page(0,'A','en').items.map(x=>x.entry),[1,2]);
 assert.equal(fixture.page(80,'a','en').items.length,0);
 assert.equal(inferredMetadata('German/Bilingual/DE-EN/Oxford-Duden - Concise (DE-EN)/OxfordDudenConciseDeEn.dsl','Oxford-Duden').from,'de');
 const oxford=inferredMetadata('German/Bilingual/DE-EN/Oxford German Dictionary (DE-EN and EN-DE, StarDict)/Bodydata.ifo','Oxford German Dictionary (de-de)');
 assert.deepEqual(oxford,{from:'de',to:'en',type:'translation',bidirectional:true});
 assert.equal(inferredMetadata('Thesauri/French/Péchoin - Thésaurus Larousse/Fr-Fr Thesaurus Larousse.dsl','Thésaurus Larousse').type,'thesaurus');
 assert.equal(inferredMetadata('Thesauri/French/Le Robert/robert-synonymes-nuances.ifo','Dictionnaire des synonymes').type,'synonyms');
 assert.equal(defaultRole('Longman Activator 2th edition.mdx'),'both');
 assert.equal(defaultRole('other.mdx','Dictionary of Synonyms'),'thesaurus');
 setRole('other.mdx','dictionary');assert.equal(roleOf('other.mdx','Dictionary of Synonyms'),'dictionary');
 setMetadata('test',{from:'la',to:'ru',type:'historical'});assert.equal(metadata('test',oxford).value.from,'la');
 // Mock local filesystem with explicit identity; nothing on disk is removed.
 const entry=(name,body='x')=>{const file=new File([body],name,{lastModified:1234}),handle={kind:'file',name,isSameEntry:async other=>other===handle,getFile:async()=>file};return {path:name,file,handle};};
 const one=entry('word.dsl'),two=entry('word.dsl.dz'),shared=entry('word.dsl.files.zip'),css=entry('shared.css');
 const plan=planLocalDeletion([one,two,shared,css],one.path);
 assert.deepEqual(plan.files.map(f=>f.path),['word.dsl']);assert.deepEqual(plan.retained,['word.dsl.files.zip']);
 assert.throws(()=>planLocalDeletion([one,{...one}],one.path),/./);
 assert.throws(()=>planLocalDeletion([{...one,handle:undefined}],one.path),/./);
 const a=entry('a.mdx'),mdd=entry('a.mdd'),other=entry('b.mdx');
 const makeRoot=(entries,fail)=>{const files=new Map(entries.map(e=>[e.path,e.handle])),removed=[];return {files,removed,root:{getFileHandle:async name=>{if(!files.has(name))throw Error('missing');return files.get(name);},removeEntry:async(name,options)=>{assert.equal(options.recursive,false);if(name===fail)throw Error('synthetic failure');removed.push(name);files.delete(name);},requestPermission:async()=> 'denied'}};};
 const p=planLocalDeletion([a,mdd,other],a.path);
 assert.deepEqual(p.files.map(f=>f.path),['a.mdd','a.mdx']);
 let test=makeRoot([a,mdd,other]);assert.equal(await askDeletePermission(test.root),false);
 let res=await executeLocalDeletion(test.root,p,()=>false);assert.equal(res.removed.length,0);assert.ok(res.error);
 test.files.set('a.mdx',entry('a.mdx','different').handle);
 res=await executeLocalDeletion(test.root,p,()=>true);assert.equal(res.removed.length,0);assert.ok(res.error);
 test=makeRoot([a,mdd,other],'a.mdx');res=await executeLocalDeletion(test.root,p,()=>true);assert.deepEqual(res.removed,['a.mdd']);assert.ok(res.error);assert.ok(test.files.has('b.mdx'));
 console.log('Library safety: exact duplicates, classification/manual overrides, shared resource ownership, ambiguous paths, permission denial, stale generation, changed identity and partial failure OK');
 // Optional user-local catalog audit. No dictionary article contents copied.
 if(process.env.SLOVAR_CATALOG){
  const j=JSON.parse((await readFile(process.env.SLOVAR_CATALOG,'utf8')).replace(/^\uFEFF/,''));
  const all=j.entries.flatMap(x=>x.entries.map(e=>({id:x.path+'/'+e.file.replaceAll('\\','/'),bundle:x,entry:e})));
  let count={},roleCount={},issues=[],records=[];
  for(const {id,bundle:x,entry:e} of all){
   const raw=e.metadata||'',declared=/#INDEX_LANGUAGE\s*"([^"]+)"/.exec(raw)?.[1];
   const title=/#NAME\s*"([^"]+)"/.exec(raw)?.[1]||/(?:bookname|Title)=([^|]+)/.exec(raw)?.[1]?.trim()||e.file.split(/[\\/]/).at(-1);
   const role=defaultRole(id,title),m=inferredMetadata(id,title,declared,role!=='dictionary');
   count[m.type]=(count[m.type]||0)+1;roleCount[role]=(roleCount[role]||0)+1;
   const pair=x.path.split('/').find(v=>/^[A-Z]{2}-[A-Z]{2}$/.test(v));
   let expected=({'Bilingual':'translation','Monolingual':'definition','Historical':'historical','Etymology':'etymology','Grammar & Usage':'usage'})[x.type];
   if(x.category==='Philosophy')expected='philosophy';
   if(x.category==='Thesauri')expected=/Activator/i.test(x.name)?'usage':/Synonym/i.test(x.name)?'synonyms':'thesaurus';
   const expectedRole=x.category==='Thesauri'?(/Activator/i.test(x.name)?'both':'thesaurus'):'dictionary';
   const rec={id,name:x.name,format:e.format,metadata:m,role,expected,expectedRole,declared:declared||null};
   records.push(rec);
   if(m.type!==expected||role!==expectedRole||m.from==='other'||m.to==='other'||(pair&&pair.toLowerCase()!==m.from+'-'+m.to))issues.push(rec);
  }
  if(process.env.SLOVAR_CATALOG_REPORT)await writeFile(process.env.SLOVAR_CATALOG_REPORT,JSON.stringify({total:all.length,count,roleCount,issues,records},null,2));
  console.log(JSON.stringify({total:all.length,count,roleCount,issues,bidirectional:records.filter(r=>r.metadata.bidirectional).map(r=>r.name)},null,2));
 }
}finally{await rm(tmp,{recursive:true,force:true});}
