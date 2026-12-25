'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'platinum-support-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'platinum-support.txt');
}

test('support stays disabled by default and rejects unrelated or ambiguous addresses',async t=>{
  const {authorSupport}=await import('../../tools/author-support.ts');
  assert.equal(authorSupport(undefined),'');
  assert.equal(authorSupport(''),'');
  const file=fixture(t);
  for(const value of [
    '', 'https://qr.nspk.ru/', 'http://qr.nspk.ru/example',
    'https://qr.nspk.ru.evil.invalid/example', 'https://qr.nspk.ru@evil.invalid/example',
    'https://user@qr.nspk.ru/example', 'https://qr.nspk.ru:8200/example',
    'https://qr.nspk.ru/../example', 'https://qr.nspk.ru//example',
    'https://qr.nspk.ru/test%0D%0Aexample', 'https://qr.nspk.ru/test\nexample',
    'https://evil.invalid/#https://qr.nspk.ru/example',
    'https://qr.nspk.ru/'+'x'.repeat(1024)
  ]){
    fs.writeFileSync(file,value);
    assert.throws(()=>authorSupport(file),err=>/^(Expected one HTTPS|Use a plain text)/.test(err.message)&&!err.message.includes('example'));
  }
});

const qrModules=path.resolve(__dirname,'../../sync/qr/node_modules');
const available=['jsqr','qrcode-generator'].every(pkg=>fs.existsSync(path.join(qrModules,pkg)));
test('configured builds round-trip a test link with its original query intact',{
  skip:available?false:'Requires npm ci --prefix sync/qr --ignore-scripts'
},async t=>{
  const {authorSupport}=await import('../../tools/author-support.ts');
  const url='https://qr.nspk.ru/EXAMPLE-DO-NOT-PAY?type=00&cur=RUB&note=a%2Bb';
  const file=fixture(t);
  fs.writeFileSync(file,url+'\r\n');
  const result=JSON.parse(authorSupport(file));
  assert.equal(result.url,url);
  assert.match(result.image,/^data:image\/svg\+xml;base64,/);
  const svg=Buffer.from(result.image.split(',')[1],'base64').toString('utf8');
  assert.match(svg,/<path d="M/);
  assert.ok(!svg.includes(url));
});
