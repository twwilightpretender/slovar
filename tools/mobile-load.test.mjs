import assert from 'node:assert/strict';import {test} from 'node:test';import {rolldown} from 'rolldown';
const b=await rolldown({input:'src/ui/mobile-load.ts'});const {output}=await b.generate({format:'esm'});await b.close();const {estimateSource,countSignature,summarizeLoad,parseCounts,parsePresets}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));
const source=(format,file,aux={})=>({id:file.name,format,folder:'',main:file,mdd:[],aux,res:{}});
test('MDX header count is read without decompressing articles',async()=>{
 const hdr=Buffer.from('<Dictionary GeneratedByEngineVersion="2.0"/>','utf16le');
 const blob=Buffer.alloc(4+hdr.length+4+40);blob.writeUInt32BE(hdr.length);hdr.copy(blob,4);blob.writeBigUInt64BE(2810126n,hdr.length+16);
 const s=source('mdx',new File([blob],'test.mdx',{lastModified:1}));const est=await estimateSource(s);
 assert.equal(est.count,2810126);assert.equal(est.basis,'header');assert.equal(summarizeLoad([s.id],new Map([[s.id,est]])).level,3);
});
test('StarDict counts include synonyms, stale observed data is ignored',async()=>{
 const s=source('stardict',new File(['wordcount=125000\nsynwordcount=400\n'],'test.ifo',{lastModified:1}),{syn:new File(['test'],'test.syn',{lastModified:1})});
 assert.equal((await estimateSource(s)).count,125400);assert.equal((await estimateSource(s,{signature:'stale',count:1})).count,125400);
 const known={signature:countSignature(s),count:126000};assert.equal((await estimateSource(s,known)).basis,'observed');
 assert.equal((await estimateSource(s,known)).count,126000);
});
test('unknown sizes labelled estimated and malformed preferences rejected',async()=>{
 const s=source('dsl',new File([new Uint8Array(28000)],'test.dsl.dz',{lastModified:1}));const e=await estimateSource(s);
 assert.equal(e.basis,'estimated');assert.equal(e.count,1000);assert.equal(summarizeLoad([s.id,s.id],new Map([[s.id,e]])).estimated,1);
 assert.deepEqual(parsePresets('[{"name":"Daily","ids":["x","x"]},{"name":"bad","ids":[1]}]'),[{name:'Daily',ids:['x']}]);
 assert.equal(Object.keys(parseCounts('{"x":{"signature":"a","count":-1}}')).length,0);
});
