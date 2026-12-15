let context:AudioContext|undefined;
let buffer:AudioBuffer|undefined;
let source:AudioBufferSourceNode|undefined;
let pending=false;
let request=0;

function synthesizePurr(audio:AudioContext){
 const length=Math.floor(audio.sampleRate*1.12);
 const recording=audio.createBuffer(1,length,audio.sampleRate);
 const samples=recording.getChannelData(0);
 let noise=0,phase=0;
 for(let i=0;i<length;i++){
  const t=i/audio.sampleRate;
  noise+=.07*(Math.random()*2-1-noise);
  phase+=2*Math.PI*(24+2*Math.sin(2*Math.PI*t))/audio.sampleRate;
  const pulse=.18+.82*(.5+.5*Math.cos(phase))**3;
  const breath=.78+.22*Math.sin(2*Math.PI*t*1.6);
  const envelope=Math.min(1,t/.09,(length-i)/(audio.sampleRate*.27));
  samples[i]=.11*envelope*breath*pulse*(.66*noise+.22*Math.sin(3*phase)+.10*Math.sin(5*phase));
 }
 return recording;
}

export async function playPurr(enabled:()=>boolean){
 if(pending||source||!enabled())return;
 pending=true;
 const ticket=++request;
 try{
  const audio=context??=new AudioContext();
  await audio.resume();
  if(request!==ticket||!enabled())return;
  buffer??=synthesizePurr(audio);
  const purr=audio.createBufferSource();
  purr.buffer=buffer;
  purr.connect(audio.destination);
  purr.onended=()=>{
   purr.disconnect();
   if(source===purr){source=undefined;void audio.suspend().catch(()=>{});}
  };
  purr.start();
  source=purr;
 }catch{/* An unavailable audio device leaves the visual response intact. */}
 finally{
  if(ticket===request){
   pending=false;
   if(!source)void context?.suspend().catch(()=>{});
  }
 }
}

export function stopPurr(){
 if(!pending&&!source)return;
 request++;
 pending=false;
 if(source){
  source.onended=null;
  source.stop();
  source.disconnect();
  source=undefined;
 }
 void context?.suspend().catch(()=>{});
}
