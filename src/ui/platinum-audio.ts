import {RoomAmbience,roomMix} from './room-ambience';
// Same original 16-bar score as Design Lab 0.9. Only runs while launcher is open.
const score=[
 [0,7,9,7,null,4],[2,null,4,7,null,null],[4,7,11,9,7,null],[2,4,2,0,null,null],
 [0,null,4,7,9,null],[11,9,7,null,4,null],[5,4,2,4,7,null],[2,null,0,null,null,null],
 [7,9,12,null,11,7],[9,null,7,4,null,null],[5,7,9,7,4,null],[2,4,5,null,2,null],
 [4,7,11,null,9,7],[5,null,4,2,null,null],[0,2,4,7,null,2],[0,null,null,null,null,null]];
const harmony=[[0,4,7],[2,5,9],[4,7,11],[0,4,7],[0,4,7],[4,7,11],[5,9,12],[0,4,7],[0,4,7],[4,7,11],[5,9,12],[2,5,9],[4,7,11],[5,9,12],[7,11,14],[0,4,7]];
export class MenuAudio{
 enabled=false;volume=.45;fx=false;
 private context?:AudioContext;private bus?:GainNode;private effects?:GainNode;
 private timer?:number;private next=0;private bar=0;private dark=false;private voices=new Set<OscillatorNode>();
 private ambience?:RoomAmbience;
 constructor(private visible:()=>boolean){
  document.addEventListener('visibilitychange',()=>this.sync());
  window.addEventListener('pd-room-mix',()=>this.sync());
  window.addEventListener('pd-room-paper',()=>{
   if(this.enabled&&this.visible()&&!document.hidden)this.ambience?.paper();
  });
 }
 async unlock(){try{if(!this.context){this.context=new AudioContext();this.ambience=new RoomAmbience(this.context);this.bus=this.context.createGain();this.bus.gain.value=0;this.bus.connect(this.context.destination);this.effects=this.context.createGain();this.effects.gain.value=this.volume*.22;this.effects.connect(this.context.destination);}if(this.context.state==='suspended')await this.context.resume();this.sync();}catch{this.enabled=false;this.fx=false;}}
 private voice(midi:number,time:number,duration:number,level:number,type:OscillatorType,bus:GainNode){
  const a=this.context!;const o=a.createOscillator(),g=a.createGain();o.type=type;o.frequency.value=440*2**((midi-69)/12);
  g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime(level,time+.018);g.gain.exponentialRampToValueAtTime(.0001,time+duration);
  o.connect(g);g.connect(bus);o.start(time);o.stop(time+duration+.02);this.voices.add(o);o.onended=()=>{this.voices.delete(o);o.disconnect();g.disconnect();};
 }
 private schedule(){const a=this.context,b=this.bus;if(!a||!b||!this.enabled||!this.visible()||document.hidden||a.state!=='running')return;
  const step=.48,bar=step*6;if(this.next<a.currentTime)this.next=a.currentTime+.06;
  while(this.next<a.currentTime+.32){const i=this.bar%score.length,t=this.next,root=this.dark?57:60;
   score[i].forEach((n,j)=>{if(n!==null)this.voice(root+12+n,t+j*step,.64,this.dark?.045:.032,this.dark?'triangle':'sine',b);});
   const h=harmony[i];this.voice(root-12+h[0],t,2.4,.035,'triangle',b);h.forEach((n,j)=>this.voice(root+n,t+j*step*1.5,1.3,.018,this.dark?'sine':'triangle',b));
   if(!this.dark&&i%2===0)this.voice(root+24+h[2],t+step*4,1.1,.009,'sine',b);this.next+=bar;this.bar++;
  }
 }
 stop(){this.ambience?.stop();this.stopMusic();}
 private stopMusic(){if(this.timer!==undefined){clearInterval(this.timer);this.timer=undefined;}const a=this.context,b=this.bus;if(a&&b){const t=a.currentTime;b.gain.cancelScheduledValues(t);b.gain.setTargetAtTime(0,t,.10);for(const o of this.voices){try{o.stop(t+.6);}catch{/* already ended */}}}}
 sync(){const a=this.context,b=this.bus;if(!a||!b)return;this.effects?.gain.setTargetAtTime(this.volume*.22,a.currentTime,.05);
  const dark=document.documentElement.dataset.theme==='dark';if(!this.enabled||!this.visible()||document.hidden||a.state!=='running'){this.stop();return;}
  this.ambience?.sync(this.volume);
  if(!roomMix().music){this.stopMusic();return;}
  if(this.timer!==undefined&&dark!==this.dark)this.stopMusic();
  b.gain.cancelScheduledValues(a.currentTime);b.gain.setTargetAtTime(this.volume,a.currentTime,.12);
  if(this.timer===undefined){this.dark=dark;this.bar=0;this.next=a.currentTime+.09;this.schedule();this.timer=window.setInterval(()=>this.schedule(),100);}
 }
 tone(){if(this.fx&&this.visible()&&this.context?.state==='running'&&this.effects&&this.volume>0)this.voice(81,this.context.currentTime+.005,.095,.07,'triangle',this.effects);}
}
