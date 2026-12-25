import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {session} from './session.mjs';
import {relay} from './relay.mjs';
import {verifyServer,restoreServer} from './server-snapshot.mjs';
import {password} from './pair-fixture.mjs';

const options={name:'Study',password};
const card=n=>['card/test',{reviews:n}];
const send=(peer,n)=>peer.call('exchange',{entries:[card(n)]});
async function host(t){
  const root=await mkdtemp(join(tmpdir(),'platinum-local-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  const folder=join(root,'Sync');
  const a=session(folder,port,'',{chooseFolder:async()=>root});
  const b=session(join(root,'guest','Sync'),port);
  t.after(async()=>{await a.close();await b.close();await rm(root,{recursive:true,force:true});});
  const owner=await a.call('host',options);
  assert.ok(owner.hosted&&owner.ready&&owner.canBackup&&!owner.automatic);
  const {code}=await a.call('invite');
  const member=await b.call('enroll',{name:'Laptop',password,code});
  const device=(await a.call('devices')).find(d=>d.id===member.id);
  await a.call('approve',device);await b.call('check');
  return {a,b,port,root,folder,owner};
}
test('local host is explicit, closes on lock, restarts with a password and backs up while running',async t=>{
  const {a,b,root,port,folder}=await host(t);
  await assert.rejects(b.call('backupServer'));
  await assert.rejects(b.call('host',options));
  assert.equal((await send(a,1)).cursor,1);
  const saved=await a.call('backupServer');
  assert.equal(saved.events,1);assert.equal(saved.devices,2);
  assert.equal((await verifyServer(join(root,saved.folder))).events,1);
  const profile=await readFile(join(folder,'account.dat'));
  assert.ok(!profile.includes(password));
  await a.call('lock');
  await assert.rejects(a.call('unlock',{password:password+' wrong'}));
  assert.equal((await b.call('exchange',{entries:[]})).offline,true);
  const other=session(join(root,'other'),port);
  try{
    await other.call('host',options);
    await assert.rejects(a.call('unlock',{password}));
    assert.equal((await a.call('status')).unlocked,false);
  }finally{await other.close();}
  assert.equal((await a.call('unlock',{password})).hosted,true);
  assert.deepEqual((await b.call('exchange',{entries:[]})).records,[card(1)]);
});
test('a stale snapshot or reused sequence stops sync before sending queued grades',async t=>{
  const {a,b,root,port}=await host(t);
  const selected={cards:true};
  await b.call('setAutomatic',{selected});
  await send(b,1);
  const {folder}=await a.call('backupServer');
  await send(b,2);
  await a.call('lock');
  assert.equal((await send(b,3)).pending,1);
  const restored=join(root,'restore');
  await restoreServer(join(root,folder),restored,{keepDevices:true});
  const api=await relay(join(restored,'relay.sqlite'),[],{beta:true,port});
  try{
    const before=api.count();assert.equal(before,1);
    const stale=await b.call('automatic',{selected,entries:[card(3)]});
    assert.ok(stale.historyChanged&&!stale.retryable&&stale.pending===1);
    assert.equal((await b.call('status')).automatic,null);
    assert.equal(api.count(),before);
    assert.equal((await b.call('retry')).historyChanged,true);
    assert.equal(api.count(),before);
  }finally{await api.close();}
  await a.call('unlock',{password});
  assert.equal((await b.call('retry')).pending,0);
  assert.deepEqual((await a.call('exchange',{entries:[]})).records,[card(3)]);
});
test('a new connection requires password and explicit outbox acknowledgement, with a separate archive',async t=>{
  const {a,b,root,owner}=await host(t);
  await a.call('lock');
  await send(b,4);
  const {id}=await b.call('status');
  const consent={id,confirm:true,pending:1,password};
  await assert.rejects(b.call('archive',consent));
  await assert.rejects(b.call('archive',{...consent,keepOffline:true,password:password+' invalid'}));
  const {folder}=await b.call('archive',{...consent,keepOffline:true});
  assert.ok((await stat(join(root,'guest',folder,'queue.sqlite'))).size>0);
  assert.ok((await stat(join(root,'guest',folder,'account.dat'))).size>0);
  assert.ok(!(await b.call('status')).linked);
  await a.call('unlock',{password});
  assert.equal((await a.call('status')).id,owner.id);
  const fresh=await a.call('invite');
  await b.call('enroll',{...options,code:fresh.code});
  await a.call('approve',(await a.call('devices')).find(d=>d.canApprove));await b.call('check');
  assert.equal((await b.call('summary')).pending,0);
});
test('a remote server needs explicitly confirmed HTTPS, without paths or credentials',async t=>{
  const path=await mkdtemp(join(tmpdir(),'platinum-origin-'));
  const seen=[];
  const peer=session(path,50431,'',{confirmOrigin:async url=>{seen.push(url);return false;}});
  t.after(async()=>{await peer.close();await rm(path,{recursive:true,force:true});});
  for(const endpoint of ['http://example.org','https://user:pass@example.org','https://example.org/path','https://example.org']){
    await assert.rejects(peer.call('enroll',{...options,endpoint,code:'PL5-'+'1'.repeat(64)}));
    assert.equal((await peer.call('status')).linked,false);
  }
  assert.deepEqual(seen,['https://example.org']);
});
test('closing a window during unlock cannot leave an invisible host running',async t=>{
  const {a,b}=await host(t);
  await a.call('lock');
  const opening=a.call('unlock',{password});
  const stopped=a.close();
  await assert.rejects(a.call('status'),/Busy/);
  await Promise.all([opening,stopped]);
  assert.equal((await a.call('status')).unlocked,false);
  assert.equal((await b.call('exchange',{entries:[]})).offline,true);
});
test('a different server database cannot be opened with a local owner profile',async t=>{
  const {rename}=await import('node:fs/promises');
  const x=await host(t),y=await host(t);
  await x.a.call('lock');await y.a.call('lock');
  await rename(join(x.folder,'host'),join(x.folder,'old'));
  await rename(join(y.folder,'host'),join(x.folder,'host'));
  await assert.rejects(x.a.call('unlock',{password}));
  assert.equal((await x.a.call('status')).hosted,false);
  await assert.rejects(x.a.call('backupServer'));
});
test('a lost owner reply can be recovered or archived before starting a new server',async t=>{
  const {root,port,a}=await host(t);
  await a.call('lock');
  const c=session(join(root,'spare','Sync'),port);
  const original=globalThis.fetch;
  const drop=async()=>{
    globalThis.fetch=async(...args)=>{await (await original(...args)).json();throw Error('lost');};
    try{await assert.rejects(c.call('host',options),/lost/);}
    finally{globalThis.fetch=original;}
  };
  // The host fixture removes its directory in the first after hook.
  // Close the extra database before that cleanup, including on failure.
  try{
    await drop();
    assert.equal((await c.call('status')).role,'waiting');
    await c.call('lock');await c.call('unlock',{password});
    assert.equal((await c.call('check')).ready,true);
    const {id}=await c.call('status');
    await c.call('archive',{id,password,pending:0,confirm:true});
    await drop();
    await c.call('cancel');
    assert.equal((await c.call('host',options)).ready,true);
  }finally{await c.close();}
});
