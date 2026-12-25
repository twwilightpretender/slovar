import art from './platinum-desk.svg?raw';
import {collected,type Volume} from '../core/study-collection';
import {platinumPreference,savePlatinumPreference} from '../private/profile-storage';
import {moscowWindow,type WindowMode} from './room-window';
import {playPurr,stopPurr} from './room-purr';
import {launcherCat} from './room-cat';
import seasons from './room-seasons.svg?raw';
import medals from './room-prizes.svg?raw';
import {prizes} from './platinum-progress-model';
import {studioEnabled} from './room-mode';
import {decorateDesk,type Ornament} from './room-studio';
import {gifts} from './room-cat-life';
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

const modes=[
 ['auto','Как сейчас','As now'],
 ['day','Всегда день','Always day'],
 ['evening','Всегда вечер','Always evening'],
] as const;
let nextRoom=0;
let sessionMode:WindowMode|undefined;
const windowMode=()=>sessionMode??(platinumPreference('pd-window','auto') as WindowMode);

export function createRoom(dialog:HTMLDialogElement){
 const view=document.createElement('div');
 view.className='pd-desk';
 view.innerHTML=art.replaceAll('pd-window-mask','pd-window-mask-'+(++nextRoom));
 const drawing=view.querySelector('svg')!;
 drawing.querySelector('[data-piece=tomes]')!.insertAdjacentHTML('beforebegin',seasons);
 drawing.insertAdjacentHTML('beforeend',medals);
 const awards=prizes.map(([key])=>drawing.querySelector<SVGGElement>('[data-prize='+key+']')!);
 const items=rewards.map(([key])=>drawing.querySelector<SVGGElement>('[data-piece='+key+']')!);
 drawing.removeAttribute('aria-hidden');
 drawing.setAttribute('role','img');

 const cat=document.createElement('button');
 cat.type='button';
 cat.className='pd-pet-cat';
 const choice=document.createElement('label');
 choice.className='pd-window-choice';
 choice.innerHTML='<span class="pd-window-plaque" aria-hidden="true"><svg viewBox="0 0 16 16" shape-rendering="crispEdges"><path fill="currentColor" d="M1 3h2V1h10v2h2v12H1zm2 10h4V8H3zm6 0h4V8H9zM3 6h4V3H4v1H3zm6 0h4V4h-1V3H9z"/></svg><span></span><i></i></span>';
 const select=document.createElement('select');
 for(const [key] of modes)select.add(new Option('',key));
 choice.append(select);
 view.append(cat,choice);

 const lifetime=new AbortController();
 let clock:number|undefined,petTimer:number|undefined;
 const launcher=dialog.id==='pd-launcher',furnished=studioEnabled();
 const isVisible=()=>dialog.open&&!document.hidden&&view.isConnected&&
  !(launcher&&document.querySelector('#pd-collection[open],#settings[open],#pd-support[open],#pd-studio[open],#pd-tutor[open]'));
 const soundOn=()=>platinumPreference('pd-sound','0')==='1';
 const clearPet=()=>{
  clearTimeout(petTimer);
  delete view.dataset.pet;
 };
 const purr=()=>void playPurr(()=>isVisible()&&soundOn());
 const companion=launcher?launcherCat(view,dialog,cat,clearPet,purr,lifetime.signal):undefined;
 cat.onclick=event=>{
  if(!isVisible()||companion?.touch(event))return;
  const bounds=view.getBoundingClientRect();
  const leanLeft=event.detail>0&&event.clientX<bounds.left+bounds.width*(76/168);
  view.style.setProperty('--pd-pet-lean',leanLeft?'-1px':'1px');
  const pose=view.dataset.pet;
  view.dataset.pet=pose==='lean'?'flick':'lean';
  clearTimeout(petTimer);
  petTimer=window.setTimeout(clearPet,1500);
  purr();
 };

 function updateWindow(){
  const mode=windowMode();
  const {month,day,phase,season,weather,colors,lamps,stars,clouds,frost,snow,storm}=moscowWindow(new Date(),mode);
  companion?.date?.(month,day);
  Object.assign(view.dataset,{phase,season,weather,snow});
  view.toggleAttribute('data-storm',storm);
  for(const [name,value] of colors)view.style.setProperty(name,value);
  for(const [name,value] of Object.entries({lamps,stars,clouds,frost})){
   view.style.setProperty('--pd-window-'+name,value.toFixed(3));
  }
  select.value=mode;
  select.title=select.getAttribute('aria-label')+' · '+select.selectedOptions[0].text;
 }
 select.onchange=()=>{
  sessionMode=select.value as WindowMode;
  savePlatinumPreference('pd-window',sessionMode);
  window.dispatchEvent(new Event('pd-window-change'));
 };

 function tick(){
  updateWindow();
  clock=window.setTimeout(tick,60_000-Date.now()%60_000);
 }
 function syncVisibility(){
  clearTimeout(clock);
  clock=undefined;
  const visible=isVisible();
  view.toggleAttribute('data-room-active',visible);
  if(visible){
   tick();
  }else{
   clearPet();
   stopPurr();
  }
  companion?.sync(visible);
 }
 const dialogObserver=new MutationObserver(syncVisibility);
 dialogObserver.observe(dialog,{attributes:true,attributeFilter:['open','data-motion','data-screen']});
 if(launcher){
  // showModal focuses the launcher before the observer sees its open attribute.
  // Only nested windows need this extra sync, or the greeting resets immediately.
  const overlay=(event:Event)=>{
   if(!dialog.open||!(event.target instanceof Element)||!event.target.closest('#pd-collection,#settings,#pd-support,#pd-studio,#pd-tutor'))return;
   if(isVisible()!==view.hasAttribute('data-room-active'))syncVisibility();
  };
  document.addEventListener('focusin',overlay,{signal:lifetime.signal});
  document.addEventListener('close',overlay,{signal:lifetime.signal,capture:true});
 }
 document.addEventListener('visibilitychange',syncVisibility,{signal:lifetime.signal});
 window.addEventListener('pd-window-change',updateWindow,{signal:lifetime.signal});
 window.addEventListener('storage',e=>{
  if(e.key==='pd-window'||e.key===null){sessionMode=undefined;updateWindow();}
  if((e.key==='pd-sound'||e.key===null)&&!soundOn())stopPurr();
 },{signal:lifetime.signal});

 function update(collection:Volume[],scene:number,english:boolean,counts:number[]=[]){
  view.dataset.scene=String(scene);
  const description=furnished?(english?'Study overlooking Moscow and the mountains. A cat rests beside the lantern.':
    'Кабинет с видом на Москву и горы. У лампы отдыхает кот.'):english?'Study overlooking Moscow and the mountains. A ginger cat rests on books beside a lantern.':
    'Кабинет с видом на Москву и горы. У лампы отдыхает рыжий кот.';
  const catLabel=english?'Pet the cat':'Погладить кота';
  cat.setAttribute('aria-label',catLabel);
  cat.title=catLabel;
  companion?.update(english,counts);
  choice.querySelector('.pd-window-plaque span')!.textContent=english?'Moscow':'Москва';
  select.setAttribute('aria-label',english?'Moscow window':'Московское окно');
  for(const [index,[,ru,en]] of modes.entries())select.options[index].text=english?en:ru;
  const names:string[]=[];
  items.forEach((g,i)=>{
   const earned=!!collection[i]&&collected(collection[i]);
   g.style.display=earned?'':'none';
  });
  awards.forEach((g,i)=>{
   const earned=(counts[i]??0)>=prizes[i][1];
   g.style.display=earned?'':'none';
  });
  const design=furnished?decorateDesk(view):undefined;
  if(!furnished){
   view.toggleAttribute('data-ledge',[0,10].some(i=>collection[i]&&collected(collection[i])));
   view.toggleAttribute('data-hourglass',!!collection[7]&&collected(collection[7]));
  }
  const visible=(g:SVGGElement)=>g.style.display!=='none'&&!g.hasAttribute('data-put-away');
  items.forEach((g,i)=>{if(visible(g))names.push(rewards[i][english?2:1]);});
  awards.forEach((g,i)=>{if(visible(g))names.push(prizes[i][english?5:4]);});
  drawing.setAttribute('aria-label',[description,names.join(', ')].join(' ').trim());
  updateWindow();
  if(!soundOn())stopPurr();
  return design;
 }
 function preview(index:number,english:boolean){
  const [,ru,en,bounds]=rewards[index];
  return {icon:crop(items[index],bounds),name:english?en:ru};
 }
 function prizeIcon(index:number){
  return crop(awards[index],prizes[index][8]);
 }
 function crop(target:SVGGElement,bounds:string){
  const icon=drawing.cloneNode(false) as SVGSVGElement;
  icon.setAttribute('viewBox',bounds);
  icon.setAttribute('aria-hidden','true');
  icon.removeAttribute('aria-label');
  icon.removeAttribute('role');
  const piece=target.cloneNode(true) as SVGGElement;
  piece.style.display='';
  piece.removeAttribute('data-put-away');
  icon.append(piece);
  return icon;
 }
 function ornaments(collection:Volume[],en:boolean):Ornament[]{
  const list:Ornament[]=[];
  function add(id:string,name:string,task:string,bounds:string,g:SVGGElement|null){
   if(g)list.push({id,name,task,earned:g.style.display!=='none',icon:crop(g,bounds)});
  }
  rewards.forEach(([id,ru,eng,bounds],i)=>add(id,en?eng:ru,collection[i]?.task[en?1:0]??'',bounds,items[i]));
  prizes.forEach((p,i)=>add(p[0],p[en?5:4],p[en?7:6],p[8],awards[i]));
  for(const [id,goal,ru,eng,hint,task,bounds] of gifts){
   add(id,en?eng:ru,goal+' '+(en?task:hint),bounds,drawing.querySelector('[data-gift='+id+']'));
  }
  return list;
 }
 function dispose(){
  dialogObserver.disconnect();
  lifetime.abort();
  syncVisibility();
 }
 return {view,update,preview,prizeIcon,ornaments,dispose};
}
