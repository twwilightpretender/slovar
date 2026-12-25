import {readerStorage} from './reader-storage';

type Layer='rain'|'fire'|'paper';
export type Mix={music:boolean;rain:boolean;fire:boolean;paper:boolean};
const key='pd-room-ambience-v1';
let mix:Mix|undefined;
export function roomMix(){
 if(mix)return mix;
 const defaults={music:true,rain:false,fire:false,paper:false};
 try{
  const saved=JSON.parse(readerStorage.getItem(key)??'null');
  for(const name of Object.keys(defaults) as (keyof Mix)[]){
   if(typeof saved?.[name]==='boolean')defaults[name]=saved[name];
  }
 }catch{/* Old or unavailable storage keeps the original quiet defaults. */}
 return mix=defaults;
}
export function changeLayer(layer:keyof Mix){
 const choices=roomMix();
 choices[layer]=!choices[layer];
 try{readerStorage.setItem(key,JSON.stringify(choices));}catch{/* Session only. */}
 window.dispatchEvent(new Event('pd-room-mix'));
 if(layer==='paper'&&choices.paper)window.dispatchEvent(new Event('pd-room-paper'));
}

// Original non-tonal sound effects. Generate short mono noise beds on the
// first explicit use. The mixer shares the existing menu AudioContext.
function effect(context:AudioContext,kind:Layer){
 const rate=22050;
 const length=kind==='paper'?.44:kind==='rain'?8.3:10.1;
 const buffer=context.createBuffer(1,Math.floor(rate*length),rate);
 const samples=buffer.getChannelData(0);
 let body=0,detail=0,variation=0,pulse=0;
 const chance=(kind==='fire'?5:kind==='rain'?23:65)/rate;
 for(let i=0;i<samples.length;i++){
  const t=i/rate,white=Math.random()*2-1;
  body+=.04*(white-body);detail+=.55*(white-detail);
  variation+=.0006*(white-variation);
  if(Math.random()<chance)pulse=Math.random()**2;
  const envelope=Math.min(1,i/360,(samples.length-i-1)/420);
  let sample=0;
  if(kind==='rain'){
   sample=(.009+.035*variation)*(detail-.7*body)+.008*body+.017*pulse*detail;
   pulse*=.997;
  }else if(kind==='fire'){
   sample=.032*(body-variation)+pulse*(.02*detail+.02*white);
   pulse*=.992;
  }else{
   const arc=Math.sin(t*Math.PI/length)**2;
   const movement=.25+Math.sin((t+.03)*Math.PI*5.2)**4;
   sample=(.023*detail+.042*body+.027*pulse*white)*arc*movement;
   pulse*=.982;
  }
  samples[i]=Math.max(-.038,Math.min(.038,envelope*sample));
 }
 return buffer;
}

export class RoomAmbience {
 private buffers=new Map<Layer,AudioBuffer>();
 private playing=new Map<Layer,{source:AudioBufferSourceNode;gain:GainNode}>();
 private enabled=false;
 private level=0;
 private context:AudioContext;
 constructor(context:AudioContext){this.context=context;}

 private end(layer:Layer){
  const pair=this.playing.get(layer);
  if(!pair)return;
  this.playing.delete(layer);
  const {source,gain}=pair,at=this.context.currentTime;
  gain.gain.cancelScheduledValues(at);
  gain.gain.setTargetAtTime(0,at,.02);
  source.stop(at+.12);
 }
 private start(layer:Layer){
  const context=this.context;
  if(!this.enabled||!roomMix()[layer]||this.playing.has(layer))return;
  try{
   let sample=this.buffers.get(layer);
   if(!sample){sample=effect(context,layer);this.buffers.set(layer,sample);}
   const source=context.createBufferSource(),gain=context.createGain();
   source.buffer=sample;
   source.loop=layer!=='paper';
   source.connect(gain);gain.connect(context.destination);
   gain.gain.value=0;
   gain.gain.setTargetAtTime(this.level,context.currentTime,source.loop?.5:.005);
   source.onended=()=>{
    source.disconnect();gain.disconnect();
    if(this.playing.get(layer)?.source===source)this.playing.delete(layer);
   };
   source.start(0,source.loop?Math.random()*sample.duration:0);
   this.playing.set(layer,{source,gain});
  }catch{/* Device implementations may lack a supported sample rate. */}
 }
 paper(){this.start('paper');}
 sync(level:number){
  this.enabled=true;
  this.level=level;
  for(const layer of ['rain','fire','paper'] as const){
   if(!roomMix()[layer])this.end(layer);
   else if(layer!=='paper')this.start(layer);
   this.playing.get(layer)?.gain.gain.setTargetAtTime(level,this.context.currentTime,.18);
  }
 }
 stop(){
  this.enabled=false;
  for(const layer of this.playing.keys())this.end(layer);
 }
}
