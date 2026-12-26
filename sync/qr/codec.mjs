import {readInvitation} from '../pairing.mjs';
import qr from 'qrcode-generator';
import jsQR from 'jsqr';
export function encode(code){
  const grid=qr(0,'M');
  grid.addData(code,'Byte');grid.make();
  const canvas=document.createElement('canvas'),n=grid.getModuleCount(),scale=7;
  canvas.width=canvas.height=(n+8)*scale;
  const g=canvas.getContext('2d');
  g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);
  g.fillStyle='black';
  for(let i=0;i<n;i++)for(let j=0;j<n;j++)if(grid.isDark(i,j))g.fillRect((j+4)*scale,(i+4)*scale,scale,scale);
  return canvas.toDataURL('image/png');
}
export async function decode(file){
  if(!file||file.size>2*1024*1024||!['image/png','image/jpeg'].includes(file.type))throw Error('image');
  const src=await createImageBitmap(file);
  try{
    if(src.width*src.height>8000000)throw Error('size');
    const canvas=document.createElement('canvas'),w=canvas.width=src.width,h=canvas.height=src.height;
    const g=canvas.getContext('2d');g.drawImage(src,0,0);
    const code=jsQR(g.getImageData(0,0,w,h).data,w,h)?.data;
    if(readInvitation(code)?.owner!==false)throw Error('format');
    return code;
  }finally{src.close();}
}
