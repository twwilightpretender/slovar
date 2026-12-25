const {test}=require('node:test');
const assert=require('node:assert/strict');
const api=import('../../src/core/locked-backup.ts');
const password='Station Dandelion · 18 words';
test('reader and study copies round trip and never accept incomplete data',async()=>{
  const {unlock,protect}=await api;
  for(const kind of ['study','reader','profile']){
    const source=new Blob(['Моя заметка',Buffer.alloc(kind==='reader'?2190321:1000,41)]);
    const encrypted=await protect(source,kind,password);
    assert.ok(!(await encrypted.text()).includes('Моя заметка'));
    const output=await unlock(encrypted,password);
    assert.equal(output.kind,kind);
    assert.deepEqual(await output.bytes.arrayBuffer(),await source.arrayBuffer());
    await assert.rejects(unlock(encrypted.slice(0,-1),password));
    await assert.rejects(unlock(encrypted,'different password'));
    await assert.rejects(unlock(new Blob([encrypted.slice(0,-1),new Uint8Array([(await encrypted.bytes()).at(-1)^1])]),password));
  }
});
