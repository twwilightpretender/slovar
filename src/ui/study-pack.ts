import {CARD_LIMIT,manualLanguages,type Flashcard,type ManualLanguage} from '../core/flashcards';
import {exportLesson,lessonBytes,LessonError,parseLesson,pasteLesson,planLesson,type LessonPack} from '../core/study-pack';
import {StudyConflict} from '../core/study-storage';
import {button,el} from './study-elements';
import {say} from './study-shelf';
import {languages} from './library-meta';
import {tr} from './locale';
import './study-pack.css';

const languageName=(code:ManualLanguage)=>tr(code==='grc'?'Древнегреческий':languages[code]);
function message(error:unknown){
 const format=say('Открой набор для урока в формате JSON. Личная копия карточек сюда не подходит.',
  'Choose a lesson pack in JSON format. Personal backups belong in the backup tool.');
 if(error instanceof StudyConflict)return say('Карточки изменились. Проверь набор заново.','Cards changed. Preview the pack again.');
 if(!(error instanceof LessonError))return format;
 switch(error.reason){
  case 'size':{
   const mb=lessonBytes/(1024*1024);
   return say(`Размер набора превышает ${mb} МБ.`,`The pack exceeds ${mb} MB.`);
  }
  case 'count':return Number.isFinite(CARD_LIMIT)?
   say(`В наборе должно быть от 1 до ${CARD_LIMIT} карточек.`,`A pack must contain 1 to ${CARD_LIMIT} cards.`):
   say('Добавь в набор хотя бы одну карточку.','Add at least one card to the pack.');
  case 'title':return say('Введи название в одну строку, до 80 символов.','Enter a single-line title of up to 80 characters.');
  case 'columns':return say('Строка ','Row ')+error.row+say(' — нужны две колонки с табуляцией между ними.',' needs two columns separated by a tab.');
  case 'card':return say('Строка ','Row ')+error.row+say(' — проверь язык, вопрос (до 256 символов) и ответ (до 1200).',
   ' — check the language, prompt (up to 256 characters) and answer (up to 1,200).');
  default:return format;
 }
}
function contents(pack:LessonPack){
 const list=el('dl','','pd-pack-list');list.tabIndex=0;
 list.setAttribute('aria-label',say('Состав набора','Pack contents'));
 let shown=0;
 function more(){
  const end=Math.min(shown+100,pack.cards.length);
  for(;shown<end;shown++){
   const {language,front,back}=pack.cards[shown];
   const term=el('dt',front);
   term.append(el('small',languageName(language)));
   list.append(term,el('dd',back));
  }
  if(shown<pack.cards.length){
   const slot=el('dt'),count=el('dd',shown+' / '+pack.cards.length);
   slot.append(button(say('Показать ещё','Show more'),()=>{
    slot.remove();count.remove();more();
   }));
   list.append(slot,count);
  }
 }
 more();
 return list;
}
export function studyPack(cards:Flashcard[],onAdded:(deck:string)=>void,examples:LessonPack[],sourceLanguage?:(id:string)=>string){
 const panel=el('details','','pd-pack'),summary=el('summary',say('Набор для урока','Lesson pack'));
 const actions=el('div','','pd-pack-row'),form=el('div'),preview=el('div'),status=el('p','','pd-pack-status');
 const controls=el('div','','pd-pack-row');
 const file=el('input');file.type='file';file.accept='.json,application/json';file.hidden=true;
 status.setAttribute('role','status');
 let revision=0,timer=0;
 function reset(keepForm=false){
  revision++;clearTimeout(timer);preview.replaceChildren();controls.replaceChildren();status.textContent='';
  if(!keepForm)form.replaceChildren();
 }
 function show(pack:LessonPack,returnTo:HTMLElement){
  const heading=el('h2',say('Карточек в наборе · ','Cards in pack · ')+pack.cards.length);
  const title=el('input','','pd-pack-title');title.value=pack.title;title.maxLength=80;title.autocomplete='off';
  const label=el('label',say('Название набора','Set name'));label.append(title);
  const confirm=el('button',say('Добавить карточки','Add cards'),'pd-pack-confirm pd-card-primary');confirm.type='button';
  const cancel=button(say('Отмена','Cancel'),()=>{reset(!!form.childElementCount);returnTo.focus();},'pd-pack-cancel');
  controls.append(confirm,cancel);
  preview.append(heading,label,contents(pack));
  function plan(){
   try{
    const next=planLesson(localStorage,{title:title.value,cards:pack.cards},sourceLanguage);
    status.textContent=say(`Новых карточек · ${next.added}. Дубликатов · ${next.skipped}. Твой прогресс сохранится.`,
     `New cards · ${next.added}. Duplicates to skip · ${next.skipped}. Your progress will stay unchanged.`);
    confirm.disabled=!next.added;
    confirm.onclick=()=>{
     confirm.disabled=true;
     try{next.apply();}
     catch(e){
      status.textContent=e instanceof StudyConflict?message(e):say('Не удалось сохранить набор. Проверь свободное место.','Could not save the pack. Check device storage.');
      return;
     }
     reset();onAdded(next.deck);
    };
   }catch(e){
    confirm.disabled=true;
    status.textContent=e instanceof LessonError?message(e):
     say('Набор не помещается или хранилище недоступно. Проверь размер набора и свободное место.',
      'The pack does not fit or storage is unavailable. Check the pack size and free space.');
   }
  }
  title.oninput=()=>{
   clearTimeout(timer);confirm.disabled=true;confirm.onclick=null;status.textContent='';
   timer=window.setTimeout(plan,150);
  };
  plan();heading.tabIndex=-1;heading.focus();
 }
 const open=button(say('Открыть файл','Open file'),()=>{file.value='';file.click();},'pd-pack-open');
 file.onchange=async()=>{
  const selected=file.files?.[0];
  if(!selected)return;
  reset();
  const ticket=revision;
  try{
   if(selected.size>lessonBytes)throw new LessonError('size');
   const bytes=await selected.arrayBuffer();
   if(ticket!==revision||!panel.isConnected)return;
   show(parseLesson(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),open);
  }catch(e){if(ticket===revision)status.textContent=message(e);}
 };
 const paste=button(say('Из таблицы','Paste rows'),()=>{
  const existing=form.querySelector('textarea');
  if(existing){existing.focus();return;}
  reset();
  const field=el('textarea');field.rows=4;field.spellcheck=false;field.autocomplete='off';
  field.placeholder=say('maison\tдом\nlivre\tкнига','maison\thouse\nlivre\tbook');
  const hint=el('label',say('Вставь две колонки из таблицы. В каждой строке вопрос и ответ через табуляцию.',
   'Paste two columns from a spreadsheet. Each line needs a prompt and an answer separated by a tab.'));
  hint.append(field);
  const row=el('div','','pd-pack-row'),language=el('select','','pd-pack-language');
  language.setAttribute('aria-label',say('Язык вопросов','Prompt language'));
  for(const code of manualLanguages)language.add(new Option(languageName(code),code));
  field.oninput=language.onchange=()=>reset(true);
  const previewRows=button(say('Проверить','Preview'),()=>{
   reset(true);
   try{show(pasteLesson(field.value,language.value as ManualLanguage,say('Мой урок','My lesson')),previewRows);}
   catch(e){status.textContent=message(e);}
  },'pd-pack-preview');
  row.append(language,previewRows);form.append(hint,row);field.focus();
 },'pd-pack-paste');
 const share=button(say('Поделиться','Share a set'),()=>{
  reset();
  const counts=new Map<string,number>();
  for(const c of cards)counts.set(c.deck,(counts.get(c.deck)??0)+1);
  if(!counts.size){
   status.textContent=say('Сначала добавь карточки в набор.','First add some cards to a set.');return;
  }
  const help=el('p',say('В файл войдут название, язык и обе стороны каждой карточки. История занятий и ссылки на словари останутся у тебя.',
    'The file includes the set name, language and both sides of each card. Review history and dictionary links stay private.'));
  const row=el('div','','pd-pack-row'),deck=el('select','','pd-pack-deck');
  const prompt=say('Выбери набор','Choose a set');
  deck.setAttribute('aria-label',prompt);deck.add(new Option(prompt,''));
  for(const [name,count] of counts)deck.add(new Option(name+' · '+count,name));
  let raw='';
  const save=button(say('Скачать JSON','Download JSON'),()=>{
   try{
    const link=el('a');
    link.download='Platinum-'+deck.value.replace(/[^\p{L}\p{M}\p{N} -]/gu,'_')+'.json';
    link.href=URL.createObjectURL(new Blob([raw],{type:'application/json;charset=utf-8'}));
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30_000);
   }catch{status.textContent=say('Не удалось скачать файл.','Could not download the file.');}
  },'pd-pack-download');
  save.disabled=true;
  deck.onchange=()=>{
   reset(true);save.disabled=true;raw='';
   if(!deck.value)return;
   try{
    raw=exportLesson(cards,deck.value,sourceLanguage);
    const pack=parseLesson(raw);
    preview.append(contents(pack));save.disabled=false;
    status.textContent=say('Карточек для скачивания · ','Cards to download · ')+pack.cards.length;
   }catch(e){status.textContent=message(e);}
  };
  row.append(deck,save);form.append(help,row);deck.focus();
 },'pd-pack-share');
 actions.append(open,file,paste,share);panel.append(summary,actions);
 if(examples.length){
  const samples=el('div','','pd-pack-row pd-pack-samples');
  samples.append(el('span',say('Примеры','Examples')));
  for(const pack of examples){
   const b=button(pack.title+' · '+pack.cards.length,()=>{reset();show(pack,b);},'pd-pack-example');
   samples.append(b);
  }
  panel.append(samples);
 }
 panel.append(form,preview,status,controls);return panel;
}
