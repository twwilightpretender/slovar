import {SpeexDecoder} from '@caitun/speex';
import wasmUrl from '@caitun/speex/wasm/speex-wasm.wasm?url';
/** Bounded, single-stream Ogg Speex (mono, one frame per packet). */
export function speexPackets(bytes:Uint8Array){
 if(bytes.length>4_000_000)throw Error('Слишком длинная запись Speex');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),packets:Uint8Array[]=[];let serial:number|undefined,seq=0,pos=0,partial:number[]=[];
 while(pos<bytes.length){
  if(pos+27>bytes.length||String.fromCharCode(...bytes.subarray(pos,pos+4))!=='OggS'||bytes[pos+4]!==0)throw Error('Повреждённый Ogg');
  const flag=bytes[pos+5],s=view.getUint32(pos+14,true),n=view.getUint32(pos+18,true);
  if(serial===undefined){serial=s;seq=n;if(!(flag&2))throw Error('Нет заголовка Ogg');}
  if(s!==serial||n!==seq++||Boolean(flag&1)!==Boolean(partial.length))throw Error('Неподдерживаемый поток Ogg');
  const count=bytes[pos+26],start=pos+27+count;if(start>bytes.length)throw Error('Повреждённый Ogg');
  let off=start;
  for(let i=0;i<count;i++){const len=bytes[pos+27+i];if(off+len>bytes.length||partial.length+len>65536)throw Error('Повреждённый пакет Ogg');for(const b of bytes.subarray(off,off+len))partial.push(b);off+=len;if(len<255){packets.push(Uint8Array.from(partial));partial=[];if(packets.length>15000)throw Error('Слишком длинная запись');}}
  pos=off;
 }
 if(partial.length||packets.length<3)throw Error('Неполная запись Speex');
 const h=packets[0],v=new DataView(h.buffer,h.byteOffset,h.byteLength);if(h.length<80||String.fromCharCode(...h.subarray(0,8))!=='Speex   ')throw Error('Нет заголовка Speex');
 const rate=v.getInt32(36,true),mode=v.getInt32(40,true),channels=v.getInt32(48,true),frame=v.getInt32(56,true),per=v.getInt32(64,true),extra=v.getInt32(68,true);
 if(![8000,16000,32000].includes(rate)||rate!==8000*2**mode||channels!==1||per!==1||frame!==rate/50||extra<0||extra>32)throw Error('Неподдерживаемая конфигурация Speex');
 const frames=packets.slice(2+extra);if(!frames.length||frames.some(p=>!p.length||p.length>512))throw Error('Неподдерживаемый кадр Speex');
 return {rate,frame,frames};
}
export async function decodeSpeex(bytes:Uint8Array){
 const {rate,frame,frames}=speexPackets(bytes),decoder=await SpeexDecoder.create({sampleRate:rate,locateFile:()=>wasmUrl});
 try{const wav=new ArrayBuffer(44+frames.length*frame*2),v=new DataView(wav);const str=(offset:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(offset+i,s.charCodeAt(i));};
 str(0,'RIFF');v.setUint32(4,wav.byteLength-8,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,wav.byteLength-44,true);
 let pos=44;for(const packet of frames){const pcm=decoder.decode(packet);if(pcm.length!==frame)throw Error('Неожиданный размер кадра Speex');for(const s of pcm){if(!Number.isFinite(s))throw Error('Ошибка декодирования Speex');v.setInt16(pos,Math.round(Math.max(-1,Math.min(1,s))*32767),true);pos+=2;}}
 return new Blob([wav],{type:'audio/wav'});
 }finally{decoder.close();}
}