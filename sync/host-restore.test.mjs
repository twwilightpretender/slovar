import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mkdtemp,rm,readFile,writeFile,rename,stat,readdir,symlink} from 'node:fs/promises';
import {syncBuiltinESMExports} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {session} from './session.mjs';
import {backupServer,verifyServer} from './server-snapshot.mjs';
import {password} from './pair-fixture.mjs';

const options={name:'Study',password};
const card=n=>['card/'+n,{reviews:n}];
const send=(peer,n)=>peer.call('exchange',{entries:[card(n)]});
async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),'platinum-host-restore-'));
  const server=createServer().listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  const folder=join(root,'Sync'),host=join(folder,'host'),queue=join(folder,'queue.sqlite');
  const profile=join(folder,'account.dat'),live=join(host,'relay.sqlite');
  const dialog={prompts:[],confirm:true};
  const ui={
    chooseFolder:async()=>root,
    chooseSnapshot:async()=>dialog.path,
    confirmRestore:async data=>{dialog.prompts.push(data);return dialog.confirm;}
  };
  const peers=[];
  function open(path=folder,p=port,origin=''){
    const peer=session(path,p,origin,ui);peers.push(peer);return peer;
  }
  t.after(async()=>{
    for(const peer of peers)await peer.close();
    await rm(root,{recursive:true,force:true});
  });
  const a=open();
  assert.equal((await a.call('status')).canRestore,false);
  const owner=await a.call('host',options);
  assert.equal(owner.canRestore,false);
  async function member(){
    const b=open(join(root,'second','Sync'));
    const {code}=await a.call('invite');
    await b.call('enroll',{name:'Laptop',password,code});
    await a.call('approve',(await a.call('devices')).find(d=>d.canApprove));
    await b.call('check');
    return b;
  }
  async function snapshot(){
    const saved=await a.call('backupServer');
    dialog.path=join(root,saved.folder);
    return saved;
  }
  return {a,open,member,snapshot,root,folder,host,queue,profile,live,owner,ui,dialog,port};
}
test('locked owner restores in place, keeps the journal and recovery key, revokes old access and can archive',async t=>{
  const {a,open,member,snapshot,root,folder,host,queue,live,owner,dialog}=await fixture(t);
  const b=await member(),invitation=await a.call('invite');
  const code=await a.call('recoveryCode',{password});
  await a.call('setAutomatic',{selected:{cards:true}});
  await send(a,1);
  await send(b,2);
  const saved=await snapshot();
  const fail=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline');});
  try{assert.equal((await send(a,3)).pending,1);}finally{fail.mock.restore();}
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'owner'});
  assert.equal((await a.call('lock')).canRestore,true);
  const journal=await readFile(queue),old=await readFile(live);
  const result=await a.call('restoreServer',{password,sha256:saved.sha256.toUpperCase(),keepDevices:true});
  assert.deepEqual(dialog.prompts,[{events:2,devices:2,sha256:saved.sha256,previous:'healthy'}]);
  assert.match(result.archive,/^host-archive-[a-f0-9]+$/);
  assert.deepEqual(result,{events:2,devices:1,sha256:saved.sha256,archive:result.archive,previous:'healthy'});
  assert.deepEqual(await readFile(queue),journal);
  assert.deepEqual(await readFile(join(folder,result.archive,'relay.sqlite')),old);
  assert.ok((await stat(host)).isDirectory());
  assert.equal((await a.call('status')).unlocked,false);
  assert.equal((await b.call('exchange',{entries:[]})).offline,true);
  const restarted=open();
  const status=await restarted.call('unlock',{password});
  assert.ok(status.hosted&&status.recovery&&!status.canRestore);
  assert.equal(status.automatic,null);assert.equal(status.last,undefined);
  assert.equal((await b.call('exchange',{entries:[]})).revoked,true);
  const outsider=open(join(root,'third','Sync'));
  await assert.rejects(outsider.call('enroll',{...options,code:invitation.code}));
  assert.deepEqual((await restarted.call('devices')).map(d=>d.id),[owner.id]);
  assert.equal((await restarted.call('retry')).pending,0);
  assert.deepEqual((await restarted.call('snapshot')).records,[card(1),card(2),card(3)]);
  const fresh=await restarted.call('backupServer');
  assert.equal((await verifyServer(join(root,fresh.folder))).events,3);
  assert.equal(fresh.devices,1);
  await restarted.call('lock');
  const changed=password+' changed';
  assert.equal((await restarted.call('recover',{code,password:changed})).id,owner.id);
  const archived=await restarted.call('archive',{id:owner.id,password:changed,confirm:true,pending:0});
  assert.deepEqual(await readFile(join(root,archived.folder,result.archive,'relay.sqlite')),old);
  assert.equal((await restarted.call('status')).linked,false);
});
test('refuses older relay history, even before a local pull, then guards the local cursor when host is missing',async t=>{
  const {a,member,snapshot,root,host,dialog,queue,profile}=await fixture(t);
  const b=await member();
  await send(a,1);
  await snapshot();const early=dialog.path;
  await send(b,2);
  await a.call('lock');
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'stale'});
  await a.call('unlock',{password});
  await a.call('exchange',{entries:[]});
  await snapshot();const current=dialog.path;
  await a.call('lock');
  await rename(host,join(root,'lost'));
  const identity=await readFile(profile),journal=await readFile(queue);
  await assert.rejects(a.call('unlock',{password}));
  dialog.path=early;
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'stale'});
  assert.deepEqual(await readFile(profile),identity);
  assert.deepEqual(await readFile(queue),journal);
  assert.equal(dialog.prompts.length,0);
  dialog.path=current;
  const result=await a.call('restoreServer',{password});
  assert.equal(result.previous,'missing');assert.equal(result.archive,null);
  assert.equal((await a.call('unlock',{password})).hosted,true);
  assert.deepEqual((await a.call('exchange',{entries:[]})).records,[card(1),card(2)]);
});
test('authenticates events even with only the account file and a damaged relay',async t=>{
  const {a,snapshot,root,folder,live,host,queue,dialog}=await fixture(t);
  await send(a,1);await snapshot();
  await a.call('lock');
  await rename(queue,join(root,'lost-journal'));
  const good=dialog.path,bad=join(root,'unreadable');
  const db=new DatabaseSync(live);
  try{db.prepare('UPDATE changes SET payload=?').run('A'.repeat(80));}finally{db.close();}
  await backupServer(host,bad);
  const damaged=Buffer.from('bad database'.repeat(100));
  await writeFile(live,damaged);
  dialog.path=bad;
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'invalid'});
  assert.equal(dialog.prompts.length,0);
  dialog.path=good;
  const result=await a.call('restoreServer',{password});
  assert.equal(result.previous,'damaged');
  assert.deepEqual(await readFile(join(folder,result.archive,'relay.sqlite')),damaged);
  await assert.rejects(stat(queue),{code:'ENOENT'});
  assert.ok((await a.call('unlock',{password})).hosted);
  assert.deepEqual((await a.call('exchange',{entries:[]})).records,[card(1)]);
});
test('requires a locked built-in owner on the original endpoint and the right profile, snapshot and queue',async t=>{
  const x=await fixture(t),y=await fixture(t);
  const {a,open,member,snapshot,root,folder,host,queue,dialog,port}=x;
  const b=await member();
  await b.call('lock');await snapshot();await y.snapshot();
  await a.call('lock');await y.a.call('lock');
  assert.deepEqual(await a.call('restoreServer',{password:password+' wrong'}),{error:'password'});
  assert.deepEqual(await b.call('restoreServer',{password}),{error:'owner'});
  assert.deepEqual(await open(folder,port===65535?65534:port+1).call('restoreServer',{password}),{error:'owner'});
  const remote=open(folder,port,'https://example.org');
  assert.equal((await remote.call('status')).canRestore,false);
  assert.deepEqual(await remote.call('restoreServer',{password}),{error:'owner'});
  const original=dialog.path;
  dialog.path=y.dialog.path;
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'owner'});
  dialog.path=original;
  const old=join(root,'real');
  await rename(queue,old);await rename(y.queue,queue);
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'queue'});
  await rename(queue,y.queue);await rename(old,queue);
  await rename(host,old);await rename(y.host,host);
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'owner'});
  await rename(host,y.host);
  await symlink(old,host,process.platform==='win32'?'junction':'dir');
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'storage'});
  assert.equal(dialog.prompts.length,0);
});
test('refuses a history fork even when the last receipt and total event count match',async t=>{
  const {a,snapshot,host,live,root,dialog,queue}=await fixture(t);
  await send(a,1);await send(a,2);await send(a,3);
  await snapshot();await a.call('lock');
  const swap=()=>{
    const db=new DatabaseSync(live);
    try{db.exec('UPDATE changes SET seq=4 WHERE seq=1; UPDATE changes SET seq=1 WHERE seq=2; UPDATE changes SET seq=2 WHERE seq=4');}
    finally{db.close();}
  };
  swap();
  const fork=join(root,'fork');
  assert.equal((await backupServer(host,fork)).events,3);
  swap();
  dialog.path=fork;
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'stale'});
  await rename(queue,join(root,'other-journal'));
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'stale'});
  assert.equal(dialog.prompts.length,0);
});
test('only a pinned, confirmed snapshot can be committed and cancellation leaves the owner and server untouched',async t=>{
  const {a,snapshot,profile,root,live,folder,dialog,ui}=await fixture(t);
  const first=await snapshot(),early=dialog.path;
  await send(a,1);await snapshot();
  const good=dialog.path;
  await a.call('lock');
  const account=await readFile(profile),relay=await readFile(live),files=await readdir(folder);
  assert.deepEqual(await a.call('restoreServer',{password,sha256:first.sha256}),{error:'invalid'});
  assert.equal(dialog.prompts.length,0);
  dialog.path=null;
  assert.equal(await a.call('restoreServer',{password,path:good}),null);
  dialog.path=good;dialog.confirm=false;
  assert.equal(await a.call('restoreServer',{password}),null);
  const approved=join(root,'approved');
  ui.confirmRestore=async()=>{await rename(good,approved);await rename(early,good);return true;};
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'invalid'});
  dialog.path=approved;
  let closed;
  ui.confirmRestore=async()=>{closed=a.close();return true;};
  assert.deepEqual(await a.call('restoreServer',{password}),{error:'storage'});
  await closed;
  assert.deepEqual(await readFile(profile),account);
  assert.deepEqual(await readFile(live),relay);
  assert.deepEqual(await readdir(folder),files);
  assert.equal((await a.call('status')).unlocked,false);
});
test('rechecks committed WAL pages after confirmation and preserves newer changes',async t=>{
  const {a,snapshot,ui,live,profile}=await fixture(t);
  await send(a,1);await snapshot();await a.call('lock');
  const account=await readFile(profile);
  let writer;
  ui.confirmRestore=async()=>{
    writer=new DatabaseSync(live);
    writer.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
    writer.prepare('UPDATE changes SET device=?').run('a'.repeat(64));
    assert.ok((await stat(live+'-wal')).size>0);
    return true;
  };
  try{
    assert.deepEqual(await a.call('restoreServer',{password}),{error:'stale'});
    assert.deepEqual(await readFile(profile),account);
  }finally{writer?.close();}
});
test('a failed switch rolls back both account and database, and a later database loss cannot reactivate an archive',async t=>{
  const {a,snapshot,host,root,folder,profile,live}=await fixture(t);
  await send(a,1);await snapshot();await a.call('lock');
  const account=await readFile(profile),db=await readFile(live),files=await readdir(folder);
  const move=fs.renameSync;
  const mock=t.mock.method(fs,'renameSync',(from,to)=>{
    if(to===host&&from.startsWith(join(folder,'host-stage-')))throw Error('locked');
    return move(from,to);
  });
  syncBuiltinESMExports();
  try{assert.deepEqual(await a.call('restoreServer',{password}),{error:'storage'});}
  finally{mock.mock.restore();syncBuiltinESMExports();}
  assert.deepEqual(await readFile(profile),account);
  assert.deepEqual(await readFile(live),db);
  assert.deepEqual(await readdir(folder),files);
  const saved=await a.call('restoreServer',{password});
  await rename(host,join(root,'lost'));
  await assert.rejects(a.call('unlock',{password}));
  await assert.rejects(stat(host),{code:'ENOENT'});
  assert.ok((await stat(join(folder,saved.archive))).isDirectory());
});
test('unlock recovers the original server after an interrupted switch without initializing a new one',async t=>{
  const {a,member,open,snapshot,host,folder}=await fixture(t);
  await member();await send(a,1);await snapshot();await a.call('lock');
  // Simulate process death at the one boundary between the two renames.
  const move=fs.renameSync;
  const mock=t.mock.method(fs,'renameSync',(from,to)=>{
    if(to===host)throw Error('interrupted');
    return move(from,to);
  });
  syncBuiltinESMExports();
  try{assert.deepEqual(await a.call('restoreServer',{password}),{error:'storage'});}
  finally{mock.mock.restore();syncBuiltinESMExports();}
  await assert.rejects(stat(host),{code:'ENOENT'});
  const files=await readdir(folder);
  const archive=join(folder,files.find(f=>f.startsWith('host-archive-')));
  const stage=join(folder,files.find(f=>f.startsWith('host-stage-')));
  assert.ok((await stat(archive)).isDirectory());
  const restarted=open();
  assert.ok((await restarted.call('unlock',{password})).hosted);
  assert.equal((await restarted.call('devices')).length,2);
  assert.deepEqual((await restarted.call('snapshot')).records,[card(1)]);
  assert.ok((await stat(join(stage,'relay.sqlite'))).isFile());
  await assert.rejects(stat(archive),{code:'ENOENT'});
});
