import {say} from './study-shelf';

export const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>
 Object.assign(document.createElement(tag),{textContent:text,className});
export const button=(text:string,fn:()=>void,cls='')=>
 Object.assign(el('button',text,cls),{type:'button',onclick:fn});
export function meter(value:number,total:number,label:string){
 const bar=el('progress');
 bar.max=Math.max(total,1);bar.value=value;bar.setAttribute('aria-label',label);
 return bar;
}
export function dateLabel(time:number){
 return new Date(time).toLocaleString(say('ru','en'),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
}
export function intervalLabel(minutes:number){
 return minutes<60?Math.max(1,Math.round(minutes))+say(' мин',' min'):
  minutes<1440?Math.round(minutes/60)+say(' ч',' h'):Math.round(minutes/1440)+say(' д',' d');
}
