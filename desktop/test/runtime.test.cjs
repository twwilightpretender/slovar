'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join,basename}=require('node:path');
const {fileURLToPath}=require('node:url');
const {library}=require('../runtime/library.cjs');
const {isMain,route,home,staticPath}=require('../runtime/protocol.cjs');
const {savePdf}=require('../runtime/save.cjs');

async function fixture(t){
  const dir=await fs.mkdtemp(join(tmpdir(),'platinum-test-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const folder=join(dir,'Bücher и книги');
  await fs.mkdir(folder);
  return {dir,folder,api:library(dir)};
}

test('reads only selected dictionary ranges and renews grants on restart',async t=>{
  const {dir,folder,api}=await fixture(t);
  const sub=join(folder,'français');await fs.mkdir(sub);
  for(const name of ['X.mdx','X.mdd','style.css','profile.json','book.pdf','data.txt','.secret.gls'])
    await fs.writeFile(join(sub,name),'0123456789');
  await fs.writeFile(join(folder,'Slovar names.json'),'{}');
  const first=await api.select(folder);
  assert.deepEqual(first.files.map(f=>f.path).sort(),['Slovar names.json','français/X.mdd','français/X.mdx','français/style.css']);
  assert.ok(!JSON.stringify(first).includes(dir));
  const {token}=first.files.find(f=>f.name==='X.mdx');
  assert.equal(await (await api.read(token,'3','7')).text(),'3456');
  assert.equal(await (await api.read(token,'10','10')).text(),'');
  for(const [a,b] of [['-1','1'],['','5'],['0',null],['0','11'],['8','7'],['2.0','3'],['0','Infinity']])
    assert.equal((await api.read(token,a,b)).status,416);
  const restarted=library(dir);
  const resumed=await restarted.resume();
  assert.equal(resumed.files.length,4);
  assert.equal((await restarted.read(token,'0','1')).status,404);
  await restarted.forget();
  assert.equal(await restarted.resume(),null);
  assert.equal((await restarted.read(resumed.files[0].token,'0','1')).status,404);
  assert.equal(await fs.readFile(join(sub,'X.mdx'),'utf8'),'0123456789');
});

test('rejects renamed or switched volumes, changed files and symlink substitutions',async t=>{
  const {dir,folder,api}=await fixture(t);
  const dict=join(folder,'A.dsl.dz');
  await fs.writeFile(dict,'123');
  if(process.platform!=='win32')await fs.symlink(dict,join(folder,'linked.dsl'));
  const info=await api.select(folder);
  assert.equal(info.files.length,1);
  await fs.writeFile(dict,'replacement');
  assert.equal((await api.read(info.files[0].token,'0','3')).status,409);
  const moved=join(dir,'moved');
  await fs.rename(folder,moved);
  await assert.rejects(api.resume());
  await fs.mkdir(folder);
  await fs.writeFile(dict,'123');
  await assert.rejects(api.resume());
  assert.equal((await api.select(moved)).files.length,1);
  if(process.platform!=='win32'){
    const original=join(moved,'A.dsl.dz');
    const {token}=(await api.resume()).files[0];
    await fs.rename(original,join(dir,'replaced'));
    await fs.symlink(dict,original);
    assert.equal((await api.read(token,'0','3')).status,409);
  }
});

test('reads a small range above the 4 GiB boundary without loading the dictionary',async t=>{
  const {folder,api}=await fixture(t);
  const offset=2**32+32768;
  const file=await fs.open(join(folder,'large.mdx'),'wx');
  try{await file.write(Buffer.from('end'),0,3,offset);}finally{await file.close();}
  const [grant]=(await api.select(folder)).files;
  assert.equal(grant.size,offset+3);
  assert.equal(await (await api.read(grant.token,String(offset),String(grant.size))).text(),'end');
});

test('books require single-use complete reads and supported extensions',async t=>{
  const {dir,api}=await fixture(t);
  const file=join(dir,'История été.EPUB');
  await fs.writeFile(file,'test');
  const {token}=await api.book(file);
  assert.equal((await api.read(token,'1','4')).status,416);
  assert.equal(await (await api.read(token,'0','4')).text(),'test');
  assert.equal((await api.read(token,'0','4')).status,404);
  await assert.rejects(api.book(join(dir,'random.exe')));
  await fs.truncate(file,100*1024*1024+1);
  await assert.rejects(api.book(file));
});

test('isolated origin rejects traversal, credentials, other sites and service worker',async t=>{
  const {dir,api}=await fixture(t);
  await fs.writeFile(join(dir,'index.html'),'<script>local()</script>');
  const handler=route(dir,api,async url=>new Response(await fs.readFile(fileURLToPath(url))));
  assert.ok(isMain(home)&&isMain(home+'index.html'));
  for(const url of ['https://outside.invalid/','https://user@platinum.invalid/','https://platinum.invalid:8888/','http://platinum.invalid/']){
    assert.ok(!isMain(url));
    assert.equal((await handler(new Request(url.replace('user@',''),{method:'POST'}))).status,403);
  }
  for(const pathname of ['/%2e%2e%2fother','/C:%5CWindows','/..%5cother','/.private','//outside'])assert.equal(staticPath(dir,pathname),undefined);
  assert.equal((await handler(new Request('https://outside.invalid/'))).status,403);
  assert.equal((await handler(new Request(home+'sw.js'))).status,404);
  const page=await handler(new Request(home));
  const csp=page.headers.get('Content-Security-Policy');
  assert.match(csp,/script-src 'self' 'sha256-/);
  assert.doesNotMatch(csp,/'unsafe-eval'/);
  assert.match(csp,/frame-ancestors 'none'/);
});

test('native PDF save enforces a fresh destination even if a dialog permits replacement',async t=>{
  const {dir}=await fixture(t);
  const original=join(dir,'original.pdf');
  await fs.writeFile(original,'untouched');
  let file=original;
  const panel={showSaveDialog:async(_w,{defaultPath})=>{
    assert.equal(basename(defaultPath),'copy.pdf');
    return {filePath:file};
  }};
  const save=()=>savePdf(panel,null,dir,'../copy.pdf',Buffer.from('%PDF-1.7'));
  await assert.rejects(save(),/уже есть/);
  assert.equal(await fs.readFile(original,'utf8'),'untouched');
  file=join(dir,'program.exe');
  await assert.rejects(save());
  file=join(dir,'copy.pdf');
  assert.equal(await save(),true);
  assert.equal(await fs.readFile(file,'utf8'),'%PDF-1.7');
});
