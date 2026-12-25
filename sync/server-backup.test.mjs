import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,mkdir,readdir,rm,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {relay} from './relay.mjs';
import {session} from './session.mjs';
import {password} from './pair-fixture.mjs';

const script=name=>fileURLToPath(new URL(name,import.meta.url));
const run=(...args)=>promisify(execFile)(process.execPath,[script('server-backup.mjs'),...args]);
async function root(t){
  const dir=await mkdtemp(join(tmpdir(),'platinum-server-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}

test('online WAL snapshot, pending invite removal, empty restore, member opt-in and live clients',async t=>{
  const dir=await root(t),data=join(dir,'live'),snap=join(dir,'backup');
  await mkdir(data,{mode:0o700});
  let api=await relay(join(data,'relay.sqlite'),[],{beta:true});
  const port=Number(new URL(api.url).port);
  const a=session(join(dir,'a'),port),b=session(join(dir,'b'),port);
  try{
    await a.call('enroll',{password,name:'Private owner',code:'PL5-'+api.bootstrap().secret});
    const invite=await a.call('invite');
    await b.call('enroll',{password,name:'Private guest',code:invite.code});
    await a.call('approve',(await a.call('devices')).find(d=>d.role==='pending'));
    assert.ok((await b.call('check')).ready);
    const pending=session(join(dir,'pending'),port);
    try{
      const ticket=await a.call('invite');
      const waiting=await pending.call('enroll',{password,name:'Waiting guest',code:ticket.code});
      assert.equal(waiting.role,'pending');
    }finally{pending.close();}
    await a.call('invite');
    const entries=[['room/name','Personal cat']];
    const first=await a.call('exchange',{entries});
    assert.equal(first.cursor,1);
    assert.ok((await stat(join(data,'relay.sqlite-wal'))).size>0);
    const {stdout}=await run('backup',data,snap);
    assert.match(stdout,/events=1 · devices=2/);
    assert.ok(!/Private|Personal|PL5-|PL9-/.test(stdout));
    assert.equal((await run('verify',snap)).stdout,stdout);
    assert.deepEqual((await readdir(snap)).sort(),['manifest.json','snapshot.sqlite']);
    const db=new DatabaseSync(join(snap,'snapshot.sqlite'),{readOnly:true});
    try{
      assert.equal(db.prepare('SELECT count(*) n FROM tickets').get().n,0);
      assert.equal(db.prepare('SELECT count(*) n FROM members WHERE wrapped IS NOT NULL OR ticket IS NOT NULL').get().n,0);
    }finally{db.close();}
    assert.ok(!(await readFile(join(snap,'snapshot.sqlite'))).includes('Personal cat'));
    await assert.rejects(run('backup',data,snap));
    await assert.rejects(run('restore',snap,data));
    assert.equal(api.count(),1);
    assert.equal((await a.call('devices')).length,3);
    const closed=join(dir,'private');
    await mkdir(closed,{mode:0o700});
    assert.match((await run('restore',snap,closed)).stdout,/events=1 · devices=1/);
    await assert.rejects(run('restore',snap,closed));
    const restored=join(dir,'shared');
    assert.match((await run('restore',snap,restored,'--keep-devices')).stdout,/devices=2/);
    await api.close();api=null;
    api=await relay(join(restored,'relay.sqlite'),[],{beta:true,port});
    assert.ok(api.bootstrap()===undefined);
    assert.deepEqual((await b.call('exchange',{entries:[]})).records,entries);
    assert.equal((await a.call('exchange',{entries})).cursor,1);
    await api.close();api=null;
    api=await relay(join(closed,'relay.sqlite'),[],{beta:true,port});
    assert.ok(api.bootstrap()===undefined);
    assert.equal((await a.call('devices')).length,1);
    assert.ok((await b.call('exchange',{entries:[]})).revoked);
    const meta=join(snap,'manifest.json');
    const oldMeta=await readFile(meta,'utf8');
    await writeFile(meta,JSON.stringify({...JSON.parse(oldMeta),events:0}));
    await assert.rejects(run('verify',snap));
    await writeFile(meta,oldMeta);
    const before=await readFile(join(snap,'snapshot.sqlite'));
    before[before.length-1]^=1;
    await writeFile(join(snap,'snapshot.sqlite'),before);
    await assert.rejects(run('verify',snap));
    const failed=join(dir,'failed');
    await assert.rejects(run('restore',snap,failed));
    await assert.rejects(stat(failed),{code:'ENOENT'});
  }finally{a.close();b.close();await api?.close();}
});

test('server starts on loopback, can hide owner code and never overwrites a file or opens a snapshot',{timeout:25000},async t=>{
  const dir=await root(t);
  const probe=createServer();
  probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const folder=join(dir,'private'),ticket=join(dir,'owner.txt');
  const opts={timeout:10000,env:{...process.env,PLATINUM_BETA_PORT:String(port),PLATINUM_OWNER_FILE:ticket}};
  const args=[script('server.mjs'),folder];
  const proc=spawn(process.execPath,args,opts);
  let output='';
  try{
    const closed=once(proc,'exit');
    for await(const part of proc.stdout){
      output+=part;
      if(output.includes('Owner code saved'))break;
    }
    proc.kill('SIGTERM');await closed;
    assert.ok(output.includes('http://127.0.0.1:'+port)&&!output.includes('PL5-'));
    const bytes=await readFile(ticket);
    assert.ok(/^PL5-[a-f0-9]{64}\n$/.test(bytes.toString()));
    if(process.platform!=='win32')assert.equal((await stat(ticket)).mode&0o077,0);
    await assert.rejects(promisify(execFile)(process.execPath,args,opts));
    assert.ok((await readFile(ticket)).equals(bytes));
    const trap=join(dir,'snapshot');
    await mkdir(trap,{mode:0o700});
    await writeFile(join(trap,'snapshot.sqlite'),'incomplete');
    await assert.rejects(promisify(execFile)(process.execPath,[script('server.mjs'),trap],opts));
    assert.deepEqual(await readdir(trap),['snapshot.sqlite']);
  }finally{if(!proc.killed)proc.kill();}
});
