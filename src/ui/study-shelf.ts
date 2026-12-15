import {lessons,lessonId,newToday,type milestones,type Lesson} from '../core/study';
import {catalogAvailable,platinumPreference,savePlatinumPreference} from '../private/profile-storage';
import {type Direction,type Flashcard,isDue,isNew} from '../core/flashcards';
import {launcherCovers} from './platinum-covers';
import {uiEnglish} from './locale';

export const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>Object.assign(document.createElement(tag),{textContent:text,className});
const books=launcherCovers().map(b=>b.url);
export function book(index:number){
 const img=el('img','','pd-cover');
 img.alt='';img.src=books[index%books.length];return img;
}

export const shelfState=()=>({language:'',kind:'',level:'',query:'',page:0,limit:Number(platinumPreference('pd-new-limit','10'))});
export const normalized=(text:string)=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ς/g,'σ');
const searchKeys=new Map<Lesson,string>();
function searchKey(l:Lesson){
 let key=searchKeys.get(l);
 if(key===undefined){
  key=normalized([l.title,...l.items.flat()].join(' '));
  searchKeys.set(l,key);
 }
 return key;
}
const titles=['Français','Deutsch','English','Latina','Ἑλληνική'];
const codes=['fr','de','en','la','grc'];
// Presentation order is independent of the slot codes stored in profiles.
const paths={
 modern:[25,19,26,7,3,1,13,20,21,22,2,5,4,6,8,9,10,11,12,23,24,14,16,15,17,18],
 classical:[19,25,7,1,3,13,2,4,5,6,20,21,8,9,10,11,12,14,16,15,17,18,22,24,26,23],
};
function order(l:Lesson){
 if(l.code.length===2)return 0;
 const route=l.language==='la'||l.language==='grc'?paths.classical:paths.modern;
 return l.level*100+(l.grammar?2:route.indexOf(Number(l.code.slice(1))));
}

export function shelf(saved:ReadonlyMap<string,Flashcard>,badgesInfo:ReturnType<typeof milestones>,start:(lesson:Lesson)=>void,open:boolean,now:number,state:ReturnType<typeof shelfState>,direction:Direction='forward'){
 const panel=el('details','','pd-shelf');
 panel.open=open;
 const summary=el('summary',say('Готовые наборы и достижения','Starter sets & achievements'));
 const tools=el('div','','pd-catalog-tools'),info=el('p'),results=el('div');
 const today=newToday(saved.values(),now);
 panel.append(summary,tools,info,results);
 const reset=()=>{state.page=0;draw();};
 function select(key:'language'|'kind'|'level',label:string,options:string[],values:string[]){
  const field=el('select');field.className='pd-catalog-'+key;field.setAttribute('aria-label',label);
  field.append(new Option(label,''));
  options.forEach((text,i)=>field.append(new Option(text,values[i])));
  field.value=state[key];field.onchange=()=>{state[key]=field.value;reset();};tools.append(field);
 }
 select('language',say('Все языки','All languages'),titles,codes);
 select('kind',say('Все наборы','All sets'),[say('Слова','Vocabulary'),say('Грамматика','Grammar'),say('Начатые','Started'),say('К повторению','Due')],['words','grammar','seen','due']);
 select('level',say('Все ступени','All stages'),[say('I · Начало','I · First steps'),say('II · Практика','II · Practice'),say('III · Чтение','III · Reading')],['1','2','3']);
 const limit=el('select','','pd-catalog-limit');
 limit.setAttribute('aria-label',say('Новых в день','New per day'));
 for(const n of [5,10,20,40])limit.append(new Option(n+say(' новых в день',' new per day'),String(n)));
 limit.value=String(state.limit);
 limit.onchange=()=>{state.limit=Number(limit.value);if(catalogAvailable())savePlatinumPreference('pd-new-limit',limit.value);reset();};
 const query=el('input');query.type='search';query.value=state.query;query.maxLength=80;
 query.placeholder=say('Тема, слово или перевод','Topic, word or translation');query.setAttribute('aria-label',query.placeholder);
 query.oninput=()=>{state.query=query.value;reset();};tools.append(limit,query);
 const progress=new Map<Lesson,{seen:number;due:number;alternate:number}>();
 info.setAttribute('role','status');
 function draw(){
  results.replaceChildren();
  const key=normalized(state.query.trim());
  const home=!key&&!state.kind&&!state.language&&!state.level;
  const left=Math.max(0,state.limit-today);
  const matches=lessons.filter(l=>{
   if(direction==='reverse'&&l.grammar)return false;
   if(l.code.length===3&&(!catalogAvailable()||home))return false;
   if(state.language&&l.language!==state.language||state.level&&String(l.level)!==state.level)return false;
   if(state.kind==='grammar'&&!l.grammar||state.kind==='words'&&l.grammar)return false;
   if(key&&!searchKey(l).includes(key))return false;
   if(!progress.has(l)){
    const items=l.items.map((_,j)=>saved.get(lessonId(l,j)));
    progress.set(l,{
     seen:items.filter(c=>c&&!isNew(c,direction)).length,
     alternate:items.filter(c=>c&&isNew(c,direction)).length,
     due:items.filter(c=>c&&isDue(c,now,direction)).length,
    });
   }
   const {seen,due}=progress.get(l)!;
   return state.kind==='seen'?seen>0:state.kind==='due'?due>0:true;
  });
  if(!home)matches.sort((a,b)=>order(a)-order(b));
  const size=home?10:6;
  state.page=Math.max(0,Math.min(state.page,Math.ceil(matches.length/size)-1));
  info.textContent=(home?say('Выбери язык для всех тем. Занятия по 5 карточек. ','Choose a language for all topics. Five cards per round. '):say('Найдено наборов · ','Sets found · ')+matches.length+'. ')+
   (left?say('Новых сегодня · ','New today · ')+today+' / '+state.limit:say('Лимит новых исчерпан. Повторения доступны.','New card limit reached. Reviews remain available.'));
  if(!catalogAvailable())info.textContent=say('До обновления сервера доступны стартовые наборы.','Starter sets available until the server is updated.');
  const visible=matches.slice(state.page*size,(state.page+1)*size);
  for(const grammar of [false,true]){
   const grid=el('div','','pd-lessons');
   visible.filter(l=>l.grammar===grammar).forEach(l=>{
    const {seen,due,alternate}=progress.get(l)!;
    const item=el('div'),choice=el('button');
    choice.type='button';choice.dataset.lesson=l.code;
    const label=due?say('повторить ','due ')+due:seen===l.items.length?say('готово','done'):
     left||alternate?(seen?say('продолжить','continue'):say('начать','start')):say('завтра','tomorrow');
    choice.disabled=!due&&(seen===l.items.length||!left&&!alternate);
    choice.append(book(codes.indexOf(l.language)+(grammar?4:0)),el('strong',l.title),
      el('small',['','I','II','III'][l.level]+' · '+seen+' / '+l.items.length+' · '+label));
    const bar=el('progress');bar.max=l.items.length;bar.value=seen;
    bar.setAttribute('aria-label',l.title);
    choice.append(bar);
    choice.onclick=()=>start(l);
    const preview=el('details','','pd-preview');
    preview.append(el('summary',say('Состав','Preview')));
    preview.ontoggle=()=>{
     if(!preview.open||preview.children.length>1)return;
     const list=el('dl');
     for(const [front,back] of l.items)list.append(el('dt',front),el('dd',back));
     preview.append(list);
    };
    item.append(choice,preview);grid.append(item);
   });
   if(grid.childElementCount)results.append(el('h2',grammar?say('Грамматика','Grammar'):say('Слова · перевод на русский','Vocabulary · Russian translations')),grid);
  }
  if(matches.length>size){
   const pages=el('div','','pd-card-actions');
   const nav=(dir:number)=>{
    const b=el('button',dir<0?'‹':'›');b.type='button';b.disabled=dir<0?!state.page:(state.page+1)*size>=matches.length;
    b.setAttribute('aria-label',dir<0?say('Назад','Previous'):say('Далее','Next'));
    b.onclick=()=>{state.page+=dir;draw();tools.scrollIntoView({block:'nearest'});};return b;
   };
   pages.append(nav(-1),el('span',(state.page+1)+' / '+Math.ceil(matches.length/size)),nav(1));results.append(pages);
  }
 }
 if(open)draw();
 panel.ontoggle=()=>{if(panel.open&&!results.childElementCount)draw();};
 panel.append(achievements(badgesInfo));
 return panel;
}
export function achievements(badgesInfo:ReturnType<typeof milestones>){
 const panel=el('section','','pd-achievements');
 const badges=el('div','','pd-badges');
 badgesInfo.forEach((m,i)=>{
  const badge=el('div'),earned=m.count>=m.goal;
  badge.dataset.earned=String(earned);
  badge.append(book(i+2),el('strong',say(m.ru,m.en)),el('small',
   (earned?say('Получено · ','Earned · '):'')+Math.min(m.count,m.goal)+' / '+m.goal+' '+say(m.unit[0],m.unit[1])));
  badges.append(badge);
 });
 panel.append(el('h2',say('Достижения','Achievements')),badges,
  el('p',say('По сохранённым карточкам и дням в истории повторений.','Based on saved cards and recorded review days.')));
 return panel;
}
