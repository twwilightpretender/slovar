import {crc32,deflateSync} from 'node:zlib';

export function chunk(type,payload=Buffer.alloc(0)){
 const buffer=Buffer.alloc(payload.length+12);
 buffer.writeUInt32BE(payload.length);buffer.write(type,4);payload.copy(buffer,8);
 buffer.writeUInt32BE(crc32(buffer.subarray(4,-4)),buffer.length-4);
 return buffer;
}
export const header=(width=64,height=80,depth=8,color=6,interlace=0)=>{
 const payload=Buffer.from([0,0,0,0,0,0,0,0,depth,color,0,0,interlace]);
 payload.writeUInt32BE(width);payload.writeUInt32BE(height,4);
 return chunk('IHDR',payload);
};
export const png=(...parts)=>Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),...parts,chunk('IEND')]);
export const raster=(red=0)=>{
 const rows=Buffer.alloc(80*(1+64*4));
 for(let row=0;row<80;row++)for(let col=0;col<64;col++){
  const pixel=row*257+1+col*4;rows[pixel]=red;rows[pixel+3]=255;
 }
 return rows;
};
export const idat=rows=>chunk('IDAT',deflateSync(rows));
export const fixturePng=red=>png(header(),idat(raster(red))).toString('base64');
