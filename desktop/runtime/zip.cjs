'use strict';
const {crc32,deflateRawSync}=require('node:zlib');
function archive(entries){
  if(!entries.length||entries.length>10000)throw Error('Invalid archive size');
  const used=new Set();
  const body=[],directory=[];
  let offset=0;
  for(const [filename,source] of entries){
    if(!/^[\p{L}\p{M}\p{N} _.-]{1,160}$/u.test(filename)||filename.startsWith('.')||
       filename.endsWith('.')||used.has(filename.toLowerCase()))throw Error('Invalid archive entry');
    used.add(filename.toLowerCase());
    const name=Buffer.from(filename,'utf8');
    const data=deflateRawSync(source);
    const header=Buffer.alloc(30+name.length);
    header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);
    header.writeUInt16LE(0x800,6);header.writeUInt16LE(8,8);header.writeUInt16LE(33,12);
    header.writeUInt32LE(crc32(source),14);
    header.writeUInt32LE(data.length,18);header.writeUInt32LE(source.length,22);
    header.writeUInt16LE(name.length,26);name.copy(header,30);
    const record=Buffer.alloc(46+name.length);
    record.writeUInt32LE(0x02014b50);record.writeUInt16LE(20,4);
    header.copy(record,6,4,30);record.writeUInt32LE(offset,42);name.copy(record,46);
    body.push(header,data);directory.push(record);
    offset+=header.length+data.length;
  }
  const end=Buffer.alloc(22),central=Buffer.concat(directory);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(directory.length,8);end.writeUInt16LE(directory.length,10);
  end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...body,central,end]);
}

module.exports={archive};
