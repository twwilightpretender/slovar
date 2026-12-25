import {availableFinish,designKey,fabrics,finishes,interiors,libraryProgress,readDesign,saveDesign,
 trackLibrary,wordCount,type Design} from '../core/room-record';
import {coats,coatIcon,paintCoat} from './cat-coat';
import {readerStorage} from './reader-storage';
import {wordShelf} from './word-shelf';
import {el,button,meter} from './study-elements';
import styles from './room-studio.css?inline';

export type Ornament={id:string;name:string;task:string;icon:SVGSVGElement;earned:boolean};
type Context={english:boolean;scene:number;earned:number;ornaments:Ornament[]};
type RecordView=ReturnType<typeof libraryProgress>;
function currentDesign(){
 try{return readDesign(readerStorage.getItem(designKey));}catch{return readDesign(null);}
}
export function decorateDesk(view:HTMLElement,design=currentDesign()){
 if(view.dataset.coat!==design.coat)paintCoat(view,design.coat);
 const fabric=fabrics.find(([id])=>id===design.fabric)!;
 view.style.setProperty('--pd-fabric',fabric[3]);
 view.style.setProperty('--pd-thread',fabric[4]);
 view.dataset.interior=design.interior;
 let ledge=false,glass=false;
 for(const node of view.querySelectorAll<SVGGElement>('svg [data-piece],svg [data-prize],svg [data-gift]')){
  const id=node.dataset.piece??node.dataset.gift??node.dataset.prize!;
  const hidden=design.hidden.includes(id);
  node.toggleAttribute('data-put-away',hidden);
  if(!hidden&&node.style.display!=='none'){
   if(id==='quill'||id==='tomes')ledge=true;
   if(id==='hourglass')glass=true;
  }
 }
 view.toggleAttribute('data-ledge',ledge);
 view.toggleAttribute('data-hourglass',glass);
 return design;
}

// Keep the original 168 × 72 rectangle for cat hit testing and walking.
export function studyCorner(dialog:HTMLDialogElement,view:HTMLElement,context:()=>Context,refresh:()=>void){
 const corner=el('div','','pd-study-corner'),shelf=button('',open,'pd-study-shelf');
 const action=button('',open,'pd-studio-button pd-ui-label');
 action.id='pd-studio-open';
 action.setAttribute('aria-haspopup','dialog');
 shelf.setAttribute('aria-haspopup','dialog');
 corner.append(view,shelf,el('style',styles));
 const remember=trackLibrary(readerStorage),label=el('span');
 action.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" shape-rendering="crispEdges"><path fill="#412538" d="M2 3h20v19H2z"/><path fill="#ac6141" d="M3 4h18v16H3z"/><path fill="#432939" d="M5 5h14v6H5zm0 8h14v6H5z"/><path fill="#eda04c" d="M3 11h18v1H3zM6 6h2v5H6zm9 7h3v6h-3z"/><path fill="#72beb0" d="M9 5h3v6H9zm-3 9h3v5H6z"/><path fill="#e37043" d="M13 7h4v4h-4zm-3 6h3v6h-3z"/><path fill="#ffe2a0" d="M10 6h2v1h-2zm5 9h3v1h-3zM6 17h3v1H6z"/></svg>';
 action.append(label);
 let library=libraryProgress(0,0),ready=false,lastScene=-1;
 function update(english:boolean,words:number|undefined,scene:number,design:Design){
  const previous=library.books;
  if(words!==undefined)library=remember(words);
  const title=english?'My room':'Моя комната';
  if(label.textContent!==title)label.textContent=title;
  shelf.title=title+' · '+wordCount(library.current,english);
  shelf.setAttribute('aria-label',shelf.title);
  if(library.shelves>1){
   const page=(english?'Shelf ':'Полка ')+library.shelves+' / '+library.shelves;
   shelf.title+=' · '+page;
   shelf.setAttribute('aria-description',page);
  }else shelf.removeAttribute('aria-description');
  shelf.hidden=!design.shelf;
  if(lastScene!==scene||previous!==library.books){
   shelf.replaceChildren(wordShelf(library.onShelf(library.shelves),scene));
   lastScene=scene;
  }
  shelf.toggleAttribute('data-new',ready&&library.books>previous);
  ready||=words!==undefined;
 }
 function open(){
  if(!dialog.open||document.querySelector('#pd-studio,#pd-cat-play[open],#pd-collection[open],#pd-support[open]'))return;
  showStudio(view,context(),library,dialog,refresh);
 }
 window.addEventListener('platinum-open-studio',open);
 return {corner,action,update};
}

function showStudio(view:HTMLElement,ctx:Context,library:RecordView,launcher:HTMLDialogElement,refresh:()=>void){
 const {english:en,ornaments,earned}=ctx,say=(ru:string,eng:string)=>en?eng:ru;
 let scene=ctx.scene,draft=currentDesign(),page=library.shelves;
 const dlg=el('dialog'),heading=el('h2',say('Моя комната','My room')),dismiss=button('×',()=>dlg.close());
 dlg.id='pd-studio';dlg.lang=en?'en':'ru';dlg.dataset.motion=launcher.dataset.motion;
 heading.id='studio-heading';dlg.setAttribute('aria-labelledby',heading.id);
 dismiss.setAttribute('aria-label',say('Закрыть без сохранения','Close without saving'));
 dismiss.className='std-close';
 const header=el('header'),split=el('div','','std-spread'),left=el('section','','std-left'),right=el('section','','std-right');
 header.append(heading,dismiss);
 const caption=el('div','','std-caption'),picture=el('div','','std-picture');
 const desk=el('div','','pd-desk');
 for(const k of ['season','phase','weather','snow','festival','storm']){
  if(view.dataset[k]!==undefined)desk.dataset[k]=view.dataset[k];
 }
 desk.setAttribute('aria-hidden','true');
 desk.setAttribute('style',view.getAttribute('style')??'');
 // Copy only the illustration. Never duplicate controls or share a clip-path ID.
 const art=view.querySelector(':scope > svg')!;
 desk.innerHTML=art.outerHTML.replaceAll(/pd-window-mask-\d+/g,'pd-window-mask-studio');
 desk.querySelectorAll('.pd-peek').forEach(n=>n.remove());
 const shelves=el('div','','std-shelves'),folio=el('div','','std-folio');
 const prev=button('←',()=>{page--;paint();}),next=button('→',()=>{page++;paint();});
 prev.setAttribute('aria-label',say('Предыдущая полка','Previous shelf'));
 next.setAttribute('aria-label',say('Следующая полка','Next shelf'));
 const number=el('span');number.setAttribute('aria-live','polite');
 folio.append(prev,number,next);folio.hidden=library.shelves===1;
 picture.append(desk,shelves,folio);
 caption.append(el('span',say('Библиотека кота','Cat’s library')),el('strong',say('Томов','Books')+' · '+library.books));
 const score=el('div','','std-score'),line=el('div');
 line.append(el('strong',wordCount(library.current,en)),el('span',say('Цель','Goal')+' · '+library.next.toLocaleString(dlg.lang)));
 const help=el('details'),why=el('summary',say('Как появляются книги?','How do books appear?'));
 help.append(why,el('p',say('Отметь слово «Знаю» в читалке или вспомни его дважды в карточках. Одинаковые слова одного языка считаются один раз. После ответа «Снова» слово вернётся в счётчик, когда ты его вспомнишь. Собранные тома остаются.',
   'Mark a word as known in the reader or recall it twice on cards. Each word counts once per language. After an “Again” rating, recall it to put it back in the count. Books you earn stay on the shelf.')));
 const leftText=wordCount(library.remaining,en);
 score.append(line,meter(library.current,library.next,say('До следующего тома','Towards the next volume')),
  el('p',say('До следующего тома ещё ','Next volume in ')+leftText+(library.peak>library.current?
   say(' · Рекорд ',' · Best ')+library.peak:'')),help);
 left.append(caption,picture,score);
 const sections=el('div','','std-sections'),content=el('div','','std-content');
 sections.setAttribute('role','tablist');
 sections.setAttribute('aria-label',say('Настройки комнаты','Room settings'));
 content.id='std-content';
 content.setAttribute('role','tabpanel');
 const tabs=['coat','room','items'] as const;
 let tab:typeof tabs[number]='coat';
 const descriptions=[say('Кот','Cat'),say('Кабинет','Study'),say('Награды','Rewards')];
 for(const [i,id] of tabs.entries()){
  const b=button(descriptions[i],()=>{tab=id;showPage();});
  b.dataset.tab=id;b.id='std-tab-'+id;
  b.setAttribute('role','tab');b.setAttribute('aria-controls',content.id);
  b.onkeydown=e=>{
   const index=({Home:0,End:tabs.length-1,ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length} as Record<string,number>)[e.key];
   if(!Number.isInteger(index))return;
   e.preventDefault();
   const target=sections.children[index] as HTMLButtonElement;
   target.focus();target.click();
  };
  sections.append(b);
 }
 right.append(sections,content);
 const footer=el('footer'),message=el('span','','std-message');
 message.setAttribute('role','status');
 const reset=button(say('Сбросить вид','Reset look'),()=>{
  draft=readDesign(null);scene=0;showPage();
  message.textContent=say('Награды и книги сохранены.','Books and rewards are safe.');
 });
 const cancel=button(say('Отмена','Cancel'),()=>dlg.close());
 const apply=button(say('Сохранить','Save'),()=>{
  try{saveDesign(readerStorage,draft,scene);}
  catch{message.textContent=say('Не удалось сохранить. Проверь место в профиле.','Could not save. Check profile storage.');return;}
  dlg.close();
  refresh();
 },'std-apply');
 footer.append(reset,message,cancel,apply);
 split.append(left,right);dlg.append(header,split,footer);

 let paintedScene=-1,paintedPage=-1;
 function paint(){
  desk.dataset.scene=String(scene);dlg.dataset.scene=String(scene);
  decorateDesk(desk,draft);
  shelves.hidden=!draft.shelf;
  page=Math.max(1,Math.min(library.shelves,page));
  if(paintedPage!==page||paintedScene!==scene){
   shelves.replaceChildren(wordShelf(library.onShelf(page),scene));
   paintedPage=page;paintedScene=scene;
  }
  prev.disabled=page<=1;next.disabled=page>=library.shelves;
  const position=say('Полка ','Shelf ')+page+' / '+library.shelves;
  if(number.textContent!==position)number.textContent=position;
  folio.hidden=!draft.shelf||library.shelves===1;
  for(const b of content.querySelectorAll<HTMLButtonElement>('button[data-option]')){
   const {option,value}=b.dataset;
   const on=option==='wood'?String(scene)===value:option==='item'?!draft.hidden.includes(value!):
    option==='shelf'?draft.shelf:draft[option as 'coat'|'fabric'|'interior']===value;
   b.setAttribute('aria-pressed',String(on&&!b.disabled));
  }
 }
 function group(heading:string,kind:string){
  const grid=el('div','','std-options '+kind);
  grid.setAttribute('role','group');grid.setAttribute('aria-label',heading);
  content.append(el('h3',heading),grid);return grid;
 }
 function choice(key:string,value:string,name:string,change:()=>void){
  const b=button('',()=>{change();message.textContent='';paint();});
  b.dataset.option=key;b.dataset.value=value;
  b.append(el('span',name));return b;
 }
 function showPage(){
  content.replaceChildren();content.scrollTop=0;message.textContent='';
  content.setAttribute('aria-labelledby','std-tab-'+tab);
  for(const b of sections.querySelectorAll('button')){
   const selected=tab===b.dataset.tab;
   b.setAttribute('aria-selected',String(selected));b.tabIndex=selected?0:-1;
  }
  if(tab==='coat'){
   const grid=group(say('Окрас кота','Cat coat'),'std-coats');
   for(const [id,ru,eng] of coats){
    const b=choice('coat',id,say(ru,eng),()=>{draft.coat=id;});
    b.prepend(coatIcon(id));grid.append(b);
   }
   content.append(el('p',say('Имя, доверие и привычки кота сохранятся при смене окраса.',
    'Your cat keeps its name, trust and habits when you change its coat.'),'std-note'));
  }else if(tab==='room'){
   const wood=group(say('Цвет дерева','Wood finish'),'std-wood');
   finishes.forEach(([goal,ru,eng],i)=>{
    const b=choice('wood',String(i),say(ru,eng),()=>{scene=availableFinish(i,earned);});
    b.prepend(el('i'));b.disabled=earned<goal;
    if(b.disabled)b.append(el('small',earned+' / '+goal));
    wood.append(b);
   });
   if(earned<12)content.append(el('p',import.meta.env?.MODE==='desktop'?
    say('Новые цвета откроются за задания из «Мой прогресс».','Earn finishes by completing tasks in My progress.'):
    say('Новые цвета откроются за задания на «Моей полке».','Earn finishes by completing tasks in My bookshelf.'),'std-note'));
   const fabricsGrid=group(say('Вышивка на столе','Table runner'),'std-fabrics');
   for(const [id,ru,eng,color,thread] of fabrics){
    const b=choice('fabric',id,say(ru,eng),()=>{draft.fabric=id;});
    const chip=el('i');if(color){chip.style.setProperty('--cloth',color);chip.style.setProperty('--yarn',thread);}
    b.prepend(chip);fabricsGrid.append(b);
   }
   const seasons=group(say('У окна','By the window'),'std-decor');
   for(const [id,ru,eng] of interiors)seasons.append(choice('interior',id,say(ru,eng),()=>{draft.interior=id;}));
   content.append(choice('shelf','shelf',say('Показывать полку в меню','Show bookshelf in menu'),()=>{draft.shelf=!draft.shelf;}));
  }else{
   const grid=group(say('Предметы на столе','On your desk'),'std-items');
   for(const {id,name,task,icon,earned:unlocked} of [...ornaments].sort((a,b)=>Number(b.earned)-Number(a.earned))){
    const b=choice('item',id,name,()=>{
     draft.hidden=draft.hidden.includes(id)?draft.hidden.filter(k=>k!==id):[...draft.hidden,id];
    });
    b.prepend(icon);
    if(!unlocked){b.disabled=true;b.append(el('small',task));}
    else b.title=say('Убрать или вернуть на стол','Put away or return to desk');
    grid.append(b);
   }
   grid.before(el('p',say('Нажми на открытый предмет, чтобы убрать его или вернуть.','Select an unlocked item to hide it or put it back.'),'std-note'));
  }
  paint();
 }
 showPage();
 const stop=()=>dlg.close();
 launcher.addEventListener('close',stop,{once:true});
 dlg.addEventListener('close',()=>{
  launcher.removeEventListener('close',stop);
  dlg.remove();
  if(launcher.open&&(!launcher.contains(document.activeElement)||document.activeElement?.closest('[hidden]'))){
   launcher.querySelector<HTMLButtonElement>('#pd-studio-open')?.focus({preventScroll:true});
  }
 },{once:true});
 document.body.append(dlg);dlg.showModal();
}
