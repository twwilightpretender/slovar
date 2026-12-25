// Password protected copies are portable. The fixed version defines the
// algorithms and sizes. Never accept variable work factors from a file.
const block=1024*1024,maximum=1024*block;
const magic=new TextEncoder().encode('PLATBAK1');
const headerSize=37,tag=16;
const kinds=['study','reader','profile'] as const;
type Kind=typeof kinds[number];
async function keyFor(password:string,header:Uint8Array<ArrayBuffer>){
  if(password.length<12||password.length>512)throw Error('Use 12 to 512 characters');
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:header.slice(13,29)},material,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function parameters(header:Uint8Array<ArrayBuffer>,index:number){
  const iv=new Uint8Array(12);
  iv.set(header.subarray(29));
  new DataView(iv.buffer).setUint32(8,index);
  return {name:'AES-GCM',iv,additionalData:header,tagLength:128};
}
function checkSize(n:number,kind:Kind){
  if(n<1||n>(kind==='profile'?maximum+17*block+16:kind==='reader'?maximum:16*block))throw Error('Invalid size');
}
export async function protect(blob:Blob,kind:Kind,password:string,progress=(n:number)=>{void n;}){
  checkSize(blob.size,kind);
  const header=crypto.getRandomValues(new Uint8Array(headerSize));
  header.set(magic);header[8]=kinds.indexOf(kind);
  new DataView(header.buffer).setUint32(9,blob.size);
  const key=await keyFor(password,header);
  const chunks:BlobPart[]=[header];
  for(let offset=0,i=0;offset<blob.size;offset+=block,i++){
    const bytes=await blob.slice(offset,offset+block).arrayBuffer();
    chunks.push(new Blob([await crypto.subtle.encrypt(parameters(header,i),key,bytes)]));
    progress(Math.min(1,(offset+block)/blob.size));
  }
  return new Blob(chunks,{type:'application/octet-stream'});
}
export async function unlock(blob:Blob,password:string,progress=(n:number)=>{void n;}){
  const header=new Uint8Array(await blob.slice(0,headerSize).arrayBuffer());
  if(header.length!==headerSize||!magic.every((v,i)=>header[i]===v)||header[8]>=kinds.length)throw Error('Unsupported file');
  const kind:Kind=kinds[header[8]];
  const size=new DataView(header.buffer).getUint32(9);
  checkSize(size,kind);
  if(blob.size!==headerSize+size+tag*Math.ceil(size/block))throw Error('Wrong file length');
  const key=await keyFor(password,header);
  const chunks:BlobPart[]=[];
  for(let offset=headerSize,i=0;offset<blob.size;offset+=block+tag,i++){
    const bytes=await blob.slice(offset,offset+block+tag).arrayBuffer();
    chunks.push(new Blob([await crypto.subtle.decrypt(parameters(header,i),key,bytes)]));
    progress(Math.min(1,(offset+block+tag)/blob.size));
  }
  // Release plaintext only once all fragments have authenticated.
  return {kind,bytes:new Blob(chunks,{type:'application/octet-stream'})};
}
