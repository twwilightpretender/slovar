'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {health}=require('../runtime/health.cjs');
function fixture(t){
  const path=fs.mkdtempSync(join(require('node:os').tmpdir(),'platinum-health-'));
  t.after(()=>fs.rmSync(path,{recursive:true,force:true}));
  return ()=>health(path);
}
test('hurried startup, interrupted work and normal quit have distinct recovery paths',t=>{
  const start=fixture(t);
  const a=start();
  assert.equal(a.interrupted,false);
  const b=start();
  assert.equal(b.safe,true);
  b.ready();
  const c=start();
  assert.ok(c.interrupted&&!c.safe);
  assert.equal(c.retry('oom'),true);
  c.ready();
  assert.equal(c.retry('crashed'),false);
  c.finish();
  assert.equal(start().interrupted,false);
});
test('report drops free-form text, paths and unexpected renderer fields',t=>{
  const run=fixture(t)();
  run.record('secret');run.record('dictionary');run.record('__proto__');
  const data=run.report('1','2',[{name:'secret',memory:{workingSetSize:4096},path:'/secret'}]);
  assert.equal(data.memoryMiB,4);
  assert.equal(data.events.dictionary,1);
  assert.ok(!JSON.stringify(data).includes('secret'));
});
