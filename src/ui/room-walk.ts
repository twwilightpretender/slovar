import walker from './room-walker.svg?raw';
import {coatId,paintCoat} from './cat-coat';

type Step='rise'|'arch'|'jump'|'walk'|'stand'|'away'|'peek'|'settle';
type Point={x:number;y:number};
const mix=(from:number,to:number,t:number)=>from+(to-from)*t;
const between=(lo:number,hi:number)=>mix(lo,hi,Math.random());

// Feet are in viewport coordinates. The full-screen layer lives inside the
// launcher, behind the controls on the floor, and never receives pointer events.
export function walkCat(view:HTMLElement,dialog:HTMLDialogElement,archOnly:boolean,called:boolean,done:()=>void){
 const box=view.getBoundingClientRect(),unit=box.width/168;
 const desk=(x:number,y:number):Point=>({x:box.x+x*unit,y:box.y+y*unit});
 const home=desk(66,46);
 const stage=document.createElement('div');
 stage.className='pd-cat-stage';
 stage.innerHTML=walker;
 const body=stage.querySelector('svg')!;
 const head=view.querySelector('.pd-cat-head')!;
 body.querySelector('.pd-striding-head')!.append(head.cloneNode(true));
 if(import.meta.env.MODE==='desktop'&&import.meta.env.VITE_PLATINUM_ROOM==='1')paintCoat(stage,coatId(view.dataset.coat));
 const spine=body.querySelector('.pd-striding-body')!;
 const legs=Array.from(body.querySelectorAll<SVGGElement>('[data-leg]'));
 const tail=body.querySelector('.pd-raised-tail')!;
 const peek=head.cloneNode(true) as SVGGElement;
 peek.classList.replace('pd-cat-head','pd-peek');
 // The glass already clips the drawing at the sill, just behind the books.
 view.querySelector('.pd-window-glass')!.append(peek);
 dialog.querySelector('.pd-books')!.after(stage);
 view.dataset.roaming='';
 const center=box.x+box.width/2;
 const side=center>innerWidth*.65?1:center<innerWidth*.35?-1:Math.random()<.5?-1:1;
 const edge=desk(side===1?145:23,59);
 const step=desk(side===1?91:53,59);
 const width=dialog.clientWidth,height=dialog.clientHeight;
 const outX=side===1?width+34*unit:-34*unit;
 const footer=dialog.querySelector('.pd-preview-label')!.getBoundingClientRect();
 const links=dialog.querySelectorAll('.pd-launch-main > :not([hidden])');
 const lastLink=Math.max(...Array.from(links,link=>link.getBoundingClientRect().bottom));
 const floorY=Math.min(height,footer.top)-3;
 const gap=floorY-lastLink;
 // If the shelf link reaches the footer, pass behind it like a piece of scenery.
 const floorUnit=Math.min(unit,Math.max(1.15,width/250),gap>=44?gap/36:1.45);
 const menu=dialog.querySelector('.pd-menu,.pd-choice')!.getBoundingClientRect();
 const margin=side===1?width-menu.right:menu.left;
 const narrow=margin<72*unit;
 const landingX=side===1?width-margin*.32:margin*.32;
 const landing={x:narrow?outX:landingX,y:floorY};
 const turn={x:width*(side===1?between(.1,.34):between(.66,.9)),y:floorY};
 const outside=narrow?{x:outX,y:edge.y+unit*10}:landing;

 // Distances set stride counts and duration together, so paws keep the same
 // pace on different screens. On narrow screens the descent happens offstage.
 const segments:{kind:Step;from:Point;to:Point;ms:number;direction:number;floor:boolean}[]=[];
 const pace=between(48,64);
 function add(kind:Step,from:Point,to:Point,ms:number,direction:number,floor=false){
  segments.push({kind,from,to,ms,direction,floor});
 }
 function walk(from:Point,to:Point,floor=false){
  const distance=to.x-from.x;
  add('walk',from,to,1000*Math.abs(distance)/(pace*(floor?floorUnit:unit)),Math.sign(distance),floor);
 }
 add('rise',home,home,420,1);
 if(archOnly){
  add('arch',home,home,between(1700,3200),1);
 }else{
  add('jump',home,step,390,side);
  walk(step,edge);
  add('stand',edge,edge,between(300,920),side);
  add('jump',edge,outside, narrow?550:850,side);
  walk(landing,turn,true);
  add('stand',turn,turn,between(480,1600),-side,true);
  walk(turn,{x:outX,y:floorY},true);
  add('away',home,home,called?between(500,1600):between(2500,105000),1);
  add('peek',home,home,between(1100,2300),1);
  add('jump',desk(66,61),home,450,1);
 }
 add('settle',home,home,360,1);

 let timer=0,stopped=false;
 function stop(){
  stopped=true;
  clearTimeout(timer);
  stage.remove();peek.remove();
  delete view.dataset.roaming;
 }
 function next(){
  const segment=segments.shift();
  if(!segment){stop();done();return;}
  const {kind,from,to,ms,direction,floor}=segment;
  const start=performance.now();
  view.dataset.roaming=kind;
  stage.dataset.step=kind;
  stage.classList.toggle('pd-floor',floor);
  stage.hidden=kind==='away'||kind==='peek';
  peek.style.display=kind==='peek'?'':'none';
  if(kind==='away'){timer=window.setTimeout(next,ms);return;}
  const descending=kind==='jump'&&to===landing;
  const arc=Math.min(48,13*unit);
  function paint(){
   if(stopped)return;
   if(!stage.isConnected||!dialog.open||document.hidden){stop();done();return;}
   const t=Math.min(1,(performance.now()-start)/ms);
   if(kind==='peek'){
    // Ears first, then eyes above the bindings.
    peek.setAttribute('transform','translate(0 '+Math.round(22-6*Math.min(1,t*6)-10*Math.min(1,Math.max(0,t*5-2)))+')');
   }else{
    const x=mix(from.x,to.x,t);
    const jump=kind==='jump'?4*t*(1-t):0;
    const crouch=kind==='rise'?1-t:kind==='settle'?t:0;
    const arch=kind==='arch'?Math.sin(t*Math.PI):0;
    // Let gravity accelerate the fall and gradually match the scale on the floor.
    const fall=descending?t*t:t;
    const pixel=floor?floorUnit:descending?mix(unit,floorUnit,fall):unit;
    const y=mix(from.y,to.y,fall)-arc*jump;
    const phase=Math.abs(x-from.x)/pixel*Math.PI/6;
    const bob=kind==='walk'?Math.round(Math.abs(Math.cos(phase))):0;
    const lift=bob+Math.round(4*arch);
    body.style.width=64*pixel+'px';
    body.style.transform='translate('+Math.round(x-32*pixel)+'px,'+Math.round(y-36*pixel)+'px) scale('+direction+','+(1-.36*crouch)+')';
    spine.setAttribute('transform','translate(0 '+(-lift)+')');
    tail.setAttribute('transform','rotate('+Math.round(-16*jump+8*Math.sin(t*7))+' 19 19)');
    legs.forEach((leg,i)=>{
     const rear=i%2===0;
     const a=phase+[0,Math.PI*.65,Math.PI,Math.PI*1.65][i];
     const dx=kind==='walk'?2.8*Math.sin(a):(rear?-1:1)*(4*jump+2*arch);
     const dy=kind==='walk'?-3*Math.max(0,Math.cos(a)):jump*(rear?-4:-1);
     leg.setAttribute('transform','translate('+Math.round(dx)+' '+Math.round(dy)+')');
    });
   }
   if(t===1)next();
   else timer=window.setTimeout(paint,kind==='jump'?33:55);
  }
  paint();
 }
 next();
 return stop;
}
