export type CatGame='feather'|'brush';

// A pendulum's cord is always taut. For an untimed turn the slider controls
// the same arc, with the centre notch directly above the raised paw.
export function featherPoint(position:number){
 const theta=Math.max(-1,Math.min(position,1))*.55;
 const dx=Math.round(36*Math.sin(theta));
 return {x:94+dx,y:Math.round(36*Math.cos(theta)),ready:Math.abs(dx)<=6};
}
export function swing(elapsed:number,score:number){
 return Math.cos(elapsed*2*Math.PI/(3700-350*score));
}
export function fireflyVisit(phase:string|undefined,storm:boolean,last:readonly string[],chance=Math.random()){
 return !storm&&(phase==='dusk'||phase==='night')&&chance<.072&&
  !last.some(a=>['firefly','letter','comet','knead'].includes(a));
}
