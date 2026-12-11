import {deflateSync} from 'node:zlib';
const b64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(n));return b;};
const b32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b;};
const b16=n=>{const b=Buffer.alloc(2);b.writeUInt16BE(n);return b;};
const join=a=>Buffer.concat(a);
const block=(raw,compressed=true)=>join([Buffer.from([compressed?2:0,0,0,0,0,0,0,0]),compressed?deflateSync(raw):raw]);
export function mdxFixture(entries,{mdd=false,title='Fixture'}={}){
 const encode=s=>Buffer.from(s,mdd?'utf16le':'utf8'),zero=Buffer.alloc(mdd?2:1);
 let off=0;const bodies=[],offsets=[];
 for(const [,value] of entries){offsets.push(off);const b=mdd?Buffer.from(value):join([Buffer.from(value),zero]);bodies.push(b);off+=b.length;}
 const keys=entries.map(([key],i)=>join([b64(offsets[i]),encode(key),zero]));
 const packed=keys.map((raw,i)=>block(raw,i%2===0));
 const info=block(join(entries.map(([key],i)=>join([b64(1),b16(encode(key).length/zero.length),encode(key),zero,b16(encode(key).length/zero.length),encode(key),zero,b64(packed[i].length),b64(keys[i].length)]))));
 const header=Buffer.from('<Dictionary GeneratedByEngineVersion="2.0" Encoding="'+(mdd?'UTF-16':'UTF-8')+'" Encrypted="0" Title="'+title+'"/>','utf16le');
 const raw=join(bodies),record=block(raw);
 const prefix=join([b32(header.length),header,Buffer.alloc(4),b64(keys.length),b64(entries.length),b64(0),b64(info.length),b64(packed.reduce((n,b)=>n+b.length,0)),Buffer.alloc(4),info,...packed,b64(1),b64(entries.length),b64(16),b64(record.length),b64(record.length),b64(raw.length)]);
 return {bytes:join([prefix,record]),recordStart:prefix.length};
}
