import {activityCalendar,activityLevel,calendarRange,localDate,prizes,vocabularyCount} from './platinum-progress-model';
import {manualLanguage,type Flashcard} from '../core/flashcards';
import {isGrammar} from '../core/study';
import {getPosition,readActivity,shelfId} from './reader-shelf-store';
import {libraryKey,parseReaderLibrary} from './reader-files';
import {readerStorage} from './reader-storage';
import {button,el,meter} from './study-elements';
import type {ReadingTime} from './reader-shelf-model';

export function progressSummary(cards:Flashcard[]){
 let readings:ReadingTime[]=[],finished=0,partial=false;
 try{readings=readActivity();}catch{partial=true;}
 try{
  const {documents}=parseReaderLibrary(readerStorage.getItem(libraryKey));
  for(const id of new Set(documents.map(shelfId))){
   try{if(getPosition(id)?.finished){finished=1;break;}}catch{partial=true;}
  }
 }catch{partial=true;}
 const marks=new Map<string,string[]>();
 for(const code of ['en','fr','de']){
  try{
   const data:unknown=JSON.parse(readerStorage.getItem('reader-known-v1:'+code)??'[]');
   if(Array.isArray(data)&&data.every(w=>typeof w==='string'))marks.set(code,data);
   else partial=true;
  }catch{partial=true;}
 }
 const history=activityCalendar(cards,readings);
 const words=vocabularyCount(cards,marks,c=>isGrammar(c)?null:manualLanguage(c.sourceId)??'other');
 return {history,partial,counts:[finished,words,history.active]};
}

export type ProgressSummary=ReturnType<typeof progressSummary>;

export function calendarPanel(dialog:HTMLDialogElement,english:boolean,icon:(index:number)=>SVGSVGElement){
 const say=(ru:string,en:string)=>english?en:ru;
 const lang=say('ru','en');
 const main=el('section','','pd-calendar'),range=el('strong'),readout=el('p','','pd-calendar-date');
 main.id='pd-calendar';main.hidden=true;
 const opener=button('',()=>{
  main.hidden=!main.hidden;
  dialog.toggleAttribute('data-calendar',!main.hidden);
  label();
  if(!main.hidden)draw();
 },'pd-calendar-toggle');
 opener.setAttribute('aria-controls',main.id);
 const weekday=el('div','','pd-calendar-weekdays'),grid=el('div','','pd-calendar-grid');
 for(const day of (english?'Mo Tu We Th Fr Sa Su':'Пн Вт Ср Чт Пт Сб Вс').split(' '))weekday.append(el('span',day));
 weekday.setAttribute('aria-hidden','true');
 const chart=el('div','','pd-calendar-chart');chart.append(weekday,grid);
 const rewards=el('section','','pd-prizes');
 const previous=button('‹',()=>{offset++;draw();});
 previous.setAttribute('aria-label',say('Предыдущие 12 недель','Previous 12 weeks'));
 const next=button('›',()=>{if(offset)offset--;draw();});
 next.setAttribute('aria-label',say('Следующие 12 недель','Next 12 weeks'));
 const controls=el('div','','pd-calendar-steps');
 const today=button(say('Сегодня','Today'),()=>{offset=0;draw();});
 controls.append(range,previous,today,next);
 const legend=el('p','','pd-calendar-key');legend.append(say('Меньше','Less'));
 for(let i=0;i<5;i++){
  const swatch=el('i');swatch.dataset.level=String(i);legend.append(swatch);
 }
 legend.append(say('Больше','More'));
 readout.setAttribute('role','status');
 const description=el('small',say('1 балл за оценку или минуту чтения. Квадраты темнеют при 1, 5, 15 и 30 баллах. Выбери день, чтобы узнать подробности.',
 'One point per rating or minute read. Cells darken at 1, 5, 15 and 30 points. Select a day for details.'));
 const note=el('small',say('Дни рассчитаны по сохранённой истории. Карточка хранит до 21 дня занятий в тематическом наборе и до 90 дней в личном. Слова считаются один раз для каждого языка. После «Снова» слово вернётся в зачёт при следующем успешном ответе.',
 'Days reflect saved history. Each topic card stores up to 21 study days and each personal card up to 90. Words count once per language. After “Again” a successful recall counts the word again.'));
 const warning=el('p',say('Некоторые записи недоступны. Показаны доступные данные.','Some records were unavailable. Showing available data.'));
 main.append(controls,chart,readout,legend,description,warning,rewards,note);
 dialog.append(opener,main);
 let offset=0,data:ProgressSummary;
 function label(){
  opener.textContent=main.hidden?say('Календарь занятий','Study calendar')+'  ·  '+say('дней ','days ')+data.history.active:say('‹ Вернуться к коллекции','‹ Back to collection');
  opener.setAttribute('aria-expanded',String(!main.hidden));
 }
 function draw(){
  const {days,date,first}=data.history;
  const dates=calendarRange(date,offset);
  const end=offset?dates[83]:date;
  const compact=new Intl.DateTimeFormat(lang,{month:'short',day:'numeric'});
  const full=new Intl.DateTimeFormat(lang,{month:'short',day:'numeric',year:'numeric'});
  range.textContent=(dates[0].getFullYear()===end.getFullYear()?compact:full).format(dates[0])+' – '+full.format(end);
  next.disabled=today.disabled=!offset;
  previous.disabled=localDate(dates[0])<=first;
  const cells:HTMLButtonElement[]=[];
  let active:HTMLButtonElement|undefined;
  function show(item:HTMLButtonElement){
   if(active){
    active.tabIndex=-1;
    active.setAttribute('aria-pressed','false');
   }
   item.tabIndex=0;
   item.setAttribute('aria-pressed','true');
   readout.textContent=item.title;
   active=item;
  }
  grid.replaceChildren();
  for(const d of dates){
   if(localDate(d)>localDate(date))break;
   const day=localDate(d),values=days.get(day)??{reviews:0,ms:0};
   const cell=button('',()=>show(cell),'pd-day');
   const minutes=values.ms<60000&&values.ms>0?'<1':String(Math.floor(values.ms/60000));
   cell.title=full.format(d)+' · '+say('оценок ','ratings ')+values.reviews+' · '+minutes+say(' мин чтения',' min read');
   cell.setAttribute('aria-label',cell.title);
   cell.dataset.level=String(activityLevel(values));cell.dataset.day=day;
   cell.tabIndex=-1;cell.setAttribute('aria-pressed','false');
   cell.onfocus=()=>show(cell);
   const i=cells.length;
   cell.onkeydown=e=>{
    const jump=({ArrowLeft:i-7,ArrowRight:i+7,ArrowDown:i+1,ArrowUp:i-1,Home:0,End:cells.length-1} as Record<string,number>)[e.key];
    if(jump===undefined)return;
    e.preventDefault();cells[jump]?.focus({preventScroll:true});
   };
   cells.push(cell);grid.append(cell);
  }
  show(cells.at(-1)!);
  warning.hidden=!data.partial;
  rewards.replaceChildren();
  for(const [index,[id,goal,ru,en,prizeRu,prizeEn,taskRu,taskEn]] of prizes.entries()){
   const count=data.counts[index],won=count>=goal;
   const row=el('article');
   row.dataset.award=id;row.classList.toggle('pd-earned',won);
   const picture=icon(index),info=el('div');
   const name=say(ru,en);
   info.append(el('strong',name+' · '+(won?say('Получено','Earned'):count+' / '+goal)),el('p',say(taskRu,taskEn)),meter(count,goal,name),el('b',say(prizeRu,prizeEn)));
   row.append(picture,info);
   rewards.append(row);
  }
 }
 return (value:ProgressSummary)=>{
  data=value;
  label();
  if(!main.hidden)draw();
 };
}
