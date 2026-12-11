// Run old and candidate public modules in fresh module instances over the same
// synthetic origin. This checks stored formats, not browser disk durability.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {rolldown} from 'rolldown';

const published='3815c1d242ebc0895be2d244523f8066268c1f51';
const data=new Map();
globalThis.localStorage={
  getItem:key=>data.get(key)??null,
  setItem:(key,value)=>data.set(key,String(value)),
  removeItem:key=>data.delete(key),
};
async function release(ref,instance){
  const modules=['private/profile-storage','ui/reader-files','ui/reader-storage',
    'ui/library-collections','ui/reader-book-tools','ui/settings','core/flashcards','storage/cloud','storage/folder'];
  const bundle=await rolldown({
    input:'fixture',transform:{define:{'import.meta.env.MODE':'"production"','import.meta.env':'{"MODE":"production"}'}},
    plugins:[{name:'release-fixture',
      resolveId(id){if(id==='fixture')return '\0fixture';},
      load(id){
        if(id==='\0fixture')return modules.map(name=>'export * from '+JSON.stringify(path.resolve('src',name+'.ts'))).join('\n');
        if(ref&&id.startsWith(path.resolve('src')+path.sep)){
          return execFileSync('git',['show',ref+':'+path.relative('.',id).split(path.sep).join('/')],{encoding:'utf8'});
        }
      },
    }],
  });
  try{
    const {output}=await bundle.generate({format:'esm'});
    return import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64')+'#'+instance);
  }finally{await bundle.close();}
}

const before=await release(published,'old');
const source='Fixture/école.gls',bookId='00000000-0000-4000-8000-000000000001';
const card={id:bookId,sourceId:source,sourceName:'Тест école',heading:'école',front:'école',
  back:'учебное слово',deck:'Набор α',createdAt:1,interval:0,due:1,reviews:0};
before.writeFlashcard(card); // older records have no optional study statistics
const prefs={theme:'dark','pd-pixel':'1',fav:JSON.stringify([source]),off:'[]',
  dnames:JSON.stringify({[source]:'Мой словарь'}),recent:JSON.stringify(['école','ёлка'])};
for(const [key,value] of Object.entries(prefs))before.preferenceSet(key,value);
const first=before.createCollection('Первый',[source]);assert.ok(first);
const sectionId='00000000-0000-4000-8000-000000000002';
const book={id:bookId,title:'Test EPUB',chapter:'One',path:'one.xhtml',part:1,totalParts:1,number:1,total:1};
const library={active:'legacy',documents:[{id:'legacy',title:'Заметки к école'},{id:sectionId,title:'One',book}]};
const text='Текст école · 日本語',view={caret:5,readingScroll:31,editing:false};
const mark={id:bookId,documentId:sectionId,offset:5,title:'É · место',created:'2026-01-03'};
before.readerStorage.setItem(before.libraryKey,JSON.stringify(library));
before.readerStorage.setItem(before.textKey('legacy'),text);
before.readerStorage.setItem(before.viewKey('legacy'),JSON.stringify(view));
before.readerStorage.setItem('reader-bookmarks-v1:'+bookId,JSON.stringify([mark]));
const snapshot=new Map(data);

const candidate=await release(null,'rc');
assert.deepEqual(candidate.readFlashcards(),[card]);
assert.deepEqual(candidate.parseReaderLibrary(candidate.readerStorage.getItem(candidate.libraryKey)),library);
assert.equal(candidate.readerStorage.getItem(candidate.textKey('legacy')),text);
assert.deepEqual(JSON.parse(candidate.readerStorage.getItem(candidate.viewKey('legacy'))),view);
assert.deepEqual(candidate.readBookMarks(bookId),[mark]);
for(const [key,value] of Object.entries(prefs))assert.equal(candidate.preferenceGet(key),value);
assert.deepEqual(candidate.setting('recent',candidate.strings,[]),['école','ёлка']);
assert.deepEqual(candidate.collections(),[first]);
assert.deepEqual(data,snapshot,'loading the new modules must be read only');
candidate.writeFlashcard(candidate.reviewCard(card,'good',1000));
assert.equal(before.readFlashcards()[0].stats.remembered,1,'old code reads the new review');

// The old tab commits after the RC tab was opened. Exercise both an edit and
// a creation, which previously wrote a stale module-level snapshot.
const late=before.createCollection('Позже',[source]);
assert.ok(late);
assert.ok(candidate.updateCollection(first.id,'Новое имя',[source]));
const last=candidate.createCollection('Третий',[source]);
assert.deepEqual(candidate.collections().map(c=>c.id),[first.id,late.id,last.id]);
const reopened=await release(published,'rollback');
assert.deepEqual(reopened.collections(),candidate.collections());

for(const raw of ['{','null',JSON.stringify([first,{version:2}])]){
  data.set('library-collections-v1',raw);
  assert.equal(candidate.createCollection('test',[source]),undefined);
  assert.equal(candidate.removeCollection(first.id),false);
  assert.equal(data.get('library-collections-v1'),raw);
}
for(const raw of ['{','null',JSON.stringify([mark,{version:2}])]){
  data.set('reader-bookmarks-v1:'+bookId,raw);
  assert.throws(()=>candidate.readBookMarks(bookId));
  assert.equal(data.get('reader-bookmarks-v1:'+bookId),raw);
}
for(const raw of ['{',JSON.stringify([card,{version:2}])]){
  data.set('flashcards-v1',raw);
  assert.throws(()=>candidate.writeFlashcard(card));
  assert.equal(data.get('flashcards-v1'),raw);
}
console.log('PASS published → RC → published codecs, reader keys, profile, history, reviews, stale collections and damaged records');

// FileSystemDirectoryHandle subset with atomic writers, backed solely by Blobs.
const missing=()=>new DOMException('fixture missing','NotFoundError');
let interrupt=false;
class FixtureFile {
  constructor(name){this.name=name;this.kind='file';this.bytes=new Blob();}
  async getFile(){return new File([this.bytes],this.name);}
  async createWritable(){
    const parts=[];
    return {write:async part=>{parts.push(part);},close:async()=>{
      if(interrupt&&this.name==='manifest.json')throw Error('interrupted manifest commit');
      this.bytes=new Blob(parts);
    },abort:async()=>{}};
  }
}
class Directory {
  entries=new Map();
  async getFileHandle(name,{create=false}={}){
    if(create&&!this.entries.has(name))this.entries.set(name,new FixtureFile(name));
    if(!this.entries.has(name))throw missing();
    return this.entries.get(name);
  }
  async removeEntry(name){if(!this.entries.delete(name))throw missing();}
  values(){return this.entries.values();}
}
const dir=new Directory(),link='https://drive.google.com/drive/folders/synthetic';
Object.assign(navigator,{storage:{getDirectory:async()=>({getDirectoryHandle:async name=>{
  assert.equal(name,'cloud');return {getDirectoryHandle:async id=>{assert.equal(id,'g_synthetic');return dir;}};
}})}});
globalThis.FileSystemFileHandle=FixtureFile;
let revision=1;
function glossary(){return '### Glossary section:\nécole\nSynthetic '+revision+'\n';}
globalThis.fetch=async input=>{
  assert.equal(new URL(input).hostname,'www.googleapis.com');return new Response(glossary());
};
const remote=()=>({name:'Fixture',items:[{id:'fixture',path:source,size:Buffer.byteLength(glossary()),modified:'2026-01-0'+revision,md5:''}]});
const readArticle=async app=>(await app.cloudEntries(link)).entries[0].file.text();
assert.deepEqual(await before.syncCloud(link,remote(),()=>{}),[]);
const oldArticle=glossary(),oldManifest=await candidate.cloudRevision(link);
assert.equal(await readArticle(candidate),oldArticle);
revision++;interrupt=true;
await assert.rejects(candidate.syncCloud(link,remote(),()=>{}),/interrupted manifest commit/);
assert.equal(await candidate.cloudRevision(link),oldManifest);
assert.equal(await readArticle(candidate),oldArticle);
interrupt=false;
assert.deepEqual(await candidate.syncCloud(link,remote(),()=>{}),[]);
assert.equal(await readArticle(reopened),glossary());
console.log('PASS synthetic OPFS manifest from published writer, interruption before commit, old article, retry and rollback reader');

const cover='Slovar covers.json',names='Slovar names.json',limit=512*1024;
const listedFiles=[
  {name:'synthetic.gls',size:10},{name:cover,size:limit+1},{name:names,size:limit},
];
let coverDownloads=0,streamCancelled=false;
data.set('gkey','synthetic');
globalThis.fetch=async input=>{
  const url=new URL(input);
  if(url.hostname==='www.googleapis.com'){
    const obj=(f)=>({...f,size:String(f.size),id:f.name,mimeType:'application/octet-stream'});
    const folder='application/vnd.google-apps.folder';
    if(url.searchParams.get('alt')==='media'){
      assert.equal(decodeURIComponent(url.pathname.split('/').at(-1)),'cover-fixture');
      coverDownloads++;
      return new Response(new ReadableStream({
        start(controller){controller.enqueue(new Uint8Array(limit+1));},
        cancel(){streamCancelled=true;},
      }));
    }
    if(url.pathname.endsWith('/synthetic'))return Response.json({name:'Fixture',mimeType:folder});
    assert.ok(url.searchParams.has('q'));
    return Response.json({files:url.searchParams.get('q').startsWith("'nested'")
      ?[obj({name:cover,size:10}),obj({name:names,size:10}),obj({name:'second.gls',size:9})]
      :[...listedFiles.map(obj),{id:'nested',name:'nested',mimeType:folder}]});
  }
  assert.equal(url.hostname,'cloud-api.yandex.net');
  const file=f=>({...f,type:'file'});
  const items=url.searchParams.has('path')
    ?[{name:cover,size:10},{name:names,size:10},{name:'second.gls',size:9}].map(file)
    :[...listedFiles.map(file),{type:'dir',name:'nested',path:'/nested'}];
  return Response.json({type:'dir',name:'Fixture',_embedded:{items,total:items.length}});
};
for(const provider of [link,'https://disk.yandex.ru/d/synthetic']){
  const listed=await candidate.listCloud(provider);
  assert.deepEqual(listed.items.map(it=>it.path).sort(),[names,'nested/second.gls','synthetic.gls'].sort());
  assert.equal(listed.items.find(it=>it.path===names).size,limit);
}
const metadata=(path,size)=>({path,size,id:'cover-fixture',modified:'2026-02-01',md5:''});
const ignored=[metadata('nested/'+cover,1),metadata(cover,limit+1),metadata('nested/'+names,1)];
const planned=await candidate.planSync(link,{name:'Fixture',items:[...remote().items,...ignored]});
assert.equal(planned.bytes,0,'ineligible metadata must not consume the preflight quota');
assert.deepEqual(planned.todo,[]);
const eligible=metadata(cover,limit);
const eligibleRemote={name:'Fixture',items:[...remote().items,...ignored,eligible]};
assert.equal((await candidate.planSync(link,eligibleRemote)).bytes,limit);
const failure=await candidate.syncCloud(link,eligibleRemote,()=>{});
assert.deepEqual(failure.map(f=>f.path),[cover]);
assert.equal(coverDownloads,1,'overlimit body stops without retry');
assert.ok(streamCancelled);
assert.deepEqual((await candidate.cloudEntries(link)).entries.map(e=>e.path),[source]);
assert.equal(await readArticle(candidate),glossary());
console.log('PASS synthetic cloud providers, root metadata quota, and streamed overlimit cover rejected');

// The caller awaits saveHandle before switching libraries. A request can have
// succeeded while its transaction still has time to abort.
let persisted={name:'previous'},transaction,closed=0;
globalThis.indexedDB={open(name,version){
  assert.equal(name,'slovar-app');assert.equal(version,1);
  const request={result:{close(){closed++;},transaction(store){
    assert.equal(store,'kv');
    transaction={objectStore:()=>({
      put(handle,key){assert.equal(key,'dir');transaction.staged=handle;},
      get(key){assert.equal(key,'dir');const read={result:persisted};queueMicrotask(()=>read.onsuccess());return read;},
    })};
    return transaction;
  }}};
  queueMicrotask(()=>request.onsuccess());return request;
}};
const nextFolder={name:'new synthetic folder'};
for(const commit of [false,true]){
  let finished=false;
  const saving=candidate.saveHandle(nextFolder).then(()=>{finished=true;});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(finished,false,'saveHandle resolved before commit or abort');
  if(commit){persisted=transaction.staged;transaction.oncomplete();}
  else transaction.onabort();
  await saving;
  assert.equal((await candidate.loadHandle()).name,commit?nextFolder.name:'previous');
}
assert.equal(closed,4,'each of two writes and two reads releases its connection');
console.log('PASS folder handle waits for transaction, abort preserves previous handle, connections closed');
