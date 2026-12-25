'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Script}=require('node:vm');
const {program,shortPhrase,doubleCopy,clipboardPhrase}=require('../runtime/quick-native.cjs');

test('only short lexical selections become queries',()=>{
  assert.equal(shortPhrase(" L'été en   ville "), "L'été en ville");
  assert.equal(shortPhrase('воробей'), 'воробей');
  assert.equal(shortPhrase('E-Mail'), 'E-Mail');
  assert.equal(shortPhrase('λόγου'), 'λόγου');
  assert.equal(shortPhrase('zu Hause'), 'zu Hause');
  for(const sample of [null,12,'',' ', 'a '.repeat(7),'a'.repeat(81),'two\nlines',
    '123456','a@b.org','https://example.test/','<b>cat</b>','/some/path','l0gin'])
    assert.equal(shortPhrase(sample),'');
});

test('double copy requires two distinct timely changes of the same word',async()=>{
  let t=1000,text='';
  const seen=[];
  const pair=doubleCopy({now:()=>t,read:async()=>text,lookup:word=>seen.push(word)});
  const copy=async(word,delta=250)=>{t+=delta;text=word;await pair.change();};
  await copy('book');
  await copy('book',45);
  await copy('book',1100);
  await copy('libro');
  await copy('1234');
  await copy('libro');
  assert.deepEqual(seen,[]);
  await copy('libro');
  assert.deepEqual(seen,['libro']);
  await copy('libro');
  assert.deepEqual(seen,['libro']);
  await copy('livre');
  await copy('livre');
  pair.stop();
  await copy('book');
  await copy('book');
  assert.deepEqual(seen,['libro','livre']);
});

test('disabling double copy cancels pending reads, and stale changes are ignored',async()=>{
  const pending=[],seen=[];
  let t=0;
  const pair=doubleCopy({now:()=>t,read:()=>new Promise(resolve=>pending.push(resolve)),lookup:v=>seen.push(v)});
  const old=pair.change();t+=200;
  const active=pair.change();
  pending.shift()('cat');await old;
  pending.shift()('cat');await active;
  t+=300;
  const final=pair.change();pair.stop();
  pending.shift()('cat');await final;
  assert.deepEqual(seen,[]);
});

test('excluded formats are never read as text',async()=>{
  let reads=0;
  for(const [platform,marker] of [['darwin','ConcealedType'],['darwin','TransientType'],
    ['win32','ExcludeClipboardContentFromMonitorProcessing'],['win32','Clipboard Viewer Ignore']]){
    const clipboard={has:async name=>name==='text/plain'||name.includes(marker),readText:async()=>{reads++;return 'book';}};
    assert.equal(await clipboardPhrase(clipboard,platform),'');
  }
  assert.equal(reads,0);
});

test('native change helpers emit counts only and stop with the parent',()=>{
  for(const platform of ['darwin','win32']){
    const [,args]=program('counter',platform);
    const script=args.at(-1);
    assert.ok(script.includes(String(process.pid)));
    assert.doesNotMatch(script,/__PID__|GetClipboardData|GetText|GetSelection|stringForType/);
    const selection=program('selection',platform)[1].at(-1);
    assert.doesNotMatch(selection,/SendKeys|clipboard|Pasteboard/i);
    if(platform==='darwin'){
      assert.match(script,/changeCount/);
      assert.match(selection,/AXSecureTextField/);
      new Script(script);new Script(selection);
    }else{
      assert.match(script,/GetClipboardSequenceNumber/);
      assert.match(selection,/Current.IsPassword/);
    }
  }
});
