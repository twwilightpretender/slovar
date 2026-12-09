// A small bounded 2-D simulation, only active while the launcher is visible.
type Body={img:HTMLImageElement;x:number;y:number;vx:number;vy:number;w:number;h:number;angle:number;spin:number;bounds:number[]};
export function bounceBooks(a:Pick<Body,'x'|'y'|'w'|'h'|'vx'|'vy'>,b:Pick<Body,'x'|'y'|'w'|'h'|'vx'|'vy'>){
 const dx=b.x+b.w/2-a.x-a.w/2,dy=b.y+b.h/2-a.y-a.h/2;
   const ox=(a.w+b.w)/2-Math.abs(dx),oy=(a.h+b.h)/2-Math.abs(dy);
   if(ox<=0||oy<=0)return false;
   const horizontal=ox<oy,nx=horizontal?(dx>=0?1:-1):0,ny=horizontal?0:(dy>=0?1:-1);
   const shift=(horizontal?ox:oy)/2+.2;a.x-=nx*shift;a.y-=ny*shift;b.x+=nx*shift;b.y+=ny*shift;
   const v=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;if(v>0){const impulse=v*.9;a.vx-=impulse*nx;a.vy-=impulse*ny;b.vx+=impulse*nx;b.vy+=impulse*ny;}
 return true;
}
export class BookFlight{
 private frame=0;private last=0;private bodies:Body[]=[];private reduced=matchMedia('(prefers-reduced-motion: reduce)');
 private dialog:HTMLDialogElement;
 constructor(dialog:HTMLDialogElement){this.dialog=dialog;document.addEventListener('visibilitychange',()=>this.sync());this.reduced.addEventListener('change',()=>this.sync());}
 stop(){cancelAnimationFrame(this.frame);this.frame=0;this.last=0;}
 clear(){this.stop();this.bodies=[];}
 layout(images:HTMLImageElement[]){
  this.clear();
  for(const [i,img] of images.entries()){
   if(img.style.getPropertyValue('--flight-visible')!=='visible')continue;
   const bounds=(img.dataset.flightBounds||'').split(',').map(Number),w=parseFloat(img.style.getPropertyValue('--flight-width')),h=w*1.25;
   if(bounds.length!==4||bounds.some(x=>!Number.isFinite(x)))continue;
   const [l,t,r,b]=bounds;
   const x=Math.max(l,Math.min(r-w,parseFloat(img.style.getPropertyValue('--fx0')))),y=Math.max(t,Math.min(b-h,parseFloat(img.style.getPropertyValue('--fy0'))));
   const a=i*2.39996+.7,s=12+i%4*3;
   const body:Body={img,x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,w,h,angle:parseFloat(img.style.getPropertyValue('--r'))||0,spin:i%2?2:-2,bounds};
   this.bodies.push(body);
   img.onpointerdown=e=>{
    if(!this.running())return;
    const rect=img.getBoundingClientRect();let dx=rect.x+rect.width/2-e.clientX,dy=rect.y+rect.height/2-e.clientY;
    if(Math.hypot(dx,dy)<4){dx=body.vx||1;dy=body.vy||1;}
    const len=Math.hypot(dx,dy);body.vx=dx/len*170;body.vy=dy/len*170;body.spin=Math.max(-28,Math.min(28,dx*1.5));e.preventDefault();
   };
   this.paint(body);
  }
  this.sync();
 }
 private running(){return this.dialog.open&&this.dialog.dataset.motion!=='off'&&!this.reduced.matches&&!document.hidden;}
 sync(){if(!this.running()||!this.bodies.length){this.stop();return;}if(!this.frame)this.frame=requestAnimationFrame(this.tick);}
 private paint(b:Body){b.img.style.transform='translate3d('+b.x+'px,'+b.y+'px,0) rotate('+b.angle+'deg)';}
 private tick=(now:number)=>{
  this.frame=0;if(!this.running())return;
  const dt=this.last?Math.min(.035,(now-this.last)/1000):0;this.last=now;
  for(const b of this.bodies){
   const speed=Math.hypot(b.vx,b.vy);if(speed>24){const k=Math.max(24,speed*Math.exp(-dt*.75))/speed;b.vx*=k;b.vy*=k;}
   b.x+=b.vx*dt;b.y+=b.vy*dt;b.angle+=b.spin*dt;b.spin*=Math.exp(-dt*.8);if(Math.abs(b.spin)<.7)b.spin=b.spin<0?-1:1;
  }
  for(let i=0;i<this.bodies.length;i++)for(let j=i+1;j<this.bodies.length;j++){
   const a=this.bodies[i],b=this.bodies[j];if(a.bounds.join(',')!==b.bounds.join(','))continue;
   bounceBooks(a,b);
  }
  for(const b of this.bodies){
   const [l,t,r,d]=b.bounds;
   if(b.x<l){b.x=l;b.vx=Math.abs(b.vx);}if(b.x>r-b.w){b.x=r-b.w;b.vx=-Math.abs(b.vx);}
   if(b.y<t){b.y=t;b.vy=Math.abs(b.vy);}if(b.y>d-b.h){b.y=d-b.h;b.vy=-Math.abs(b.vy);}
   b.angle=Math.max(-16,Math.min(16,b.angle));if(Math.abs(b.angle)>=16)b.spin=-Math.sign(b.angle)*Math.max(1,Math.abs(b.spin));
   this.paint(b);
  }
  this.frame=requestAnimationFrame(this.tick);
 };
}
