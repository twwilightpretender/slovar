'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {generateKeyPairSync}=require('node:crypto');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {updates}=require('../runtime/updates.cjs');
const {version}=require('../package.json');
const next=delta=>version.replace(/\d+$/,n=>String(Number(n)+delta));
const {bundle}=require('../sign-client.cjs');
const {backups}=require('../runtime/backups.cjs');
const {windowState}=require('../runtime/session.cjs');

async function work(t){
  const dir=await fs.mkdtemp(join(tmpdir(),'platinum-update-'));
  t.after(()=>fs.rm(dir,{force:true,recursive:true}));
  return dir;
}
async function fixture(t){
  const profile=await work(t),base=join(profile,'original');
  const {publicKey:key,privateKey}=generateKeyPairSync('ed25519');
  await fs.mkdir(base);
  await fs.writeFile(join(base,'index.html'),'<script>local()</script>');
  await fs.writeFile(join(base,'main.js'),'document.body.dataset.ready="1";');
  const releases=v=>bundle(base,v,privateKey);
  const channel=releases(next(1));
  const get=async url=>{
    assert.ok(url.startsWith('https://twwilightpretender.github.io/slovar/desktop/updates/'+version+'/'));
    return url.endsWith('manifest.json')?channel.meta:channel.bytes;
  };
  const create=(at=profile)=>updates(at,version,base,{key,get});
  return {create,base,channel,releases};
}
test('a profile alias accepts a verified update but not links inside the update tree',async t=>{
  const {create,base}=await fixture(t);
  const dir=await work(t),profile=join(dir,'profile'),alias=join(dir,'alias');
  await fs.mkdir(profile);
  await fs.symlink(profile,alias,'junction');
  const first=create(alias);
  assert.equal(await first.boot(),base);
  assert.equal((await first.run()).pending,next(1));
  const folder=join(profile,'Client Updates',version,next(1),'dist');
  const trial=create(alias);
  assert.equal(await trial.boot(),await fs.realpath(folder));
  await trial.acknowledge();
  assert.equal(await create(profile).boot(),await fs.realpath(folder));
  for(const entry of [folder,join(profile,'Client Updates')]){
    const moved=join(dir,'moved');
    await fs.rename(entry,moved);
    await fs.symlink(moved,entry,'junction');
    assert.equal(await create(alias).boot(),base);
    await fs.unlink(entry);
    await fs.rename(moved,entry);
    const restored=create(alias);
    assert.equal(await restored.boot(),base);
    assert.equal((await restored.run()).pending,next(1));
    const retry=create(alias);
    assert.equal(await retry.boot(),await fs.realpath(folder));
    await retry.acknowledge();
  }
});
test('first boot works without a profile and creates it only on demand',async t=>{
  const {create,base}=await fixture(t);
  const profile=join(await work(t),'not-created-yet');
  const engine=create(profile);
  assert.equal(await engine.boot(),base);
  await assert.rejects(fs.stat(profile),{code:'ENOENT'});
  assert.equal((await engine.run()).pending,next(1));
  assert.notEqual(await create(profile).boot(),base);
});
test('signed update downloads on demand and is activated only after renderer startup',async t=>{
  const {create,base,channel,releases}=await fixture(t);
  let u=create();
  assert.equal(await u.boot(),base);
  assert.equal(u.info().auto,false);
  await u.toggle();
  assert.equal((await u.run()).pending,next(1));
  assert.equal(u.info().version,version);
  u=create();
  const client=await u.boot();
  assert.notEqual(client,base);
  assert.equal(u.info().auto,true);
  await u.acknowledge();
  Object.assign(channel,releases(next(2)));
  assert.equal((await u.run()).pending,next(2));
  const trial=create();
  assert.notEqual(await trial.boot(),client);
  // Simulate an interrupted launch before acknowledgment.
  const recovered=create();
  assert.equal(await recovered.boot(),client);
  assert.equal(recovered.info().version,next(1));
  Object.assign(channel,releases(version));
  assert.equal((await recovered.run()).pending,null);
  await fs.writeFile(join(client,'main.js'),'unexpected change');
  assert.equal(await create().boot(),base);
});
test('unsigned, truncated or modified release data never replaces the bundled client',async t=>{
  const {create,base,channel,releases}=await fixture(t);
  const u=create();
  await u.boot();
  channel.meta=Buffer.from(JSON.stringify({...JSON.parse(channel.meta),signature:'wrong'}));
  await assert.rejects(u.run());
  Object.assign(channel,releases(next(1)));
  channel.bytes[0]^=1;
  await assert.rejects(u.run());
  channel.bytes=channel.bytes.subarray(1);
  await assert.rejects(u.run());
  assert.equal(await create().boot(),base);
  assert.equal(u.info().pending,null);
});
test('automatic backups preserve a last good copy, avoid duplicates and rotate only owned files',async t=>{
  const dir=await work(t),copies=backups(dir);
  const snapshot=(n)=>JSON.stringify({format:'platinum-study',version:1,createdAt:Date.now(),cards:[{id:'one',reviews:n}]});
  await copies.latest();
  await fs.writeFile(join(copies.dir,'manual.json'),'mine');
  await copies.save(snapshot(1));
  await copies.save(snapshot(1));
  assert.equal((await fs.readdir(copies.dir)).length,2);
  for(let i=2;i<=5;i++){
    await new Promise(resolve=>setTimeout(resolve,5));
    await copies.save(snapshot(i));
  }
  await assert.rejects(copies.save('invalid'));
  await copies.save(JSON.stringify({format:'platinum-study',version:1,cards:[]}));
  const kept=(await fs.readdir(copies.dir)).filter(n=>n.startsWith('Platinum-')).sort();
  assert.equal(kept.length,2);
  assert.deepEqual(await Promise.all(kept.map(async n=>JSON.parse(await fs.readFile(join(copies.dir,n))).cards[0].reviews)),[4,5]);
  assert.equal(await fs.readFile(join(copies.dir,'manual.json'),'utf8'),'mine');
});
test('workspace clamps saved window to the remaining monitor',async t=>{
  const p=await work(t),screen={getDisplayMatching:()=>({workArea:{x:-100,y:0,width:1024,height:768}})};
  windowState(p,screen).save({getNormalBounds:()=>({x:4000,y:-800,width:1500,height:1000}),isMaximized:()=>true});
  assert.deepEqual(windowState(p,screen).state,{x:-100,y:0,width:1024,height:768,maximized:true});
});
test('a damaged newest snapshot never suppresses repair or evicts the last good study state',async t=>{
  const copies=backups(await work(t));
  const snapshot=n=>JSON.stringify({format:'platinum-study',version:1,cards:[{id:'one',reviews:n}]});
  await copies.save(snapshot(1));
  const good=await copies.latest();
  await new Promise(resolve=>setTimeout(resolve,12));
  await copies.save(snapshot(2));
  const corrupt=join(copies.dir,(await fs.readdir(copies.dir)).sort().at(-1));
  await fs.writeFile(corrupt,snapshot(999));
  assert.equal(await copies.latest(),good);
  assert.deepEqual(await copies.inspect(),{latest:good,valid:1,invalid:1});
  await new Promise(resolve=>setTimeout(resolve,12));
  await Promise.all([copies.save(snapshot(2)),copies.save(snapshot(2))]);
  const checked=await copies.inspect();
  assert.ok(checked.latest>good);
  assert.equal(checked.valid,2);
  assert.equal(checked.invalid,1);
  assert.equal(await fs.readFile(corrupt,'utf8'),snapshot(999));
});
test('streamed client handles arbitrary chunk boundaries, offline retry and interrupted staging',async t=>{
  const {create,base,channel}=await fixture(t);
  const bytes=channel.bytes;
  const engine=create();
  await engine.boot();
  const updatesDir=join(base,'..','Client Updates',version);
  channel.bytes=(async function*(){yield bytes.subarray(0,8);throw Error('offline');})();
  await assert.rejects(engine.run(),/offline/);
  assert.equal(engine.info().busy,false);
  assert.equal((await fs.readdir(updatesDir)).some(x=>x.startsWith('.pending-')),false);
  assert.equal(await create().boot(),base);
  channel.bytes=(async function*(){
    for(let i=0;i<bytes.length;i+=7)yield bytes.subarray(i,i+7);
  })();
  assert.equal((await engine.run()).pending,next(1));
  assert.notEqual(await create().boot(),base);
  assert.deepEqual((await fs.readdir(join(updatesDir,next(1)))).sort(),['dist','manifest.json']);
});
test('a damaged active release can be reinstalled at the same version without losing the auto preference',async t=>{
  const {create,base}=await fixture(t);
  const first=create();await first.boot();await first.toggle();await first.run();
  const second=create(),folder=await second.boot();await second.acknowledge();
  assert.notEqual(folder,base);
  await fs.writeFile(join(folder,'main.js'),'damaged');
  const repair=create();assert.equal(await repair.boot(),base);
  assert.equal(repair.info().auto,true);
  assert.equal((await repair.run()).pending,next(1));
  const recovered=create();
  assert.equal(await recovered.boot(),folder);
  assert.equal(await fs.readFile(join(folder,'main.js'),'utf8'),'document.body.dataset.ready="1";');
});
