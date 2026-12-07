import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {rolldown} from 'rolldown';
const tmp=await mkdtemp(path.join(tmpdir(),'slovar-zip-check-'));
try{
  const bundle=await rolldown({input:'src/readers/resources.ts'});
  const out=path.join(tmp,'zip.mjs');await bundle.write({file:out,format:'esm'});await bundle.close();
  const {Zip}=await import(pathToFileURL(out));
  function crc32(data){let crc=-1;for(const b of data){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^-1)>>>0;}
  function zip(raw,{stored=false,size=raw.length,crc=crc32(raw),offset=0,localSignature=0x04034b50,centralSize}={}){
    const name=Buffer.from('test.css'),packed=stored?raw:deflateRawSync(raw),method=stored?0:8;
    const local=Buffer.alloc(30+name.length);local.writeUInt32LE(localSignature,0);local.writeUInt16LE(20,4);local.writeUInt16LE(method,8);
    local.writeUInt32LE(crc,14);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(size,22);local.writeUInt16LE(name.length,26);name.copy(local,30);
    const central=Buffer.alloc(46+name.length);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(method,10);
    central.writeUInt32LE(crc,16);central.writeUInt32LE(packed.length,20);central.writeUInt32LE(size,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);name.copy(central,46);
    const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(centralSize??central.length,12);e.writeUInt32LE(local.length+packed.length,16);
    return new File([local,packed,central,e],'fixture.zip');
  }
  for(const stored of [false,true]){
    const raw=Buffer.from('.test { color: red }');
    assert.equal(new TextDecoder().decode((await new Zip(zip(raw,{stored}),1024).read('test.css')).data),raw.toString());
  }
  await assert.rejects(()=>new Zip(zip(Buffer.alloc(256,65),{size:16}),32).read('test.css'),/expanded beyond/);
  await assert.rejects(()=>new Zip(zip(Buffer.alloc(16,65),{size:256}),32).read('test.css'),/exceeds/);
  await assert.rejects(()=>new Zip(zip(Buffer.alloc(16,65),{size:17}),32).read('test.css'),/length/);
  await assert.rejects(()=>new Zip(zip(Buffer.alloc(16,65),{crc:0}),32).read('test.css'),/CRC/);
  await assert.rejects(()=>new Zip(zip(Buffer.alloc(16,65),{offset:0xfffffffe}),32).read('test.css'),/bounds/);
  await assert.rejects(()=>new Zip(zip(Buffer.alloc(16,65),{centralSize:0x10000000}),32).read('test.css'),/directory/);
  await assert.rejects(()=>new Zip(zip(Buffer.alloc(16,65),{localSignature:0}),32).read('test.css'),/header/);
  console.log('ZIP resources: stored, deflate, output bounds, checksum, directory and local header checks OK');
}finally{await rm(tmp,{recursive:true,force:true});}
