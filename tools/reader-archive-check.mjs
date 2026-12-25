// Dependency-free synthetic codec and recovery tests. No browser/user storage.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {encodeArchive,decodeArchive,validateManifest} from '../src/ui/reader-archive-format.ts';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const book=(n,format)=>({id:id(n),title:format,chapter:'Глава',path:'part.xhtml',part:1,totalParts:1,number:1,total:1,format,...(format==='pdf'?{page:1,pageLabel:'i'}:{})});
const original=new Blob(['%PDF-1.7\nSynthetic original\0\xff'],{type:'application/pdf'});
const fixture={format:'slovar-research',version:1,created:'2026-12-07T00:00:00.000Z',
  library:{active:'legacy',documents:[{id:'legacy',title:'TXT'},{id:id(2),title:'EPUB',book:book(20,'epub')},{id:id(3),title:'PDF',book:book(30,'pdf')}]},
  storage:[['reader-text-v1','Das Ganze.'],['reader-text-v1:'+id(4),'Другой TXT'],
    ['reader-view-v1',JSON.stringify({caret:4,readingScroll:12,french:false,editing:false})],
    ['reader-preferences-v1',JSON.stringify({size:20,width:50})],
    ['reader-bookmarks-v1:'+id(20),JSON.stringify([{id:id(50),documentId:id(2),offset:2,title:'Место',created:'2026-12-07'}])],
    ['reader-book-position-v1:'+id(20),JSON.stringify({documentId:id(2),fraction:.5})]],
  sections:[{id:id(2),bookId:id(20),text:'EPUB text'},{id:id(3),bookId:id(30),text:'PDF text'}],
  notes:[{id:id(60),documentId:id(2),bookId:id(20),title:'EPUB',language:'de',start:0,end:4,quote:'EPUB',before:'',after:' text',comment:'Полная заметка',created:'2026-12-07',updated:'2026-12-07'},
    {id:id(61),documentId:id(99),bookId:id(98),title:'Удалённая книга',language:'fr',start:1,end:3,quote:'ab',before:'x',after:'y',comment:'Сохранить',created:'2026-12-07',updated:'2026-12-07'}],
  pdfs:[{bookId:id(30),size:original.size,type:original.type}]};
const encoded=await encodeArchive(fixture,[original]);
const decoded=await decodeArchive(encoded);
assert.deepEqual(decoded.manifest,fixture);
assert.deepEqual(new Uint8Array(await decoded.pdfs[0].arrayBuffer()),new Uint8Array(await original.arrayBuffer()));
// SLVRAR01 files predating word choices must remain readable. Only the exact
// local keys produced by the reading tool can be transferred.
const choices=structuredClone(fixture);
choices.storage.push(['reader-known-v1:fr','["livre","élève"]'],['reader-skip-v1:de:dold26','["Welt"]']);
assert.deepEqual((await decodeArchive(await encodeArchive(choices,[original]))).manifest,choices);
for(const row of [
  ['reader-known-v1:fr:extra','[]'],['reader-skip-v1:en:../../','[]'],['reader-known-v1:fr','["x","x"]'],
  ['reader-known-v1:de','[""]'],['reader-skip-v1:de:abc','[2]'],['reader-known-v1:fr','{"word":"livre"}'],
]){
  assert.throws(()=>validateManifest({...fixture,storage:[...fixture.storage,row]}));
}
for(const mutate of [m=>m.version=2,m=>m.library.documents.push(m.library.documents[0]),m=>m.sections.pop(),
  m=>m.notes.push(m.notes[0]),m=>m.notes[0].end=0,m=>m.storage.push(['cloud-token','secret']),
  m=>m.storage.push(['reader-view-v1:'+id(4),'{"__proto__":{"polluted":true}}']),
  m=>m.storage.push(['reader-view-v1:'+id(4),'{"unknown":1}']),m=>m.pdfs[0].size=-1,
  m=>m.storage[4][1]=JSON.stringify([{id:id(50),documentId:id(999),offset:0,title:'bad',created:''}])]){
  const bad=structuredClone(fixture);mutate(bad);assert.throws(()=>validateManifest(bad));
}
await assert.rejects(decodeArchive(encoded.slice(0,encoded.size-1)));
await assert.rejects(decodeArchive(new Blob([encoded,'trailing'])));
await assert.rejects(decodeArchive(new Blob(['bad'])));
const oversized=new Uint8Array(12);oversized.set(new TextEncoder().encode('SLVRAR01'));new DataView(oversized.buffer).setUint32(8,0xffffffff,true);
await assert.rejects(decodeArchive(new Blob([oversized])));

// Test journal decisions against isolated in-memory catalog and exact record IDs.
// Real IndexedDB transaction/abort behavior is covered by the browser companion.
const source=await readFile(new URL('../src/ui/reader-book-journal.ts',import.meta.url),'utf8');
const isolated=stripTypeScriptTypes(source.replace(/^import .*;\r?\n/gm,''),{mode:'strip'});
const catalogKey='reader-library-v1',data=new Map(),records=new Map();
globalThis.localStorage=new Proxy({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)},
  {ownKeys:()=>[...data.keys()],getOwnPropertyDescriptor:()=>({configurable:true,enumerable:true})});
globalThis.__journalDeps={libraryKey:catalogKey,parseReaderLibrary:raw=>{const x=JSON.parse(raw);if(!Array.isArray(x.documents))throw Error('catalog');return x;},
  removeJournalRecords:async(ids,bookId,confirmed)=>{
    assert.ok(confirmed());const keys=[...ids,'pdf:'+bookId];
    for(const k of keys)if(records.has(k)&&records.get(k)!==bookId)throw Error('owner');
    for(const k of keys)records.delete(k);
  }};
const moduleSource='const {libraryKey,parseReaderLibrary,removeJournalRecords}=globalThis.__journalDeps;const readerStorage={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k),keys:()=>Object.keys(localStorage)};const readerResourceName=n=>n;\n'+isolated;
const journal=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
const catalog=documents=>data.set(catalogKey,JSON.stringify({active:'legacy',documents:[{id:'legacy',title:'Empty'},...documents]}));
catalog([]);records.set(id(2),id(20));records.set('pdf:'+id(20),id(20));records.set(id(3),id(30));
journal.beginBookOperation('import',id(20),[id(2)]);
await journal.reconcileBookOperations();await journal.reconcileBookOperations();
assert.equal(records.has(id(2)),false);assert.equal(records.has('pdf:'+id(20)),false);assert.equal(records.has(id(3)),true);
catalog([{id:id(3),book:{id:id(30)}}]);journal.beginBookOperation('delete',id(30),[id(3)]);
await journal.reconcileBookOperations();assert.equal(records.has(id(3)),true);assert.ok(!data.has('reader-book-operation-v1:'+id(30)));
journal.beginBookOperation('delete',id(30),[id(3)]);catalog([]);await journal.reconcileBookOperations();assert.equal(records.has(id(3)),false);
records.set(id(2),id(999));journal.beginBookOperation('import',id(20),[id(2)]);
await assert.rejects(journal.reconcileBookOperations());assert.equal(records.get(id(2)),id(999));
data.delete(catalogKey);await assert.rejects(journal.reconcileBookOperations());assert.equal(records.get(id(2)),id(999));
data.set(catalogKey,'broken');await assert.rejects(journal.reconcileBookOperations());
assert.throws(()=>journal.validateOperation({version:1,kind:'delete',bookId:id(20),ids:[id(2),id(2)]}));
delete globalThis.localStorage;delete globalThis.__journalDeps;
console.log('PASS: TXT/EPUB/PDF Blob round-trip, full/orphan notes, anchors/IDs, bookmarks/positions/settings, malformed/bounded archives, exact interrupted-operation reconciliation and fail-closed catalog/ownership checks.');
