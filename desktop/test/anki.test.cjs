'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {saveAnki}=require('../runtime/anki.cjs');
const row={guid:'pd'+'1'.repeat(32),front:'book',back:'книга<br>The &#38;book',deck:'Platinum::Words'};

test('Anki export accepts only bounded text and generated line breaks',async()=>{
  let dialogs=0;
  const dialog={showSaveDialog:async()=>{dialogs++;return {canceled:true};}};
  for(const rows of [null,[],[row,row],[{...row,guid:'invalid'}],[{...row,deck:'Platinum::A::B'}],
    [{...row,back:'[sound:abc]'}],[{...row,front:'<img src=x>'}],[{...row,front:'a\x1fb'}],
    [{...row,back:'a'.repeat(16001)}],[{...row,front:'a{{Front}}'}]]){
    await assert.rejects(saveAnki(dialog,null,'.',rows),/карточек/);
  }
  assert.equal(dialogs,0);
  assert.equal(await saveAnki(dialog,null,'.',[row]),false);
  assert.equal(dialogs,1);
});

test('Anki export respects cancellation, extensions and existing files',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pd-anki-test-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const save=name=>saveAnki({showSaveDialog:async()=>({filePath:path.join(dir,name)})},null,dir,[row]);
  await assert.rejects(save('book.zip'),/apkg/);
  assert.deepEqual(await fs.readdir(dir),[]);
  assert.equal(await save('книга.apkg'),true);
  const bytes=await fs.readFile(path.join(dir,'книга.apkg'));
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
  assert.equal(bytes.readUInt16LE(bytes.length-12),2);
  assert.ok(bytes.includes('collection.anki2'));
  assert.ok(bytes.includes('media'));
  await assert.rejects(save('книга.apkg'),/уже есть/);
  assert.deepEqual(await fs.readFile(path.join(dir,'книга.apkg')),bytes);
});
