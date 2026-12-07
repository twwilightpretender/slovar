import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {rolldown} from 'rolldown';
const tmp=await mkdtemp(path.join(tmpdir(),'slovar-dictzip-check-'));
try{
 const bundle=await rolldown({input:'src/readers/bytes.ts'});const out=path.join(tmp,'bytes.mjs');await bundle.write({file:out,format:'esm'});await bundle.close();
 const {openBytes}=await import(pathToFileURL(out));
 const size=256,n=4,raw=Buffer.from(Array.from({length:size*n},(_,i)=>(i*31+Math.floor(i/size))%256));
 const chunks=Array.from({length:n},(_,i)=>deflateRawSync(raw.subarray(i*size,(i+1)*size)));
 const header=Buffer.alloc(22+2*n);header.set([0x1f,0x8b,8,4,0,0,0,0,0,255]);header.writeUInt16LE(10+2*n,10);header.write('RA',12);header.writeUInt16LE(6+2*n,14);header.writeUInt16LE(1,16);header.writeUInt16LE(size,18);header.writeUInt16LE(n,20);
 chunks.forEach((c,i)=>header.writeUInt16LE(c.length,22+2*i));
 const trailer=Buffer.alloc(8);trailer.writeUInt32LE(raw.length,4);let reads=0;
 class Counted extends File{slice(a,b,t){if(a>=header.length&&a<header.length+chunks.reduce((s,c)=>s+c.length,0))reads++;return super.slice(a,b,t);}}
 const f=new Counted([header,...chunks,trailer],'fixture.dict.dz');
 const bytes=await openBytes(f);reads=0;
 const read=async(a,b)=>assert.deepEqual(Buffer.from(await bytes.read(a,b)),raw.subarray(a,b));
 await read(10,20);assert.equal(reads,1);
 for(let i=0;i<100;i++)await read(i,i+20);
 assert.equal(reads,1,'cached read must not touch compressed file');
 await read(240,270);assert.equal(reads,2,'only missing chunk read');
 await read(250,260);assert.equal(reads,2,'cached crossing');
 await read(500,900);assert.equal(reads,3,'contiguous misses grouped');
 await read(1,1024);assert.equal(reads,3);
 console.log('DictZip: single cached chunk, cross-chunk hits, contiguous misses and byte equality OK');
}finally{await rm(tmp,{recursive:true,force:true});}
