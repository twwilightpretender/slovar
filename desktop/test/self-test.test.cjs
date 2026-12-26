'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join,dirname}=require('node:path');
const {tmpdir}=require('node:os');
const {inspectInstallation,freeSpace,resultDialog}=require('../runtime/self-test.cjs');

function put(file,data='data'){
  fs.mkdirSync(dirname(file),{recursive:true});
  fs.writeFileSync(file,data);
}
function fixture(t){
  const root=fs.mkdtempSync(join(tmpdir(),'platinum-check-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  // A signed client may run from a different directory than the installed app.
  const profile=join(root,'Профиль privé'),bundled=join(root,'dist'),assets=join(root,'updates','dist');
  put(join(profile,'.platinum-check-existing'),'keep');
  put(join(bundled,'quick.html'));
  put(join(bundled,'licenses/inventory.json'),JSON.stringify({dictionaries:0,files:{}}));
  put(join(assets,'index.html'),'<script src="./assets/index-Ab1.js"></script><link href="./assets/index-xyz.css">');
  const files={'index.html':require('node:crypto').createHash('sha256').update(fs.readFileSync(join(assets,'index.html'))).digest('hex')};
  for(const name of ['help.html','help.en.html','app-icon-512.png','assets/index-Ab1.js','assets/index-xyz.css',
    'assets/study-storage-abc.js','assets/pdf.worker.min-xyz.mjs','assets/reader-ocr.worker-xyz.js','assets/pdf-support/wasm/openjpeg.wasm',
    'assets/ocr/worker.min.js','assets/ocr/tesseract-core-lstm.wasm.js','assets/ocr/tesseract-core-simd-lstm.wasm.js',
    'assets/ocr/tesseract-core-relaxedsimd-lstm.wasm.js',...['eng','rus','fra','deu'].map(lang=>'assets/ocr/'+lang+'.traineddata.gz')]){
    put(join(assets,name));
    files[name]=require('node:crypto').createHash('sha256').update('data').digest('hex');
  }
  put(join(assets,'licenses/inventory.json'),JSON.stringify({files}));
  return {profile,assets,bundled};
}

test('self-test reads active UI and bundled components without touching user data or network',async t=>{
  const paths=fixture(t);
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('Network disabled');});
  const result=await inspectInstallation(paths);
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(result.write,true);
  assert.equal(result.app,true);
  assert.equal(result.readerFiles,true);
  assert.equal(result.archive,'optional');
  assert.deepEqual(fs.readdirSync(paths.profile),['.platinum-check-existing']);
  assert.equal(fs.readFileSync(join(paths.profile,'.platinum-check-existing'),'utf8'),'keep');
});

test('missing chunks, corrupt OCR data and broken starter archives are reported separately',async t=>{
  const paths=fixture(t);
  fs.unlinkSync(join(paths.assets,'assets/index-Ab1.js'));
  put(join(paths.assets,'assets/ocr/rus.traineddata.gz'),'wrong');
  put(join(paths.bundled,'licenses/inventory.json'),'{"dictionaries":8,"files":{}}');
  const absent=await inspectInstallation(paths);
  assert.equal(absent.app,false);
  assert.equal(absent.readerFiles,false);
  assert.equal(absent.archive,'bad');
  put(join(paths.bundled,'Platinum-Start-8.zip'),'corrupt');
  const failed=await inspectInstallation({...paths,profile:join(paths.profile,'.platinum-check-existing')});
  assert.equal(failed.write,false);
  assert.equal(failed.archive,'bad');
  assert.equal(fs.readFileSync(join(paths.profile,'.platinum-check-existing'),'utf8'),'keep');
});

test('lazy chunks and workers with valid filenames but damaged content are reported',async t=>{
  const paths=fixture(t);
  put(join(paths.assets,'assets/study-storage-abc.js'),'oops');
  put(join(paths.assets,'assets/pdf.worker.min-xyz.mjs'),'oops');
  put(join(paths.assets,'assets/pdf.worker.min-other.mjs'),'data');
  const result=await inspectInstallation(paths);
  assert.equal(result.app,false);
  assert.equal(result.readerFiles,false);
  assert.equal(result.archive,'optional');
});

test('disk space is a coarse advisory and an unavailable volume is not a pass',async()=>{
  const free=blocks=>freeSpace('secret',async()=>({bavail:blocks,bsize:1024n*1024n}));
  assert.equal(await free(500n),'ok');
  assert.equal(await free(499n),'low');
  assert.equal(await free(0n),'low');
  assert.equal(await free(-1n),'unknown');
  assert.equal(await freeSpace('',async()=>{throw Error('private path');}),'unknown');
});

test('localized results display only allowed metadata and default to closing',()=>{
  const checks={write:true,space:'ok',app:true,readerFiles:true,archive:'optional'};
  const info={version:'0.9.2',client:'0.9.3',platform:'darwin',arch:'arm64',events:{private:'secret'}};
  const en=resultDialog(checks,info,'Platinum Dict Preview','en');
  assert.equal(en.type,'info');
  assert.match(en.detail,/Platinum Dict Preview 0\.9\.2 .*0\.9\.3 .*macOS arm64/);
  assert.equal(en.buttons[en.defaultId],'Close');
  assert.equal(en.cancelId,0);
  const rc=resultDialog(checks,{...info,version:'1.0.0-rc.1',client:'1.0.0-rc.2'},'Platinum Dict','en');
  assert.ok(rc.detail.includes('Platinum Dict 1.0.0-rc.1 / UI 1.0.0-rc.2'));
  assert.doesNotMatch(JSON.stringify(en),/[а-яё]|secret/i);
  for(const failure of [{write:false},{space:'low'},{space:'unknown'},{archive:'bad'},{readerFiles:false},{app:false}]){
    const ru=resultDialog({...checks,...failure},{version:'secret',client:'secret',platform:'secret',arch:'secret'},'secret','ru');
    assert.equal(ru.type,'warning');
    assert.equal(ru.buttons[1],'Скопировать результат');
    assert.doesNotMatch(JSON.stringify(ru),/secret|Preview/);
  }
});
