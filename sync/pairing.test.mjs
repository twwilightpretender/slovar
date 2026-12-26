import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {session} from './session.mjs';
import {pair,password} from './pair-fixture.mjs';
import {readInvitation,invitationText,tunnelCommand} from './pairing.mjs';

const owner='PL5-'+'a'.repeat(64),code=owner+'-'+'3'.repeat(64);
test('codes work with old guests, with a confirmed HTTPS suggestion, or as text-only owner tickets',()=>{
  const endpoint='https://sync.example.org:8443';
  assert.deepEqual(readInvitation(invitationText(code,endpoint)),{code,endpoint,owner:false});
  assert.equal(invitationText(code,''),code);
  assert.deepEqual(readInvitation(' '+code+'\n'),{code,endpoint:'',owner:false});
  assert.ok(readInvitation(owner).owner);
  assert.throws(()=>invitationText(owner,endpoint));
  assert.equal(readInvitation(owner+'|'+endpoint),null);
  for(const s of ['http://example.org','https://example.org/','https://u@host','https://example.org/a',
    'https://example.org?x','https://example.org#fragment','https://example.org|other','', 'https://'+'a'.repeat(271)])
    assert.equal(readInvitation(code+'|'+s),null);
});
test('tunnel helper only formats SSH from typed host and login, forwarding to loopback',()=>{
  assert.equal(tunnelCommand('me','desk.local',53622),'ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:50431:127.0.0.1:53622 me@desk.local');
  assert.ok(tunnelCommand('user','192.168.10.2',10000,50001));
  for(const s of ['-x','a/b','a b','a@b','a:b','a&b','a\nb','']) {
    assert.equal(tunnelCommand(s,'host',50431),null);
    assert.equal(tunnelCommand('user',s,50431),null);
  }
  for(const n of [0,22,65536,1.5,'50431'])assert.equal(tunnelCommand('me','host',n),null);
});
test('withdrawal removes unused and pending invitations and leaves approved devices intact',async t=>{
  const {a,b,root,port}=await pair(t);
  const c=session(join(root,'third'),port);
  t.after(()=>c.close());
  const joinWith=code=>c.call('enroll',{password,name:'New',code});
  const first=await a.call('invite');
  await assert.rejects(b.call('withdraw',first));
  assert.equal(await a.call('withdraw',first),true);
  await assert.rejects(joinWith(first.code));
  const pending=await a.call('invite');
  const next=await joinWith(pending.code);
  const entry=(await a.call('devices')).find(d=>d.id===next.id);
  assert.ok(entry.canApprove&&entry.ref===pending.ref);
  assert.equal((await c.call('check')).ready,false);
  assert.equal(await a.call('withdraw',pending),true);
  await assert.rejects(a.call('approve',entry));
  await assert.rejects(c.call('check'));
  await c.call('cancel');
  assert.equal((await b.call('devices')).length,2);
});
test('probe uses the configured relay, sends no credentials and never spends an invitation',async t=>{
  const {a,root,port,stop}=await pair(t);
  const peer=session(join(root,'other'),port);
  t.after(()=>peer.close());
  const invitation=await a.call('invite');
  const original=globalThis.fetch;
  try{
    let request;
    globalThis.fetch=(url,options)=>{request={url,options};return original(url,options);};
    assert.equal(await peer.call('probe',{endpoint:'https://example.org'}),'ready');
    assert.equal(request.url,'http://127.0.0.1:'+port+'/v1/status');
    assert.equal(request.options.method,'HEAD');
    assert.equal(request.options.headers,undefined);
    assert.equal(request.options.body,undefined);
    assert.equal(request.options.redirect,'error');
  }finally{globalThis.fetch=original;}
  assert.equal((await peer.call('enroll',{password,name:'Spare',code:invitation.code})).role,'pending');
  await stop();
  assert.equal(await peer.call('probe'),'offline');
  assert.equal(await a.call('withdraw',invitation),false);
  await assert.rejects(a.call('withdraw',invitation));
});
test('manual sync never sends unchecked categories from a previous offline queue',async t=>{
  const {a,b,stop,start}=await pair(t);
  const old=['room/name','Example'],current=['card/one',{reviews:1}];
  await stop();
  await a.call('exchange',{entries:[old],selected:{room:true}});
  await start();
  assert.deepEqual(await a.call('queuedGroups'),['room']);
  assert.deepEqual(await a.call('exchange',{entries:[current],selected:{cards:true}}),{blocked:true});
  assert.equal((await a.call('summary')).pending,1);
  assert.deepEqual((await b.call('exchange',{entries:[]})).records,[]);
  await assert.rejects(a.call('exchange',{entries:[current],selected:{room:true}}));
  const synced=await a.call('exchange',{entries:[current],selected:{cards:true,room:true}});
  assert.equal(synced.pending,0);
  assert.deepEqual(new Map(synced.records),new Map([old,current]));
});
