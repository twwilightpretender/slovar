import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {relay} from './relay.mjs';
import {device,random} from './device.mjs';
import {collect,preview} from './profile.mjs';
import {encodeArchive,decodeArchive} from '../src/ui/reader-archive-format.ts';
import {reviewCard} from '../src/core/flashcards.ts';

export async function lab(run){
  const dir=await mkdtemp(join(tmpdir(),'platinum-lab-'));
  const key=randomBytes(32);
  const credentials=['a','b','guest'].map(device=>({account:device==='guest'?'other':'example',device,token:random(),key}));
  const open=i=>device(join(dir,'client-'+i+'.sqlite'),credentials[i]);
  const remote=join(dir,'server.sqlite');
  const dbList=[open(0),open(1),open(2)];
  const registry=credentials.map(({account,device,token})=>({account,device,token}));
  const api=await relay(remote,registry);
  const ctx={api,dir,credentials,restart(i){dbList[i].close();return dbList[i]=open(i);}};
  try{await run(ctx,...dbList);}
  finally{await api.close();dbList.forEach(d=>d.close());await rm(dir,{recursive:true,force:true});}
}

const study={format:'platinum-study',version:1,createdAt:Date.now(),cards:[]};
const docTitle='A first step',sample='This sentence belongs to the local book only.';
const now=new Date().toISOString();
async function archive(original=true,text=sample){
  const bookId=randomUUID(),id=randomUUID(),other=randomUUID(),first=randomUUID();
  const chapter=(n,id)=>({id,title:docTitle,book:{id:bookId,format:'epub',title:docTitle,number:n,total:2,path:n+'.xhtml',part:1,totalParts:1,chapter:String(n)}});
  return encodeArchive({format:'slovar-research',version:1,created:now,
    library:{active:original?id:other,documents:[{id:other,title:'Unrelated'},chapter(1,first),chapter(2,id)]},
    sections:[{id:first,bookId,text:'Chapter One.'},{id,bookId,text}],
    storage:[['reader-text-v1:'+other,'Another local document'],...original?[
      ['reader-view-v1:'+id,JSON.stringify({wordOffset:5,readingScroll:91})],
      ['reader-book-position-v1:'+bookId,JSON.stringify({documentId:id,fraction:0.71})],
      ['reader-shelf-v1:'+bookId,JSON.stringify({progress:.855,updated:Date.now(),finished:false})],
      ['reader-bookmarks-v1:'+bookId,JSON.stringify([{id:randomUUID(),documentId:id,offset:5,title:'secret bookmark',created:now}])]
    ]:[]],
    notes:original?[{id:randomUUID(),documentId:id,bookId,title:docTitle,language:'en',quote:'sentence',comment:'personal comment',start:5,end:13,before:'This ',after:' belongs',created:now,updated:now}]:[],
    pdfs:[]},[]);
}
const card=()=>({id:randomUUID(),sourceId:'slovar:manual:en',sourceName:'English',heading:'river',front:'river',back:'река',deck:'Detectives',createdAt:Date.now()-4000,due:1,interval:0,reviews:0});

test('two local devices share a real FSRS trace, notes, bookmarks, resume and progress across different library IDs',()=>lab(async({api,dir},a,b)=>{
  const left=await archive(),right=await archive(false);
  const graded=reviewCard(card(),'good',Date.now(),'forward');
  const enabled={cards:true,notes:true,reading:true};
  const source={...study,cards:[graded]};
  assert.equal((await collect(source,left)).size,0);
  assert.equal((await collect(source,left,{reading:true})).size,3);
  const rows=await collect(source,left,enabled);
  assert.ok(!JSON.stringify([...rows]).includes(sample));
  a.queueAll(rows);await a.exchange(api.url);await b.exchange(api.url);
  const result=await preview(study,right,b.state(),enabled);
  assert.deepEqual(result.unmatched,[]);
  assert.deepEqual(result.study.cards[0],JSON.parse(JSON.stringify(graded)));
  const {manifest}=await decodeArchive(result.reader);
  const target=manifest.library.documents.at(-1),id=target.book.id;
  assert.equal(manifest.library.active,target.id);
  assert.equal(manifest.notes[0].documentId,target.id);
  assert.equal(manifest.notes[0].comment,'personal comment');
  const storage=new Map(manifest.storage);
  assert.equal(JSON.parse(storage.get('reader-book-position-v1:'+id)).fraction,.71);
  assert.equal(JSON.parse(storage.get('reader-bookmarks-v1:'+id))[0].documentId,target.id);
  assert.equal(JSON.parse(storage.get('reader-shelf-v1:'+id)).progress,.855);
  assert.equal((await preview(study,await archive(false,'Revised edition.'),b.state(),enabled)).unmatched.length,4);
  for(const name of ['server.sqlite-wal','client-0.sqlite-wal','client-1.sqlite-wal']){
    const bytes=await readFile(join(dir,name));
    for(const text of ['personal comment','secret bookmark','Detectives',sample])assert.ok(!bytes.includes(text));
  }
}));
test('reply lost after commit, durable offline queue, page boundaries and account isolation',()=>lab(async({api,restart},a,b,guest)=>{
  a.queueAll(Array.from({length:19},(_,i)=>['word/'+i,{i}]));
  await assert.rejects(a.exchange(api.url,{transport:async(...args)=>{await fetch(...args);throw Error('dropped');}}),/dropped/);
  assert.equal(api.count(),8);
  const restarted=restart(0);
  assert.equal(restarted.state().pending,19);
  await restarted.exchange(api.url);await b.exchange(api.url);
  assert.equal(api.count(),19);assert.equal(b.state().records.size,19);
  await guest.exchange(api.url);assert.equal(guest.state().records.size,0);
  await assert.rejects(b.exchange('https://example.org'));
}));
test('simultaneous ratings are alternatives, later grades stay on their branch, explicit choice converges',()=>lab(async({api},a,b)=>{
  const seed=card(),id='card/'+seed.id;
  a.queue(id,seed);await a.exchange(api.url);await b.exchange(api.url);
  const good=reviewCard(seed,'good',Date.now()),again=reviewCard(seed,'again',Date.now());
  a.queue(id,good);b.queue(id,again);b.queue(id,reviewCard(again,'hard',Date.now()+60000));
  await a.exchange(api.url);await b.exchange(api.url);await a.exchange(api.url);
  assert.equal(b.state().records.get(id).reviews,1);
  assert.equal(a.state().conflicts.length,2);
  assert.deepEqual(a.state(),b.state());
  b.queue(id,again);
  for(const c of b.state().conflicts)b.dismiss(c.op);
  await b.exchange(api.url);await a.exchange(api.url);
  assert.equal(a.state().records.get(id).stats.last,'again');
  assert.equal(a.state().conflicts.length,0);
}));
test('tombstone vs stale device, revoked access, failed writes roll back',()=>lab(async({api,credentials},a,b)=>{
  assert.throws(()=>a.queueAll([['one',true],['two','x'.repeat(300000)]]));
  assert.equal(a.state().pending,0);
  a.queue('note/1','first');await a.exchange(api.url);await b.exchange(api.url);
  a.queue('note/1',null);await a.exchange(api.url);
  b.queue('note/1','old edit');await b.exchange(api.url);
  assert.equal(b.state().records.get('note/1'),null);
  assert.throws(()=>b.queue('note/1','update'));
  assert.equal(b.state().conflicts[0].value,'old edit');
  api.revoke(credentials[1].token);b.queue('note/2','pending');
  await assert.rejects(b.exchange(api.url),/403/);
  assert.equal(b.state().pending,1);
}));
test('malformed incoming page does not advance cursor or partially apply',()=>lab(async({api},a,b)=>{
  a.queue('card/1',{a:1});a.queue('card/2',{b:1});await a.exchange(api.url);
  await assert.rejects(b.exchange(api.url,{transport:async(...args)=>{
    const rows=await (await fetch(...args)).json();
    rows[1].payload='invalid';
    return Response.json(rows);
  }}));
  assert.equal(b.state().cursor,0);assert.equal(b.state().records.size,0);
  await b.exchange(api.url);assert.equal(b.state().records.size,2);
}));

test('both server and sending device restart after the first page was committed but the reply was lost',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'platinum-restart-'));
  const registry=['first','second'].map(device=>({account:'test',device,token:random()}));
  const key=randomBytes(32);
  const open=i=>device(join(dir,'client-'+i+'.sqlite'),{...registry[i],key});
  const start=()=>relay(join(dir,'remote.sqlite'),registry);
  let server=await start(),a=open(0);
  const b=open(1);
  try{
    const pending=Array.from({length:10},(_,i)=>['bookmark/'+i,{title:'Test '+i}]);
    a.queueAll(pending);
    await assert.rejects(a.exchange(server.url,{transport:async(...args)=>{
      assert.equal((await fetch(...args)).status,200);
      throw Error('lost receipt');
    }}),/lost receipt/);
    await server.close();a.close();
    server=await start();a=open(0);
    assert.equal(server.count(),8);assert.equal(a.state().pending,10);
    await a.exchange(server.url);await b.exchange(server.url);
    assert.equal(server.count(),10);
    assert.deepEqual(b.state().records,new Map(pending));
    assert.deepEqual(a.state(),b.state());
  }finally{a.close();b.close();await server.close();await rm(dir,{recursive:true,force:true});}
});
test('a different local book name and a lost application acknowledgement never re-upload the note or grade',()=>lab(async({api,restart},a,b)=>{
  const left=await archive(),{manifest,pdfs}=await decodeArchive(await archive(false));
  manifest.library.documents.at(-1).title='Local display title';
  const right=await encodeArchive(manifest,pdfs);
  const selected={notes:true,cards:true},graded=reviewCard(card(),'good',Date.now());
  const rows=await collect({...study,cards:[graded]},left,selected);
  const name=[...rows.keys()].find(k=>k.startsWith('note/'));
  assert.ok(!Object.hasOwn(rows.get(name).data,'title'));
  // Simulate a note written by 0.8 Preview before local titles were excluded.
  rows.get(name).data.title=docTitle;
  a.queueAll(rows);await a.exchange(api.url);await b.exchange(api.url);
  const next=await preview(study,right,b.state(),selected);
  assert.equal((await decodeArchive(next.reader)).manifest.notes[0].title,'Local display title');
  const current=await collect(next.study,next.reader,selected);
  assert.deepEqual(current.get(name),b.state().records.get(name));
  const resumed=restart(1);
  // Local profile committed, renderer crashed before sending "applied".
  resumed.capture(current);
  assert.equal(resumed.queued(),0);
  await resumed.exchange(api.url);await a.exchange(api.url);
  assert.equal(api.count(),2);assert.equal(a.state().conflicts.length,0);
}));
