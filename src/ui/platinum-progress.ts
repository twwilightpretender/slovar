import {studyCorner} from './room-studio';
import {studioEnabled} from './room-mode';
import {readerStorage,isProfileStorageEvent,isReaderStorageEvent} from './reader-storage';
import {finishes as rooms,woodKey as sceneKey,designKey,recordKey,availableFinish as availableScene} from '../core/room-record';
import {collected,studyCollection,type Volume} from '../core/study-collection';
import {catalogAvailable,flashcardsAvailable,isStudyStorageKey,platinumPreference,readFlashcards} from '../private/profile-storage';
import {countNotes} from './reader-research-store';
import {studyTransfer} from './study-transfer';
import {button,el,meter} from './study-elements';
import {sprite} from './platinum-sprites';
import {createRoom} from './room';
import {calendarPanel,progressSummary,type ProgressSummary} from './platinum-progress-calendar';
import './platinum-progress.css';

const palette=['#a74432','#17676b','#7b4a75','#384c84','#487052','#924c32','#88434b','#485387','#1d6668','#824576','#456141','#8c472d'];
// Gold tooling for the twelve miniature bindings. Each path is an original
// 12 × 12 pixel stamp. The accessible name is on the enclosing button.
const stamps=[
 'M8 0h4v4h-2v2H8v2H5v1H3v2H2v1H0v-2h1V9h1V6h1V4h2V2h3z M9 2v1H8v1H7v1H6v1H5v1H4v1h2V7h1V6h1V5h1V4h1V2z',
 'M0 1h5v1h2V1h5v9H8v1H4v-1H0zM1 3v6h3v1h1V4H4V3zm10 0H8v1H7v6h1V9h3z',
 'M1 0h7v1h2v2h1v9H1zM3 2v2h4V2zm0 4v1h6V6zm0 3v1h4V9z',
 'M2 0h9v12H2v-2H0V8h2V7H0V5h2V4H0V2h2zM4 2v8h1V2zm3 1v2h2V3z',
 'M2 0h5v1h2v2h1v4H9v2h1v1h2v2H9v-1H8v-1H7V9H2V8H1V7H0V2h2zM3 2v1H2v3h1v1h4V6h1V3H7V2z',
 'M2 0h8v2H7v7h2v1h1v2H2v-2h1V9h2V2H2zM0 3h2v2H0zm10 0h2v2h-2z',
 'M0 1h8v6H5L2 10V7H0zM9 4h3v6h-2v2l-3-2H5V8h4z',
 'M0 5h1V4h1V3h1V2h1V1h1v10H4v-1H3V9H2V8H1V7H0zM7 1h1v1h1v1h1v1h1v1h1v2h-1v1h-1v1H9v1H8v1H7z',
 'M5 0h2v2h3v1h1v2h1v4h-2V6H9V5H7v2H5V6H4V5H3V4H2V3h1V2h1V1h1zM0 5h2v3h2v1h3v2H3v-1H1V9H0z',
 'M5 0h2v2H5zm0 10h2v2H5zM0 5h2v2H0zm10 0h2v2h-2zM4 3h4v1h1v4H8v1H4V8H3V4h1zM1 1h2v2H1zm8 0h2v2H9zM1 9h2v2H1zm8 0h2v2H9z',
 'M0 0h3v10H0zm4 1h3v9H4zm4 0h2v2h1v4h1v3h-2V8H9V4H8zM0 11h12v1H0z',
 'M5 0h2v2h2v1h2v1h1v1H0V4h1V3h2V2h2zM1 6h2v4H1zm4 0h2v4H5zm4 0h2v4H9zM0 11h12v1H0z',
];
const getScene=()=>{
 if(!flashcardsAvailable())return 0;
 try{return Number(readerStorage.getItem(sceneKey));}catch{return 0;}
};

function volumes(notes:number|null){
 const cards=readFlashcards();
 return {collection:studyCollection(cards,notes,!catalogAvailable()),summary:progressSummary(cards)};
}
const studyChanged=({key}:StorageEvent)=>isStudyStorageKey(key)||isProfileStorageEvent(key,sceneKey,designKey,recordKey)||
 (isReaderStorageEvent(key)&&key?.includes('reader-known-v1:'));

export function launcherRoom(dialog:HTMLDialogElement,english:()=>boolean){
 const room=createRoom(dialog);
 let collection:Volume[]=[],summary:ProgressSummary|undefined;
 let revision=0;
 const studio=studioEnabled()?studyCorner(dialog,room.view,()=>{
  const earned=collection.filter(collected).length;
  return {english:english(),scene:availableScene(getScene(),earned),earned,ornaments:room.ornaments(collection,english())};
 },render):undefined;
 function render(){
  const total=collection.filter(collected).length;
  const scene=availableScene(getScene(),total);
  const en=english(),design=room.update(collection,scene,en,summary?.counts);
  if(design)studio?.update(en,summary?.counts[1],scene,design);
 }
 async function refresh(){
  if(!flashcardsAvailable())return;
  const ticket=++revision;
  const notes=await countNotes().catch(()=>null);
  if(ticket!==revision||!dialog.open)return;
  try{({collection,summary}=volumes(notes));}catch{collection=[];summary=undefined;}
  render();
 }
 window.addEventListener('storage',e=>{if(dialog.open&&studyChanged(e))void refresh();});
 if(studio)for(const event of ['pd-study-restored','platinum-study-saved','reader-known-changed']){
  window.addEventListener(event,()=>{if(dialog.open)void refresh();});
 }
 return {view:room.view,art:studio?.corner??room.view,studio:studio?.action,render,refresh};
}

function openCollection(english:boolean,onClose?:()=>void){
 const lang=english?1:0,say=(ru:string,en:string)=>english?en:ru;
 const dialog=el('dialog');dialog.id='pd-collection';dialog.setAttribute('aria-labelledby','pd-collection-title');
 dialog.dataset.motion=document.getElementById('pd-launcher')?.dataset.motion??
  (platinumPreference('pd-motion','1')==='1'?'on':'off');
 dialog.lang=english?'en':'ru';
 const room=createRoom(dialog);
 const head=el('header'),title=el('h2',import.meta.env?.MODE==='desktop'?say('Мой прогресс','My progress'):say('Моя полка','My bookshelf'),'pd-ui-label');
 title.id='pd-collection-title';
 head.append(title,button(say('Закрыть','Close'),()=>dialog.close()));
 const body=el('div','','pd-volumes'),detail=el('section','','pd-volume-detail'),level=el('p','','pd-collection-rank');
 const scenes=el('div','','pd-shelf-scenes');
 detail.setAttribute('aria-live','polite');detail.setAttribute('aria-atomic','true');
 const hint=el('p',say('Каждая книга добавляет предмет в кабинет. За 3, 7 и 12 книг откроются новые цвета дерева.',
  'Each book adds an item to your study. Unlock wood colours at 3, 7 and 12 books.'),'pd-shelf-hint');
 dialog.append(head,room.view);
 const calendar=calendarPanel(dialog,english,room.prizeIcon);
 dialog.append(level,body,detail,scenes,hint);
 let summary:ProgressSummary;
 let selected=-1,notes:number|null=null,scene=getScene(),collection:Volume[]=[];
 function select(index:number){
  selected=index;
  const v=collection[index],won=collected(v);
  for(const [i,b] of [...body.children].entries())b.setAttribute('aria-pressed',String(index===i));
  const line=el('div');
  line.append(el('h3',v.title[lang]),el('span',won?say('В коллекции','Collected'):v.count===null?'…':v.count+' / '+v.goal));
  const bar=meter(Math.min(v.goal,v.count??0),v.goal,v.title[lang]);
  const {icon,name}=room.preview(index,english);
  const reward=el('p','','pd-room-reward');
  reward.append(icon,el('span',(won?say('В кабинете · ','In your study · '):say('Награда · ','Reward · '))+name));
  detail.replaceChildren(line,bar,el('p',v.task[lang]),reward);
 }
 function updateRoom(){
  const current=availableScene(scene,collection.filter(collected).length);
  room.update(collection,current,english,summary.counts);
  dialog.dataset.scene=String(current);
  for(const [i,b] of [...scenes.children].entries())b.setAttribute('aria-pressed',String(i===current));
 }
 function draw(){
  const toggle=dialog.querySelector<HTMLButtonElement>('.pd-calendar-toggle')!;
  try{
   ({collection,summary}=volumes(notes));
   toggle.hidden=false;calendar(summary);
  }
  catch{
   level.textContent=say('Не удалось прочитать данные карточек.','Could not read your study data.');
   toggle.hidden=true;dialog.removeAttribute('data-calendar');dialog.querySelector<HTMLElement>('#pd-calendar')!.hidden=true;
   room.update([],0,english);body.replaceChildren();detail.replaceChildren();scenes.replaceChildren();return;
  }
  const total=collection.filter(collected).length;
  const ranks=[['Ученик','Apprentice'],['Читатель','Reader'],['Книгочей','Bookworm'],['Хранитель','Curator'],['Библиотекарь','Librarian']];
  const rank=Math.floor(total/3);
  level.replaceChildren(el('strong',ranks[rank][lang],'pd-ui-label'),el('span',say('Собрано книг','Books collected')+'  '+total+' / '+collection.length));
  if(selected<0)selected=Math.max(0,collection.findIndex(v=>!collected(v)));
  for(const [i,v] of collection.entries()){
   let book=body.children[i] as HTMLButtonElement|undefined;
   if(!book){
    book=button('',()=>{
     window.dispatchEvent(new Event('pd-room-paper'));
     select(i);
    },'pd-volume');
    const cover=el('span');
    cover.innerHTML='<svg viewBox="0 0 12 12" aria-hidden="true" shape-rendering="crispEdges"><path fill="currentColor" fill-rule="evenodd" d="'+stamps[i]+'"/></svg>';
    cover.style.setProperty('--binding',palette[i]);
    book.append(cover);body.append(book);
    book.onkeydown=e=>{
     const step=({ArrowLeft:-1,ArrowRight:1,ArrowUp:-6,ArrowDown:6} as Record<string,number>)[e.key];
     if(!step)return;
     e.preventDefault();const next=i+step;
     if(next>=0&&next<collection.length){select(next);(body.children[next] as HTMLButtonElement).focus();}
    };
   }
   const won=collected(v);
   book.title=v.title[lang];
   book.setAttribute('aria-label',book.title+' · '+(won?say('В коллекции','Collected'):v.task[lang]));
   book.classList.toggle('earned',won);
  }
  select(selected);
  for(const [i,[threshold,ru,en]] of rooms.entries()){
   let b=scenes.children[i] as HTMLButtonElement|undefined;
   if(!b){
    b=button('',()=>{
     scene=i;updateRoom();
     try{readerStorage.setItem(sceneKey,String(i));}catch{/* The shelf still works without storage. */}
    });
    scenes.append(b);
   }
   b.disabled=threshold>total;
   b.textContent=say(ru,en)+(b.disabled?' · '+threshold:'');
  }
  updateRoom();
 }
 if(catalogAvailable())dialog.append(studyTransfer(english,draw));
 const sync=(e:StorageEvent)=>{
  if(studyChanged(e)){scene=getScene();draw();}
 };
 window.addEventListener('storage',sync);
 dialog.addEventListener('close',()=>{
  window.removeEventListener('storage',sync);
  room.dispose();
  dialog.remove();onClose?.();
 },{once:true});
 document.body.append(dialog);draw();dialog.showModal();
 // Count only, never load or transmit actual research notes.
 void countNotes().then(n=>{if(dialog.open){notes=n;draw();}}).catch(()=>{
  if(dialog.open)hint.textContent=say('Не удалось проверить заметки читалки.','Reader note count unavailable.');
 });
}

export function createProgressButton(english:boolean,onClose?:()=>void){
 const b=button('',()=>openCollection(english,onClose),'pd-progress-button pd-ui-label');
 b.innerHTML=sprite('library');
 b.append(el('span',import.meta.env?.MODE==='desktop'?(english?'My progress':'Мой прогресс'):(english?'My bookshelf':'Моя полка')));
 b.setAttribute('aria-haspopup','dialog');
 if(!flashcardsAvailable())b.hidden=true;
 return b;
}
