'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {backups}=require('../runtime/backups.cjs');

const snapshot=reviews=>JSON.stringify({format:'platinum-study',version:1,cards:[{id:'one',reviews}]});
async function fixture(t){
 const profile=await fs.mkdtemp(join(tmpdir(),'platinum-backups-'));
 t.after(()=>fs.rm(profile,{recursive:true,force:true}));
 const clock=t.mock.timers;
 clock.enable({apis:['Date'],now:Date.UTC(2026,1,25,11)});
 const copies=backups(profile);
 async function saved(){
  const files=(await fs.readdir(copies.dir)).sort();
  return Promise.all(files.map(async name=>JSON.parse(await fs.readFile(join(copies.dir,name))).cards[0].reviews));
 }
 return {profile,clock,copies,saved};
}
test('automatic backups retain the new state across a clock correction and restart',async t=>{
 const {profile,clock,copies,saved}=await fixture(t);
 await copies.save(snapshot(1));
 clock.tick(1000);
 await copies.save(snapshot(2));
 clock.setTime(Date.now()-60000);
 const restarted=backups(profile);
 await restarted.save(snapshot(3));
 assert.deepEqual(await saved(),[2,3]);
 await restarted.save(snapshot(3));
 assert.deepEqual(await saved(),[2,3]);
});
test('same-millisecond saves preserve the latest two distinct automatic backups',async t=>{
 const {copies,saved}=await fixture(t);
 await Promise.all([1,2,3,4,4,5].map(n=>copies.save(snapshot(n))));
 assert.deepEqual(await saved(),[4,5]);
});
test('a same-millisecond repair keeps a damaged file available for investigation',async t=>{
 const {copies,saved}=await fixture(t);
 await copies.save(snapshot(1));
 const [name]=await fs.readdir(copies.dir);
 await fs.writeFile(join(copies.dir,name),snapshot(99));
 await copies.save(snapshot(1));
 assert.deepEqual(await saved(),[99,1]);
 assert.equal((await copies.inspect()).invalid,1);
});
test('a later damaged snapshot cannot hide a duplicate and evict an older good state after a clock correction',async t=>{
 const {profile,clock,copies,saved}=await fixture(t);
 await copies.save(snapshot(1));
 clock.tick(1000);
 await copies.save(snapshot(2));
 const latest=await copies.latest();
 const newest=(await fs.readdir(copies.dir)).sort().at(-1);
 const damaged=newest.replace(String(latest),String(latest+2000));
 await fs.writeFile(join(copies.dir,damaged),snapshot(99),{flag:'wx'});
 const names=(await fs.readdir(copies.dir)).sort();
 clock.setTime(Date.now()-60000);
 const restarted=backups(profile);
 await restarted.save(snapshot(2));
 assert.deepEqual(await saved(),[1,2,99]);
 assert.deepEqual((await fs.readdir(copies.dir)).sort(),names);
 assert.deepEqual(await restarted.inspect(),{latest,valid:2,invalid:1});
});
