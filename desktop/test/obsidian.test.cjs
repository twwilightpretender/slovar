'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {saveObsidian,render}=require('../runtime/obsidian.cjs');
const {archive}=require('../runtime/zip.cjs');
const row={id:'a',book:'some-book',title:'../Кот [[hello]]',author:'N.',source:'',section:'§ 3',quote:'quotes\n---\n![[other]]',comment:'[cmd](obsidian://x) <script>\n\n# My notes',created:'2026-03-06',position:26};
const notes=[row,{...row,id:'b',position:29},{...row,id:'c',book:'other'}];
test('Obsidian groups by source, quotes untrusted Markdown and creates distinct safe file names',()=>{
  const files=render(notes);
  assert.equal(files.length,3);
  assert.notEqual(files[1][0],files[2][0]);
  assert.match(files[0][1].toString(),/Кот hello/);
  assert.match(files[1][1].toString(),/Позиция 29/);
  for(const [name,text] of files){
    assert.equal(path.basename(name),name);
    assert.doesNotMatch(text.toString(),/!\[\[other|<script>|\[cmd\]|\[\[hello|obsidian:\/\//);
  }
  assert.throws(()=>render([row,row]));
  assert.throws(()=>archive([['../book',Buffer.from('x')]]));
});
test('vault and ZIP exports never replace existing data, even on a repeated export',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'platinum-obsidian-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'archive.zip');
  const dialog={showOpenDialog:async()=>({filePaths:[dir]}),showSaveDialog:async()=>({filePath:file})};
  const save=mode=>saveObsidian(dialog,null,dir,{mode,notes});
  const first=await save('folder'),second=await save('folder');
  assert.notEqual(first,second);
  assert.equal((await fs.readdir(path.join(dir,first))).length,3);
  await save('zip');
  const bytes=await fs.readFile(file);
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  await assert.rejects(save('zip'));
  assert.deepEqual(await fs.readFile(file),bytes);
  assert.equal(await saveObsidian({showOpenDialog:async()=>({canceled:true})},null,dir,{mode:'folder',notes}),null);
});
