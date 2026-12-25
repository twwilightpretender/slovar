'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const c2c='https://c2c.cbrpay.ru/'+'TESTONLY'.repeat(4);

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'platinum-support-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'platinum-support.txt');
}

test('the default launcher has a C2C coffee code and builds can explicitly opt out',async()=>{
  const {authorSupport}=await import('../../tools/author-support.ts');
  const {url,image}=JSON.parse(authorSupport());
  assert.ok(/^https:\/\/c2c\.cbrpay\.ru\/[A-Z0-9]{32}$/.test(url));
  assert.ok(image.startsWith('data:image/svg+xml;base64,'));
  assert.equal(authorSupport(''),'');
});

test('support rejects unrelated or ambiguous addresses',async t=>{
  const {authorSupport}=await import('../../tools/author-support.ts');
  const file=fixture(t);
  for(const value of [
    '', 'https://qr.nspk.ru/', 'http://qr.nspk.ru/example',
    'https://qr.nspk.ru.evil.invalid/example', 'https://qr.nspk.ru@evil.invalid/example',
    'https://user@qr.nspk.ru/example', 'https://qr.nspk.ru:8200/example',
    'https://qr.nspk.ru/../example', 'https://qr.nspk.ru//example',
    'https://qr.nspk.ru/test%0D%0Aexample', 'https://qr.nspk.ru/test\nexample',
    'https://evil.invalid/#https://qr.nspk.ru/example',
    c2c.slice(0,-1), c2c+'A', c2c+'/', c2c+'?sum=2000', c2c+'#', c2c+'?',
    c2c.toLowerCase(), c2c.replace('https:', 'http:'), c2c.replace('.ru/', '.ru.example.invalid/'),
    c2c.replace('c2c.', 'www.'), c2c.replace('.ru/', '.ru:443/'), c2c.replace('TEST','TE/T'),
    'https://qr.nspk.ru/'+'x'.repeat(1024)
  ]){
    fs.writeFileSync(file,value);
    assert.throws(()=>authorSupport(file),err=>/^(Expected one HTTPS|Use a plain text)/.test(err.message)&&!err.message.includes('example'));
  }
});

test('a C2C transfer code round-trips with its exact recipient identifier',async t=>{
  const {authorSupport}=await import('../../tools/author-support.ts');
  const file=fixture(t);
  const url=c2c.replace('ONLY','0123');
  fs.writeFileSync(file,url+'\n');
  assert.equal(JSON.parse(authorSupport(file)).url,url);
});
test('configured builds round-trip a test link with its original query intact',async t=>{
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
