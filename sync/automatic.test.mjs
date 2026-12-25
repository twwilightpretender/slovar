import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {pair,password} from './pair-fixture.mjs';
import {session} from './session.mjs';
import {validOrigin} from './device.mjs';
import {collect} from './profile.mjs';
import {total,group} from './groups.mjs';
import {extrasSnapshot,sharedEntries,projectExtras,tutorKey,countsKey} from './extras.mjs';
import {encodeArchive} from '../src/ui/reader-archive-format.ts';
import {automaticSync} from '../src/beta/automatic.js';
import {stageSync,recoverSync} from '../src/core/sync-journal.ts';

const room={room:true},both={room:true,tutor:true};
const auto=(peer,entries=[],selected=both)=>peer.call('automatic',{selected,entries});
const agree=(peer,selected=both)=>peer.call('setAutomatic',{selected});
const applied=(peer,state)=>peer.call('applied',{entries:state.records,cursor:state.cursor});
const name=['room/name','Тихон'];
const clock=()=>new Promise(resolve=>setImmediate(resolve));

test('no background send before consent or after opt-out, no hidden upload of previously queued categories',async t=>{
  const {a,b,stop,start,next}=await pair(t);
  await assert.rejects(auto(a,[name]));
  await assert.rejects(agree(a,{}));await assert.rejects(agree(a,{__bad:true}));
  await agree(a,room);
  await assert.rejects(auto(a,[['card/a',{}]],room));
  await assert.rejects(auto(a,[['room/path',{}]],room));
  await assert.rejects(auto(a,[name],both));
  await stop();
  assert.equal((await auto(a,[name],room)).pending,1);
  await assert.rejects(agree(a,{cards:true}));
  await a.call('lock');await assert.rejects(auto(a,[name],room));
  assert.equal((await a.call('unlock',{password})).automatic.room,true);
  await start();
  assert.equal((await auto(a,[name],room)).pending,0);
  await agree(b);
  const remote=await auto(b);assert.deepEqual(remote.records,[name]);
  await applied(b,remote);
  const missing=await auto(b);
  assert.deepEqual(missing.records,[]);
  assert.deepEqual(missing.suppressed,['room/name']);
  await agree(a,null);await assert.rejects(auto(a,[name],room));
  await a.call('revoke',{id:next.id});
  assert.equal((await auto(b,[name])).revoked,true);
  assert.equal((await b.call('status')).automatic,null);
});
test('recovery requires password to issue, rotates in place, is single-use, preserves encrypted queue, pauses auto',async t=>{
  const {a,b,stop,start,root,port}=await pair(t);
  await agree(a);await stop();
  await auto(a,[name]);
  await assert.rejects(a.call('recoveryCode',{password:'not this password'}));
  const old=await a.call('recoveryCode',{password});
  const code=await a.call('recoveryCode',{password});
  const file=join(root,'first','account.dat');
  const bytes=await readFile(file);
  assert.ok(!bytes.includes(code.slice(4))&&!bytes.includes(password)&&!bytes.includes(name[1]));
  await a.call('lock');
  const next=password+' new';
  await assert.rejects(a.call('recover',{password:next,code:old}));
  await assert.rejects(a.call('recover',{password:'short',code}));
  assert.deepEqual(await readFile(file),bytes);
  const state=await a.call('recover',{password:next,code});
  assert.ok(state.ready&&!state.recovery&&!state.automatic);
  assert.equal((await a.call('summary')).pending,1);
  await a.call('lock');await assert.rejects(a.call('recover',{password,code}));
  await assert.rejects(a.call('unlock',{password}));
  const other=session(join(root,'first'),port,'https://other.invalid');
  await assert.rejects(other.call('unlock',{password:next}));other.close();
  await a.call('unlock',{password:next});await start();
  await a.call('exchange',{entries:[name]});
  assert.deepEqual((await b.call('exchange',{entries:[]})).records,[name]);
});
test('simultaneous chapter completion, counters, friendship and peak converge, distinct cat names require a choice',async t=>{
  const {a,b}=await pair(t);
  for(const p of [a,b])await agree(p);
  const left=(await a.call('status')).id,right=(await b.call('status')).id;
  const change=(id,key,n)=>[['room/peak',String(n)],['room/bond',{points:n,day:'2026-03-01',gestures:key==='a'?1:2}],
    ['tutor/en:sample',{read:[key],passed:[key],last:''}],['tutor/awards',{base:[4,0,1],[id]:[1,1,1]}],['room/name',key]];
  const one=change(left,'a',5),two=change(right,'b',8);
  await auto(a,one);
  const first=await auto(b,two);
  assert.equal(first.conflicts.length,1);
  const choice=first.conflicts[0];
  assert.equal(choice.name,'room/name');
  const result=await b.call('resolve',{op:choice.op,cursor:first.cursor,alternate:true,selected:both});
  assert.equal(result.conflicts.length,0);
  const data=new Map(result.records);
  assert.equal(data.get('room/name'),'b');
  assert.equal(data.get('room/peak'),'8');
  assert.equal(data.get('room/bond').gestures,3);
  assert.deepEqual(data.get('tutor/en:sample').passed,['a','b']);
  assert.deepEqual(total(data.get('tutor/awards')),[6,2,3]);
  const sync=await auto(a,one);await applied(a,sync);
  assert.deepEqual((await auto(a,sync.records)).cursor,sync.cursor);
});
test('course progress follows identical text with different library IDs and no private data crosses',async()=>{
  async function refsOf(text){
    const id=randomUUID();
    const archive=await encodeArchive({format:'slovar-research',version:1,created:new Date().toISOString(),
      library:{active:id,documents:[{id,title:'Private title'}]},sections:[],pdfs:[],notes:[],
      storage:[['reader-text-v1:'+id,text]]},[]);
    const refs=new Map();
    const result=await collect(null,archive,{tutor:true},null,refs);
    assert.equal(result.size,0);
    return {refs,id};
  }
  const left=await refsOf('The hidden library.'),right=await refsOf('The hidden library.');
  const device='a'.repeat(64),state={sessions:12,minutes:60,goal:98,language:'fr',
    courses:[{book:left.id,language:'fr',read:['id1','id2'],passed:['id1'],last:'id2'}],misses:[['fr:eau',1]]};
  const source=new Map([['gkey','private-api-key'],['pd-cat-name','Феликс'],['pd-word-peak-v1','124'],
    [tutorKey,JSON.stringify(state)],[countsKey,JSON.stringify({base:[10,0,0]})]]);
  const snapshot=extrasSnapshot({getItem:k=>source.get(k)??null},both);
  const entries=sharedEntries(snapshot,left.refs,device);
  for(const key of [left.id,'Private title','The hidden library.','private-api-key'])assert.ok(!JSON.stringify([...entries]).includes(key));
  const blank=extrasSnapshot({getItem:()=>null},both),missing=[];
  const target=projectExtras(blank,right.refs,entries,missing);
  assert.deepEqual(missing,[]);
  const actual=JSON.parse(target.get(tutorKey));
  assert.equal(actual.sessions,12);assert.equal(actual.courses[0].book,right.id);
  assert.deepEqual(actual.misses,state.misses);assert.equal(target.get('pd-cat-name'),'Феликс');
  assert.deepEqual(sharedEntries(target,right.refs,'b'.repeat(64)),entries);
  const other=await refsOf('A different edition.');
  const unmatched=projectExtras(blank,other.refs,entries,missing);
  assert.equal(missing.length,1);assert.equal(JSON.parse(unmatched.get(tutorKey)).courses.length,0);
  assert.throws(()=>projectExtras(blank,right.refs,[['room/name','\u0000']],[]));
  assert.throws(()=>projectExtras(blank,right.refs,[['tutor/settings',{goal:101}]],[]));
  assert.throws(()=>projectExtras(blank,right.refs,[['room/design',{unsafe:true}]],[]));
});
test('only explicit HTTPS origins and local loopback are supported',()=>{
  for(const url of ['http://example.org','https://user:pass@host.test','https://host.test/path','http://0.0.0.0:1234','https://host.test?x=1'])assert.ok(!validOrigin(url));
  assert.ok(validOrigin('https://relay.example:4431'));
  assert.ok(validOrigin('http://127.0.0.1:50431'));
  assert.equal(group('tutor/metadata'),undefined);
});
test('auto is single flight, retries on reconnect, applies only in idle menu, stops on conflict and revocation',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const events=new EventTarget(),feedback=[];
  let attempts=0,applied=0,ready=false,first;
  const stop=automaticSync({events,selected:room,capture:async()=>({entries:[name]}),
    exchange:async()=>{
      ++attempts;
      if(attempts===1)return new Promise(resolve=>first=resolve);
      if(attempts===4)return {conflicts:[{}]};
      if(attempts===5)return {offline:true,revoked:true};
      return {conflicts:[]};
    },
    notify:({status})=>feedback.push(status),canApply:()=>ready,
    plan:async()=>({diff:[{}],hasChanges:true,apply:async guard=>{if(guard())applied++;}}),
    cancel:async()=>{},delay:50,period:200});
  const tick=async n=>{t.mock.timers.tick(n);await clock();};
  await tick(50);await tick(5000);
  assert.equal(attempts,1);
  events.dispatchEvent(new Event('online'));
  first({offline:true,retryable:true,pending:1});await clock();
  await tick(50);assert.equal(applied,0);
  ready=true;await tick(200);assert.equal(applied,1);
  await tick(200);await tick(200);
  assert.deepEqual(feedback,['offline','waiting','conflict','revoked']);
  await tick(1000);assert.equal(attempts,5);await stop();
});
test('interruption journal restores both traces and settings and never accepts arbitrary storage keys',()=>{
  const make=()=>{const v=new Map();return {getItem:k=>v.get(k)??null,setItem:(k,x)=>v.set(k,x),removeItem:k=>v.delete(k)};};
  const store=make(),reader=make(),study=k=>['a','b'].includes(k);
  store.setItem('a','1');reader.setItem('pd-cat-name','Old');
  const rows=[[store,'a','1','2'],[store,'b',null,'3'],[reader,'pd-cat-name','Old','New']];
  stageSync(store,reader,study,rows);
  for(const [s,k,,v] of rows)s.setItem(k,v);
  recoverSync(store,reader,study);
  assert.equal(store.getItem('a'),'1');assert.equal(store.getItem('b'),null);assert.equal(reader.getItem('pd-cat-name'),'Old');
  assert.throws(()=>stageSync(store,reader,study,[[reader,'gkey',null,'wrong']]));
  assert.throws(()=>stageSync(store,reader,study,[[store,'a','stale','2']]));
  const plan=stageSync(store,reader,study,rows);
  store.setItem('a','2');plan.commit();recoverSync(store,reader,study);
  assert.equal(store.getItem('a'),'2');
});
