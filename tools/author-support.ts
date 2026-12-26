import {readFileSync,statSync} from 'node:fs';
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';

// The same public support address ships with the web and desktop launchers.
// Only a build-time override can replace it. An explicit empty string opts out.
const authorLink='https://c2c.cbrpay.ru/AS1I003K4D2AVFCS8108QGAILK56GNM1';

export function authorSupport(file?:string){
 if(file==='')return '';
 if(file&&statSync(file).size>1024)throw Error('Use a plain text recipient link.');
 const raw=file?readFileSync(file,'utf8').trim():authorLink;
 const invalid=()=>new Error('Expected one HTTPS payment link in a supported SBP format.');
 if(!/^https:\/\/[!-~]{1,950}$/.test(raw)||raw.includes('\\'))throw invalid();
 let url:URL;
 try{url=new URL(raw);}catch{throw invalid();}
 const supported=['qr.nspk.ru','c2c.nspk.ru','sbp.nspk.ru'].includes(url.hostname)||
   /^https:\/\/c2c\.cbrpay\.ru\/[A-Z0-9]{32}$/.test(raw);
 if(!supported||url.href!==raw||url.username||url.password||url.port||
    !/^\/[^/]/.test(url.pathname)||/%(?:00|09|0a|0d)/i.test(raw))throw invalid();

 const qr=qrcode(0,'M');
 qr.addData(raw,'Byte');qr.make();
 const count=qr.getModuleCount(),side=count+8,scale=6,width=side*scale;
 const rgba=new Uint8ClampedArray(width*width*4).fill(255);
 let d='';
 for(let y=0;y<count;y++)for(let x=0;x<count;x++){
  if(!qr.isDark(y,x))continue;
  d+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
  for(let j=0;j<scale;j++)for(let i=0;i<scale;i++){
   const k=4*((scale*(y+4)+j)*width+scale*(x+4)+i);
   rgba.fill(0,k,k+3);
  }
 }
 if(jsQR(rgba,width,width)?.data!==raw)throw Error('Payment code failed its local round trip.');
 // The PNG export uses the intrinsic dimensions so every module lands on whole pixels.
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+side*16+'" height="'+side*16+'" viewBox="0 0 '+side+' '+side+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+d+'"/></svg>';
 return JSON.stringify({url:raw,image:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')});
}
