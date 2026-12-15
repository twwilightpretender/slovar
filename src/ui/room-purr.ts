import breathA from '../assets/room/purr-1.wav?inline';
import breathB from '../assets/room/purr-2.wav?inline';

let context:AudioContext|undefined;
const samples=[breathA,breathB];
const buffers:AudioBuffer[]=[];
let next=0;
let source:AudioBufferSourceNode|undefined;
let pending=false;
let request=0;

// Keep both breaths in the offline app. Decode on the first enabled gesture only.
async function recording(audio:AudioContext){
 const index=next;
 if(!buffers[index]){
  const pcm=atob(samples[index].split(',')[1]);
  buffers[index]=await audio.decodeAudioData(Uint8Array.from(pcm,c=>c.charCodeAt(0)).buffer);
 }
 return buffers[index];
}

export async function playPurr(enabled:()=>boolean){
 if(pending||source||!enabled())return;
 pending=true;
 const ticket=++request;
 try{
  const audio=context??=new AudioContext();
  await audio.resume();
  if(request!==ticket||!enabled())return;
  const buffer=await recording(audio);
  if(request!==ticket||!enabled())return;
  next=1-next;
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
