import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {relay} from './relay.mjs';
import {session} from './session.mjs';
import {randomToken} from './members.mjs';

const password='private beta fixture 5';
async function pair(t){
  const root=await mkdtemp(join(tmpdir(),'platinum-beta-'));
  const server=join(root,'server');
  let stamp=Date.now();
  const api=await relay(server,[],{beta:true,now:()=>stamp});
  const port=Number(new URL(api.url).port);
  const a=session(join(root,'first'),port),b=session(join(root,'second'),port);
  let live=api;
  t.after(async()=>{a.close();b.close();await live?.close();await rm(root,{recursive:true,force:true});});
  const ticket=api.bootstrap();
  const status=await a.call('enroll',{password,name:'First',code:'PL5-'+ticket.secret});
  assert.equal(status.role,'owner');assert.equal(api.bootstrap(),undefined);
  const invite=await a.call('invite');
  const next=await b.call('enroll',{password,name:'Second',code:invite.code});
  assert.equal(next.ready,false);assert.equal(next.role,'pending');
  await assert.rejects(b.call('exchange',{entries:[]}));
  const request=(await a.call('devices')).find(d=>d.role==='pending');
  assert.equal(request.code,next.code);
  await assert.rejects(a.call('approve',{id:request.id,code:'wrong'}));
  await a.call('approve',request);
  assert.equal((await b.call('check')).ready,true);
  await assert.rejects(b.call('revoke',{id:status.id}));
  return {a,b,root,next,invite,port,
    advance(){stamp+=600001;},
    stop:async()=>{await live.close();live=null;},
    start:async()=>{live=await relay(server,[],{beta:true,port,now:()=>stamp});assert.equal(live.bootstrap(),undefined);}};
}
const entry=['note/abc',{word:'Test-private-word-427',comment:'note in the margin'}];
const exchange=(who,...entries)=>who.call('exchange',{entries});
test('one-use private invitation, confirmed device, QR expiry, revoke persists across server restart',async t=>{
  const {a,b,next,root,port,invite,advance,stop,start}=await pair(t);
  const c=session(join(root,'third'),port);t.after(()=>c.close());
  await assert.rejects(c.call('enroll',{password,name:'new',code:invite.code}));
  const late=await a.call('invite');advance();
  await assert.rejects(c.call('enroll',{password,name:'new',code:late.code}));
  await exchange(a,entry);assert.deepEqual((await exchange(b)).records,[entry]);
  await a.call('revoke',{id:next.id});await stop();await start();
  assert.equal((await exchange(b,['note/test',1])).revoked,true);
  assert.equal((await a.call('devices')).length,1);
  assert.equal((await exchange(a,entry)).cursor,1);
  for(const name of await readdir(root,{recursive:true})){
    if(!name.includes('.')&&!name.startsWith('server'))continue;
    const bytes=await readFile(join(root,name));
    for(const text of [password,entry[1].word,invite.code.slice(-64)])assert.ok(!bytes.includes(text));
  }
});
test('local vault, offline restart, cursor, stale preview and user decision between competing edits',async t=>{
  const {a,b,stop,start}=await pair(t);
  let snap=await exchange(a,entry);
  assert.equal(snap.cursor,1);
  snap=await exchange(b);await b.call('applied',{cursor:snap.cursor,entries:[entry]});
  await stop();
  const second=[entry[0],{comment:'offline B'}],first=[entry[0],{comment:'offline A'}];
  assert.equal((await exchange(b,second)).pending,1);
  assert.equal((await exchange(a,first)).pending,1);
  await b.call('lock');await assert.rejects(b.call('unlock',{password:password+'!'}));
  await b.call('unlock',{password});
  assert.equal((await b.call('snapshot')).pending,1);
  await start();
  await exchange(a,first);
  snap=await exchange(b,second);
  assert.equal(snap.conflicts.length,1);
  await assert.rejects(b.call('resolve',{cursor:1,op:snap.conflicts[0].op,alternate:true}));
  snap=await b.call('resolve',{cursor:snap.cursor,op:snap.conflicts[0].op,alternate:true});
  assert.equal(snap.conflicts.length,0);
  assert.deepEqual((await exchange(a,first)).records,[second]);
  // Closing a preview without applying it cannot silently revert the other device.
  assert.deepEqual((await exchange(a,first)).records,[second]);
  assert.equal((await exchange(a,first)).cursor,snap.cursor);
  const third=[entry[0],{comment:'revision before applying preview'}];
  assert.equal((await exchange(a,third)).conflicts.length,1);
});
test('an unprovisioned bearer cannot pull data or provision a guest',async t=>{
  const api=await relay(':memory:',[],{beta:true});
  t.after(()=>api.close());
  for(const route of ['pull','devices','invite','approve','revoke']){
    const res=await fetch(api.url+'/v1/'+route,{method:'POST',headers:{authorization:'Bearer '+randomToken(),'content-type':'application/json'},body:'{}'});
    assert.equal(res.status,403);
  }
});
test('concurrent word marks converge and applying a local union survives a restart',async t=>{
  const {a,b}=await pair(t);
  const known=words=>['known/en',words];
  await exchange(a,known(['fox']));
  const united=await exchange(b,known(['bear']));
  assert.deepEqual(united.records,[known(['bear','fox'])]);
  assert.equal(united.conflicts.length,0);
  assert.deepEqual((await exchange(a,known(['fox']))).records,united.records);
  const extra=known(['bear','fox','hare']);
  await b.call('applied',{cursor:united.cursor,entries:[extra]});
  await b.call('lock');await b.call('unlock',{password});
  assert.equal((await b.call('snapshot')).pending,1);
  await exchange(b,extra);
  assert.deepEqual((await exchange(a,known(['fox']))).records,[extra]);
});
test('choosing the local copy does not cause a spurious conflict on the very next review',async t=>{
  const {a,b}=await pair(t);
  const card=n=>['card/test',{reviews:n}];
  await exchange(a,card(1));
  let preview=await exchange(b,card(2));
  assert.equal(preview.conflicts.length,1);
  preview=await b.call('resolve',{cursor:preview.cursor,op:preview.conflicts[0].op,alternate:true});
  assert.deepEqual(preview.records,[card(2)]);
  const next=await exchange(b,card(3));
  assert.equal(next.conflicts.length,0);
  assert.deepEqual((await exchange(a,card(1))).records,[card(3)]);
  const resume=['resume',{fingerprint:'test',i:0}];
  await exchange(a,resume);
  assert.equal((await exchange(b,resume)).conflicts.length,0);
});
test('a different shelf timestamp at the same place is not a reading conflict',async t=>{
  const {a,b}=await pair(t);
  const position=(n,updated)=>['position/book',{i:0,view:{wordOffset:n},shelf:{progress:0,updated}}];
  await exchange(a,position(5,1));
  assert.equal((await exchange(b,position(5,2))).conflicts.length,0);
  assert.equal((await exchange(a,position(9,3))).conflicts.length,0);
  const change=await exchange(b,position(11,4));
  assert.equal(change.conflicts.length,1);
});

test('outbox retry after offline restart only uploads the queue and leaves a concurrent edit for manual choice',async t=>{
  const {a,b,stop,start}=await pair(t);
  const card=n=>['card/test',{reviews:n}];
  await exchange(a,card(2));
  const baseline=await exchange(b);
  await b.call('applied',{cursor:baseline.cursor,entries:[card(2)]});
  await stop();
  const failure=await exchange(b,card(3));
  assert.equal(failure.retryable,true);
  assert.equal(failure.pending,1);
  await b.call('lock');
  await assert.rejects(b.call('retry'));
  await start();
  await exchange(a,card(4));
  await b.call('unlock',{password});
  assert.equal((await b.call('snapshot')).pending,1);
  await assert.rejects(b.call('retry',{entries:[card(5)]}));
  const request=b.call('retry');
  await assert.rejects(b.call('retry'),/Busy/);
  assert.deepEqual(await request,{pending:0,conflicts:1});
  await assert.rejects(b.call('retry'));
  await stop();
  assert.deepEqual(await b.call('summary'),{pending:0,conflicts:1});
  assert.deepEqual(await b.call('previewConflicts'),[{name:'card/test',first:card(4)[1],second:card(3)[1]}]);
  await start();
  const preview=await b.call('snapshot');
  assert.equal(preview.cursor,3);
  assert.deepEqual(preview.records,[card(4)]);
  assert.deepEqual(preview.conflicts[0].value,card(3)[1]);
  assert.equal((await exchange(b,card(3))).cursor,3);
  const chosen=await b.call('resolve',{cursor:preview.cursor,op:preview.conflicts[0].op,alternate:true});
  assert.deepEqual(chosen.records,[card(3)]);
  assert.deepEqual((await exchange(a,card(4))).records,[card(3)]);
});
test('stopping an in-flight retry keeps the encrypted queue and a revoked device cannot retry automatically',async t=>{
  const {createServer}=await import('node:http');
  const {once}=await import('node:events');
  const {a,b,stop,start,next,port}=await pair(t);
  await stop();
  await exchange(b,entry);
  const stalled=createServer();
  stalled.listen(port,'127.0.0.1');
  await once(stalled,'listening');
  try{
    const received=once(stalled,'request',{signal:AbortSignal.timeout(3000)});
    const request=b.call('retry');
    await received;
    await b.call('stopRetry');
    assert.deepEqual(await request,{stopped:true});
    assert.equal((await b.call('snapshot')).pending,1);
  }finally{
    stalled.closeAllConnections();
    await new Promise(resolve=>stalled.close(resolve));
  }
  await start();
  await a.call('revoke',{id:next.id});
  assert.deepEqual(await b.call('retry'),{offline:true,revoked:true,retryable:false,pending:1});
});
test('outbox retry runs once on reconnect, suppresses overlap and cancels pending timers on stop or page exit',async t=>{
  const {retryOutbox}=await import('../src/beta/retry.js');
  const target=new EventTarget();
  const wake=()=>target.dispatchEvent(new Event('online'));
  t.mock.timers.enable({apis:['setTimeout']});
  let calls=0,finished=0,release;
  const call=async action=>{
    assert.equal(action,'retry');
    calls++;
    return new Promise(resolve=>release=resolve);
  };
  const finish=()=>finished++;
  const stop=retryOutbox(call,finish,target);
  t.mock.timers.tick(4999);
  assert.equal(calls,0);
  wake();wake();t.mock.timers.tick(60000);
  assert.equal(calls,1);
  release({pending:1,retryable:true});await new Promise(setImmediate);
  t.mock.timers.tick(9999);assert.equal(calls,1);
  t.mock.timers.tick(1);assert.equal(calls,2);
  release({pending:0});await new Promise(setImmediate);
  wake();t.mock.timers.tick(60000);await stop();
  assert.equal(calls,2);
  assert.equal(finished,1);
  const cancel=retryOutbox(call,finish,target);
  await cancel();wake();t.mock.timers.tick(60000);
  retryOutbox(call,finish,target);
  target.dispatchEvent(new Event('pagehide'));
  wake();t.mock.timers.tick(60000);
  assert.equal(calls,2);
});
test('automatic outbox retry is bounded even when the network keeps flapping',async t=>{
  const {retryOutbox}=await import('../src/beta/retry.js');
  const target=new EventTarget();
  t.mock.timers.enable({apis:['setTimeout']});
  let calls=0,finished=0;
  retryOutbox(async()=>{calls++;return {offline:true,pending:1,retryable:true};},()=>finished++,target);
  for(let i=0;i<15;i++){
    target.dispatchEvent(new Event('online'));
    await new Promise(setImmediate);
  }
  t.mock.timers.tick(60000);
  assert.equal(calls,10);
  assert.equal(finished,1);
});
