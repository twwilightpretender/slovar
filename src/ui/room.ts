import art from './platinum-desk.svg?raw';
import {collected,type Volume} from '../core/study-collection';
import './room.css';

// One illustration per shelf slot, in studyCollection order. The private
// “Bookbinding” and public “Mirror” volumes share a slot and a reward.
// The crop shows the same drawing in the detail pane as on the desk.
const rewards=[
 ['quill','Золотое перо','Golden quill','136 31 22 28'],
 ['tea','Чашка чая','Cup of tea','23 37 20 24'],
 ['ribbon','Шёлковая закладка','Silk bookmark','98 53 15 16'],
 ['notebook','Записная книжка','Pocket notebook','4 45 22 20'],
 ['globe','Глобус','Globe','10 6 22 26'],
 ['ivy','Плющ','Ivy','102 7 29 24'],
 ['stars','Звёздная подвеска','Star mobile','51 8 15 21'],
 ['hourglass','Песочные часы','Hourglass','134 9 23 23'],
 ['butterfly','Голубая бабочка','Blue butterfly','56 17 18 16'],
 ['clock','Каминные часы','Mantel clock','28 11 18 21'],
 ['tomes','Редкие тома','Rare books','145 33 20 25'],
 ['balloon','Воздушный шар','Hot air balloon','68 8 16 18'],
] as const;

export function createRoom(){
 const view=document.createElement('div');
 view.className='pd-desk';
 view.setAttribute('role','img');
 view.innerHTML=art;
 const drawing=view.querySelector('svg')!;
 const items=rewards.map(([key])=>drawing.querySelector<SVGGElement>('[data-piece='+key+']')!);
 function update(collection:Volume[],scene:number,english:boolean){
  view.dataset.scene=String(scene);
  const description=english?'Study overlooking the mountains. A ginger cat sleeps on books beside a lantern.':
    'Кабинет с видом на горы. У лампы на книгах спит рыжий кот.';
  const names:string[]=[];
  items.forEach((g,i)=>{
   const earned=!!collection[i]&&collected(collection[i]);
   g.style.display=earned?'':'none';
   if(earned)names.push(rewards[i][english?2:1]);
  });
  view.setAttribute('aria-label',[description,names.join(', ')].join(' ').trim());
 }
 function preview(index:number,english:boolean){
  const [,ru,en,bounds]=rewards[index];
  const icon=drawing.cloneNode(false) as SVGSVGElement;
  icon.setAttribute('viewBox',bounds);
  const piece=items[index].cloneNode(true) as SVGGElement;
  piece.style.display='';
  icon.append(piece);
  return {icon,name:english?en:ru};
 }
 return {view,update,preview};
}
