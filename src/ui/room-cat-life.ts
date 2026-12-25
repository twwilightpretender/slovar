import type {CatAction,Mood} from './cat-behavior';
import {favourite,holiday,learn,personalAction,readLife,secretScene,toys,type CatLife} from './cat-life';
import {readerStorage} from './reader-storage';
import {el,button} from './study-elements';
import additions from './cat-life.svg?raw';
import styles from './cat-life.css?inline';

const key='pd-cat-life-v1';
export const gifts=[
 ['fish',100,'Золотая рыбка','Golden fish','знакомых слов','known words','8 57 23 14'],
 ['compass',7,'Компас','Compass','дней занятий','study days','140 56 16 16'],
 ['heart',10,'Рубиновое сердце','Ruby heart','доверие','trust','91 58 13 13'],
] as const;
function load(){
 try{return readLife(readerStorage.getItem(key));}catch{return readLife(null);}
}

export function catLife(view:HTMLElement,input:HTMLInputElement,say:(ru:string,en:string)=>string){
 let life=load(),counts:number[]=[],trust=0,festival='',lampUntil=0,sessionOnly=false;
 const drawing=view.querySelector('svg')!;
 drawing.insertAdjacentHTML('beforeend',additions);
 const panel=el('details','','pd-cat-life'),title=el('summary');
 const label=el('label'),caption=el('span'),chooser=el('select');
 for(const id of ['',...toys])chooser.add(new Option('',id));
 label.append(caption,chooser);
 const favourites=el('p','','pd-cat-favourites'),help=el('p'),legend=el('strong'),list=el('ul');
 favourites.setAttribute('role','status');
 const festive=button('',()=>save({...life,festive:!life.festive}),'pd-sound-layer');
 const forget=button('',()=>save({...life,pinned:'',toys:[],habits:[]}));
 const suggest=button('',()=>{
  const names=say('Рыжик Персик Шафран Бублик Имбирь Пломбир','Ginger Peach Saffron Bagel Marmalade Biscuit')
   .split(' ').filter(name=>name!==input.value);
  input.value=names[Math.floor(Math.random()*names.length)];
  input.focus();input.select();
 });
 const buttons=el('section'),hint=el('p'),warning=el('p');
 buttons.append(suggest,forget);
 // The preview stylesheet leaves the document with the launcher dialog.
 panel.append(title,label,favourites,help,buttons,legend,list,festive,hint,warning,el('style',styles));
 const prizes=gifts.map(([id,,,,,,box])=>{
  const art=drawing.querySelector<SVGGElement>('[data-gift='+id+']')!;
  const icon=drawing.cloneNode(false) as SVGSVGElement;
  icon.setAttribute('viewBox',box);icon.setAttribute('aria-hidden','true');
  icon.append(art.cloneNode(true));
  const row=el('li'),text=el('span'),score=el('b');
  row.append(icon,text,score);list.append(row);
  return {art,row,text,score};
 });
 function render(){
  const labels={
   play:say('Закладка','Ribbon'),yarn:say('Клубок','Yarn'),catch:say('Ловля у окна','Window chase'),
   stretch:say('потягивается','stretching'),wash:say('умывается','washing paws'),
   walk:say('гуляет','walking'),watch:say('смотрит в окно','looking outside'),
   roll:say('переворачивается','rolling over'),arch:say('выгибает спинку','arching'),
   dream:say('дремлет','napping'),yawn:say('зевает','yawning'),
  };
  title.textContent=say('Привычки и подарки','Habits and gifts');
  caption.textContent=say('Любимая игрушка','Favourite toy');
  chooser.options[0].text=say('Выбирает кот','Let the cat choose');
  toys.forEach((v,i)=>{chooser.options[i+1].text=labels[v];});
  chooser.value=life.pinned;
  const toy=life.pinned||favourite(life.toys),habit=favourite(life.habits);
  const games={
   play:say('Любит играть с закладкой.','Loves the ribbon.'),
   yarn:say('Любит катать клубок.','Loves rolling yarn.'),
   catch:say('Любит охотиться у окна.','Loves chasing things by the window.'),
  };
  const game=toy?games[toy]:say('Пока выбирает игрушку.','Still choosing a toy.');
  const routine=habit?say('Чаще всего '+labels[habit]+'.','Favourite habit — '+labels[habit]+'.'):'';
  favourites.textContent=[game,routine].filter(Boolean).join(' ');
  help.textContent=say('Кот запоминает игры и действия, которые ты выбираешь чаще всего, и иногда повторяет их сам. Попробуй выбрать одно действие дважды.',
    'The cat remembers your favourite games and actions and sometimes repeats them on its own. Try the same action twice.');
  suggest.textContent=say('Предложить имя','Suggest a name');
  forget.textContent=say('Забыть привычки','Forget habits');
  forget.disabled=!life.pinned&&!life.toys.length&&!life.habits.length;
  legend.textContent=say('Подарки для кабинета','Gifts for the study');
  const progress=[counts[1]??0,counts[2]??0,trust];
  gifts.forEach(([,goal,ru,en,taskRu,taskEn],i)=>{
   const {art,row,text,score}=prizes[i],earned=progress[i]>=goal;
   art.style.display=earned?'':'none';
   row.toggleAttribute('data-earned',earned);
   text.replaceChildren(say(ru,en),el('small',say(taskRu,taskEn)));
   score.textContent=(earned?'✓ ':'')+Math.min(progress[i],goal)+' / '+goal;
  });
  festive.textContent=say('Украшать в праздники','Holiday decorations');
  festive.title=say('По московской дате','Uses the date in Moscow');
  festive.setAttribute('aria-pressed',String(life.festive));
  decorate(festival);
  hint.textContent=say('У фонаря два новых секрета. После вспышки почеши кота за ушком или дай ему угощение.',
    'The lantern hides two new secrets. After a flash, scratch an ear or offer a treat.');
  warning.hidden=!sessionOnly;
  warning.textContent=say('Настройки действуют до закрытия окна.','These settings last until the window closes.');
 }
 function save(next:CatLife){
  if(next===life)return;
  life=next;
  try{readerStorage.setItem(key,JSON.stringify(next));sessionOnly=false;}catch{sessionOnly=true;}
  render();
 }
 chooser.onchange=()=>save({...life,pinned:toys.find(id=>id===chooser.value)??''});
 function decorate(value:string){
  festival=value;
  if(life.festive&&value)view.dataset.festival=value;
  else delete view.dataset.festival;
 }
 function action(act:CatAction,called:boolean){
  if(called)save(learn(life,act));
  const now=performance.now();
  const scene=secretScene(act,now<lampUntil,!called);
  lampUntil=called&&act==='magic'?now+12_000:0;
  if(scene)view.dataset.secret=scene;
 }
 return {
  panel,action,
  update(points:number,progress?:number[]){trust=points;if(progress)counts=progress;render();},
  date(month:number,day:number){decorate(holiday(month,day));},
  leave(){lampUntil=0;},
  choose:(mood:Mood,last:CatAction[])=>personalAction(life,mood,last),
 };
}
