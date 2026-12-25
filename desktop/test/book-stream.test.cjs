const {test}=require('node:test');
const assert=require('node:assert/strict');
const library=import('../../src/storage/desktop-files.ts');
test('large book across uneven chunks uses one grant without Response.blob or a file-sized JS buffer',async t=>{
  const {readBook}=await library;
  let calls=0;
  const bytes=Buffer.alloc(5*1024*1024+53,0x33);
  for(let n=0;n<bytes.length;n+=1171)bytes[n]=n%253;
  const grant={name:'Пример书.pdf',token:'abc123',lastModified:12345,size:bytes.length};
  t.mock.method(global,'fetch',async url=>{
    calls++;
    assert.equal(url,'/_read/abc123?start=0&end='+bytes.length);
    return {ok:true,body:new ReadableStream({start(c){
      for(const chunk of [bytes.subarray(0,13),bytes.subarray(13,28201),bytes.subarray(28201)])c.enqueue(chunk);
      c.close();
    }})};
  });
  const result=await readBook(grant);
  assert.equal(calls,1);assert.equal(result.size,grant.size);
  assert.equal(result.name,grant.name);assert.equal(result.lastModified,12345);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),bytes);
});
test('a stream shorter or longer than the file grant is rejected',async t=>{
  const {readBook}=await library;
  t.mock.method(global,'fetch',async()=>new Response(new Uint8Array(20)));
  for(const size of [0,19,21])await assert.rejects(readBook({token:'abc',name:'file.pdf',size}),/local book/);
});
