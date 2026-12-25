import test from 'node:test';
import assert from 'node:assert/strict';
import {journal} from './sync-model.mjs';
const note={object:'note1',op:'p1',kind:'put',base:0,value:'text1'};

test('lost acknowledgement, restart, retry and id reuse',()=>{
  const log=journal(),first=log.connect('laptop');
  const ack=first.push(note);
  const retry=log.connect('laptop');
  assert.deepEqual(retry.push(note),ack);
  assert.throws(()=>retry.push({...note,value:'other'}),/reused/);
  const delta=retry.pull(0);
  assert.equal(delta.rows.length,1);
  delta.rows[0].value='overwrite';
  assert.equal(retry.pull(0).rows[0].value,note.value);
  assert.deepEqual(retry.pull(1).rows,[]);
});
test('two offline edits retain both variants and advance one head',()=>{
  const log=journal(),left=log.connect('a'),right=log.connect('b');
  const parent=left.push(note).token;
  const change={...note,op:'p2',parent,base:1,value:'left'};
  assert.equal(left.push(change).revision,2);
  assert.equal(right.push({...change,value:'right'}).conflict,true);
  assert.deepEqual(left.pull(1).rows.map(r=>[r.conflict,r.value]),[[false,'left'],[true,'right']]);
});
test('deletion survives compaction and an old offline client',()=>{
  const log=journal(),a=log.connect('a'),b=log.connect('b');
  const parent=a.push(note).token;
  const deletion=a.push({object:'note1',op:'p2',kind:'remove',parent,base:1});
  log.compact();
  assert.ok(b.push({...note,parent,base:1}).conflict);
  const state=b.pull(1);
  assert.ok(state.snapshot);
  assert.deepEqual(state.rows.map(r=>[r.kind,r.conflict]),[['remove',false],['put',true]]);
  assert.ok(b.push({...note,op:'p3',parent:deletion.token,base:2}).conflict);
  assert.equal(a.push(note).cursor,1);
});
test('concurrent grades for one step only advance it once, reverse remains independent',()=>{
  const log=journal(),a=log.connect('win'),b=log.connect('mac');
  const grade={op:'g1',object:'card1/forward',base:0,kind:'grade',value:'good'};
  a.push(grade);
  const other=b.push({...grade,value:'again'});
  b.push({...grade,value:'again'});
  // A second offline answer on the losing branch has revision 1 as well.
  // A bare integer comparison would silently apply it to the wrong history.
  assert.ok(b.push({...grade,op:'g3',base:1,parent:other.token}).conflict);
  b.push({...grade,op:'g2',object:'card1/reverse'});
  const data=a.pull(0);
  assert.deepEqual(data.rows.filter(r=>!r.conflict).map(r=>r.revision),[1,1]);
  assert.equal(data.rows.filter(r=>r.conflict).length,2);
});
test('scope, revoked device, malformed cursors, and unrelated accounts',()=>{
  const a=journal().connect('d'),b=journal().connect('d');
  a.push(note);
  assert.equal(b.pull(0).rows.length,0);
  assert.throws(()=>b.pull(1),/cursor/);
  assert.throws(()=>b.push({...note,base:-1}),/invalid/);
  a.revoke();
  assert.throws(()=>a.push(note),/revoked/);
  assert.throws(()=>a.pull(0),/revoked/);
  assert.equal(b.push(note).cursor,1);
});
