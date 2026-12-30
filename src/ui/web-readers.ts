import {editions,type Edition} from '../editions';
import {genreEnglish,levels,readingMinutes} from '../editions/metadata';
import {readKey,wordsKey,type PlatinumPreference} from '../core/platinum-preferences';
import {planLesson} from '../core/study-pack';
import {applyStudyPlan,flashcardsAvailable,flushPreferences,platinumPreference,platinumPreferencesAvailable,
 readFlashcards,savePlatinumPreference,studyStorage} from '../private/profile-storage';
import {coverArt} from './reader-shelf-art';
import {button,el} from './study-elements';
import './web-readers.css';

const normalize=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const minutes=(b:Edition)=>readingMinutes(b.text,b.level);
const read=(b:Edition)=>platinumPreference(readKey(b.id),'0')==='1';
const flags=(b:Edition)=>platinumPreference(wordsKey(b.id),'0000000000');
const count=(bits:string)=>bits.split('1').length-1;
// Give each writer a place near the top before showing their other texts.
const seen=new Set<string>();
const indexed=editions.map((book,index)=>{
 const first=!seen.has(book.author);seen.add(book.author);
 return {book,index,time:minutes(book),first,needle:normalize([book.title,book.author,book.rights.split(' (')[0].replace('Общественное достояние. ','')].join(' '))};
}).sort((a,b)=>Number(b.first)-Number(a.first));

export function showReaders(launcher:HTMLDialogElement,en:boolean,privateMode:boolean,
 start:(deck:string,id:string)=>void,initial?:string){
 const t=(ru:string,eng:string)=>en?eng:ru;
 const theme=(b:Edition)=>en?genreEnglish(b.theme):b.theme;
 const modal=el('dialog'),head=el('header'),heading=el('h2',t('Учебник','Textbook'));
 const body=el('div','','wr-body'),notice=el('div','','wr-notice');
 modal.id='pd-readers';modal.lang=en?'en':'ru';modal.setAttribute('aria-labelledby','wr-heading');
 heading.id='wr-heading';heading.tabIndex=-1;
 const back=button(t('‹ Все тексты','‹ All texts'),()=>catalog(true)),close=button('×',()=>modal.close());
 close.id='wr-close';close.setAttribute('aria-label',t('Закрыть','Close'));back.id='wr-back';
 head.append(back,heading,close);notice.setAttribute('role','status');
 modal.append(head,notice,body);
 const hide=()=>modal.close();
 launcher.addEventListener('close',hide);
 modal.addEventListener('close',()=>{launcher.removeEventListener('close',hide);modal.remove();},{once:true});
 modal.addEventListener('cancel',e=>{if(!back.hidden){e.preventDefault();catalog(true);}});
 const warning=t('Не удалось сохранить прогресс. Проверь подключение и свободное место.','Progress could not be saved. Check your connection and storage.');
 let saveVersion=0,busy=false;
 async function save(key:PlatinumPreference,value:string){
  const revision=++saveVersion;
  try{
   if(!platinumPreferencesAvailable())throw Error();
   savePlatinumPreference(key,value);
   if(platinumPreference(key,'')!==value)throw Error();
   if(privateMode){
    notice.textContent=t('Сохраняю…','Saving…');
    if(!await flushPreferences())throw Error();
   }
   if(revision===saveVersion)notice.textContent='';
   return true;
  }catch{notice.textContent=warning;return false;}
 }
 const filters=el('div','','wr-filters'),advanced=el('div','','wr-more');
 advanced.id='wr-more';advanced.hidden=true;
 function select(id:string,label:string,items:string[][]){
  const field=el('select');field.id='wr-'+id;field.setAttribute('aria-label',label);
  field.add(new Option(label,''));
  for(const [key,name] of items)field.add(new Option(name,key));
  field.onchange=()=>paint();return field;
 }
 const lang=select('lang',t('Все языки','All languages'),[['en','English'],['fr','Français'],['de','Deutsch']]);
 const level=select('level',t('Все уровни','All levels'),levels.filter(l=>editions.some(b=>b.level===l)).map(l=>[l,'≈ '+l]));
 const subject=select('theme',t('Все темы','All themes'),[...new Map(editions.map(b=>[b.theme,theme(b)]))]);
 const time=select('time',t('Время','Time'),[1,2,5,10].map(n=>[String(n),t('До '+n+' мин','≤ '+n+' min')]));
 const authors=select('author',t('Все авторы','All authors'),[...seen].sort().map(a=>[a,a]));
 const search=el('input');search.type='search';search.id='wr-search';search.maxLength=100;
 search.placeholder=t('Автор, название','Title or author');search.setAttribute('aria-label',search.placeholder);
 search.oninput=()=>paint();
 const more=button('',()=>{
  advanced.hidden=!advanced.hidden;
  more.setAttribute('aria-expanded',String(!advanced.hidden));
 });
 more.id='wr-extra';more.setAttribute('aria-controls',advanced.id);more.setAttribute('aria-expanded','false');
 advanced.append(level,subject,authors);
 filters.append(lang,time,search,more,advanced);
 const info=el('div','','wr-info'),list=el('div','','wr-list'),results=el('span'),reset=button(t('Сбросить','Reset'),()=>{
  for(const field of [lang,level,subject,time,authors,search])field.value='';
  unfinished.setAttribute('aria-pressed','false');paint();
 });
 const unfinished=button(t('Непрочитанные','Unread'),()=>{
  unfinished.setAttribute('aria-pressed',String(unfinished.getAttribute('aria-pressed')!=='true'));paint();
 });
 unfinished.setAttribute('aria-pressed','false');results.setAttribute('role','status');
 info.append(results,unfinished,reset);
 const featured=el('div','','wr-featured'),choice=button('',()=>{},'wr-choice');
 const another=button(t('Другой','Another'),()=>{},'wr-another');
 choice.setAttribute('aria-live','polite');
 featured.append(choice,another);
 const day=Math.floor(Date.now()/86400000);
 const reviews=new Map<string,number>();
 let selected=initial,offset=0,viaChoice=false;
 function recommend(matches:typeof indexed){
  featured.hidden=!matches.length;
  choice.classList.remove('wr-continue');
  if(!matches.length)return;
  const last=platinumPreference('pd-readers-last','');
  let index=matches.findIndex(({book})=>book.id===last);
  if(index<0){
   // Rotate the suggestion, favouring unread texts outside the first visible
   // rows. Never change the reader's language or other filters.
   const unread=matches.filter(({book})=>!read(book));
   const pool=unread.length?unread:matches;
   const start=pool.length>8?4:0;
   index=matches.indexOf(pool[start+day%(pool.length-start)]);
  }
  const render=()=>{
   const {book:b,time:m}=matches[index],resume=b.id===last;
   const intro=resume?t('Продолжить','Continue'):t('Читать','Read now');
   const title=el('strong',b.title);title.lang=b.language;
   choice.classList.toggle('wr-continue',resume);
   choice.replaceChildren(el('small',intro+' · '+b.language.toUpperCase()+' · '+b.level+' · '+m+t(' мин',' min')),title,el('span',b.author));
   choice.onclick=()=>story(b,true);
  };
  another.hidden=matches.length===1;
  another.onclick=()=>{index=(index+1)%matches.length;render();};
  render();
 }
 function progress(b:Edition){
  const graded=Math.min(10,reviews.get(b.lesson.title)??0),known=count(flags(b));
  const parts=[read(b)?t('✓ Прочитано','✓ Read'):'',known?t('В тексте знаю ','Known here ')+known+'/10':'',
   graded?t('Оценено ','Rated ')+graded+'/10':''];
  return parts.filter(Boolean).join(' · ');
 }
 function paint(){
  const q=normalize(search.value),pending=unfinished.getAttribute('aria-pressed')==='true';
  for(const [field,key] of [[level,'level'],[subject,'theme'],[authors,'author']] as const){
   for(const option of field.options){
    option.disabled=!!option.value&&!editions.some(b=>(!lang.value||b.language===lang.value)&&b[key]===option.value);
    if(option.disabled&&option.selected)field.value='';
   }
  }
  const activeFilters=[level,subject,authors].filter(field=>field.value);
  more.textContent=t('Ещё фильтры','More filters')+(activeFilters.length?' · '+activeFilters.length:'');
  const matches=indexed.filter(({book:b,time:m,needle})=>
   (!lang.value||b.language===lang.value)&&(!level.value||b.level===level.value)&&
   (!subject.value||b.theme===subject.value)&&(!authors.value||b.author===authors.value)&&(!time.value||m<=Number(time.value))&&(!pending||!read(b))&&(!q||needle.includes(q)));
  recommend(q?[]:matches);
  list.replaceChildren();reset.disabled=!(q||lang.value||level.value||subject.value||time.value||authors.value||pending);
  results.textContent=t('Тексты','Texts')+' · '+matches.length;
  for(const {book:b,index,time:m} of matches){
   const row=button('',()=>story(b),'wr-item'),meta=el('span','','wr-meta');
   row.dataset.id=b.id;row.dataset.read=String(read(b));row.dataset.reviewed=String(reviews.get(b.lesson.title)??0);
   const title=el('strong',b.title);title.lang=b.language;
   meta.append(el('small',b.language.toUpperCase()+'  ·  '+b.level+'  ·  '+theme(b)+'  ·  '+m+t(' мин',' min')),title,el('span',b.author));
   const status=progress(b);if(status)meta.append(el('small',status,'wr-progress'));
   const cover=coverArt(b.title,b.author,index);cover.setAttribute('aria-hidden','true');
   row.append(cover,meta);list.append(row);
  }
  if(!matches.length)list.append(el('p',t('Нет подходящих текстов. Попробуй сбросить фильтры.','No matches. Try resetting the filters.')));
 }
 function catalog(restore=false){
  if(busy)return;
  back.hidden=true;heading.textContent=t('Учебник','Textbook');
  reviews.clear();
  try{
   for(const c of readFlashcards())if(c.reviews>0)reviews.set(c.deck,(reviews.get(c.deck)??0)+1);
  }catch{notice.textContent=t('Не удалось загрузить оценки карточек.','Unable to load card ratings.');}
  const summary=el('div','','wr-summary'),done=editions.filter(read).length,known=editions.reduce((n,b)=>n+count(flags(b)),0);
  summary.append(el('span',t('Прочитано ','Read ')+done+'/'+editions.length+'  ·  '+t('В уроках знаю ','Known in lessons ')+known+'/'+editions.length*10));
  const storage=privateMode?t('Прогресс сохраняется в аккаунте.','Progress is saved to your account.'):
   t('Прогресс хранится в этом браузере.','Progress stays in this browser.');
  summary.append(el('small',storage,'wr-footnote'));
  body.replaceChildren(summary,filters,featured,info,list);paint();
  body.scrollTop=restore?offset:0;
  const previous=restore&&selected?(viaChoice&&!featured.hidden?choice:list.querySelector<HTMLButtonElement>('[data-id="'+selected+'"]')):null;
  (previous||heading).focus({preventScroll:true});
  if(previous)previous.scrollIntoView({block:'nearest'});
 }
 function story(b:Edition,fromChoice=false){
  viaChoice=fromChoice;
  selected=b.id;offset=body.scrollTop;back.hidden=false;
  heading.textContent=b.language.toUpperCase()+' · '+b.level+' · '+minutes(b)+t(' мин',' min');
  if(platinumPreference('pd-readers-last','')!==b.id)void save('pd-readers-last',b.id);
  const page=el('article','','wr-story'),title=el('h3',b.title),copy=el('div','','wr-text');
  title.lang=b.language;
  const russian=b.translation!.split('\n\n');
  const translations=b.text.split('\n\n').map((paragraph,i)=>{
   const original=el('div',paragraph,'wr-original'),translation=el('div',russian[i],'wr-russian');
   original.lang=b.language;translation.lang='ru';translation.hidden=true;
   copy.append(original,translation);return translation;
  });
  const toggle=button(t('С переводом','With translation'),()=>{
   const hide=!translations[0].hidden;
   for(const entry of translations)entry.hidden=hide;
   toggle.setAttribute('aria-pressed',String(!hide));
   toggle.textContent=hide?t('С переводом','With translation'):t('Скрыть перевод','Hide translation');
  });
  toggle.id='wr-translation';toggle.setAttribute('aria-pressed','false');
  const actions=el('div','','wr-actions'),mark=button('',async()=>{
   mark.disabled=true;
   const pending=save(readKey(b.id),read(b)?'0':'1');
   update();await pending;mark.disabled=false;
  });
  mark.id='wr-done';
  function update(){
   mark.setAttribute('aria-pressed',String(read(b)));
   mark.textContent=read(b)?t('✓ Прочитано','✓ Read'):t('Отметить прочитанным','Mark as read');
  }
  update();actions.append(toggle,mark);
  const quiz=el('section','','wr-quiz'),answer=el('details');
  answer.append(el('summary',t('Показать ответ','Show answer')),el('p',b.answer));
  quiz.append(el('strong',t('Проверить понимание','Check comprehension')),el('p',b.question),answer);
  const credit=el('details','','wr-credit');
  credit.append(el('summary',t('Источник и права','Source and rights')),el('p',b.rights),
   el('p',t('Перевод на русский, вопросы и карточки подготовлены с помощью ИИ. Уровень сложности примерный.',
    'Russian study translation, exercises and cards were prepared with AI assistance. Levels are approximate.')));
  if(b.source.startsWith('https://')){
   const link=el('a',t('Открыть источник ↗','Open source ↗'));link.href=b.source;link.target='_blank';link.rel='noopener noreferrer';
   credit.append(link);
  }
  const vocab=el('section','','wr-vocab'),practice=el('div','','wr-practice');
  const counter=el('strong'),check=button(t('Проверить себя здесь','Practise here'),()=>train(), 'wr-check');
  check.id='wr-check';
  let missing:number|undefined;
  // Use the importer's own exact-match rules, including earlier lesson revisions.
  // Re-plan on click in case another tab has edited the deck.
  try{if(flashcardsAvailable())missing=planLesson(studyStorage(),b.lesson).added;}catch{/* Reading remains available. */}
  const caption=missing===undefined?t('К карточкам','Go to cards'):
   missing===0?t('Открыть набор','Open deck'):t('Добавить '+missing+' в карточки','Add '+missing+' to flashcards');
  const study=button(caption,async()=>{
   if(busy)return;
   busy=study.disabled=back.disabled=close.disabled=true;
   try{
    if(!flashcardsAvailable())throw Error();
    const plan=planLesson(studyStorage(),b.lesson);
    if(plan.added)await applyStudyPlan(plan);
    if(!modal.open)return;
    window.dispatchEvent(new Event('pd-study-restored'));
    modal.close();start(plan.deck,b.id);
   }catch{
    notice.textContent=t('Не удалось открыть набор. Проверь соединение и место для личных карточек. Можно выбрать «Проверить себя здесь».',
     'Could not open this deck. Check your connection and personal card storage. You can still practise here.');
   }finally{busy=study.disabled=back.disabled=close.disabled=false;}
  },'wr-primary');
  study.id='wr-study';
  function refresh(){counter.textContent=t('Знаю ','Known ')+count(flags(b))+' / 10';}
  function train(){
   const bits=flags(b);
   const order=b.lesson.cards.map((_,i)=>i).sort((a,c)=>Number(bits[a])-Number(bits[c]));
   let step=0;
   function show(){
    if(step===order.length){
     practice.replaceChildren(el('strong',t('Готово!','Done!')),button(t('Повторить','Practise again'),train));
     practice.querySelector('button')?.focus();return;
    }
    const i=order[step],card=b.lesson.cards[i];
    const front=el('strong',card.front);front.lang=b.language;
    const [meaning,quote]=card.back.split('\n\n'),example=el('p',quote);example.lang=b.language;
    const reveal=button(t('Показать перевод','Show translation'),()=>{
     const rate=async(known:boolean)=>{
      yes.disabled=no.disabled=true;
      const bits=flags(b);
      const ok=await save(wordsKey(b.id),bits.slice(0,i)+(known?'1':'0')+bits.slice(i+1));
      refresh();
      if(ok){step++;show();}else yes.disabled=no.disabled=false;
     };
     const no=button(t('Ещё учу','Learning'),()=>rate(false)),yes=button(t('Знаю','I know it'),()=>rate(true),'wr-primary');
     const line=el('div','','wr-actions');line.append(no,yes);
     reveal.replaceWith(el('p',meaning),example,line);no.focus({preventScroll:true});line.scrollIntoView({block:'nearest'});
    });
    practice.replaceChildren(el('small',(step+1)+' / 10'),front,reveal);reveal.focus({preventScroll:true});
    practice.scrollIntoView({block:'nearest'});
   }
   check.hidden=true;show();
  }
  refresh();
  const headingWords=el('div','','wr-actions'),knownHere=el('div');
  knownHere.append(el('small',t('В этом тексте','In this text')),counter);
  headingWords.append(knownHere,check);
  const glossary=el('details'),words=el('dl');
  for(const c of b.lesson.cards){const dt=el('dt',c.front);dt.lang=b.language;words.append(dt,el('dd',c.back));}
  glossary.append(el('summary',t('Слова, переводы и цитаты','Words, translations and quotes')),words);
  const tracking=privateMode?t('Отметки урока хранятся в аккаунте.','Lesson marks stay in your account.'):
    t('Отметки урока хранятся в этом браузере.','Lesson marks stay in this browser.');
  vocab.append(headingWords,el('small',tracking+' '+t('В карточках — отдельное расписание повторений.','Flashcards have a separate review schedule.'),'wr-footnote'),practice,glossary);
  const footer=el('div','','wr-bar');
  const status=missing===undefined?t('Повторение','Review'):missing===0?t('Все слова в наборе','All cards saved'):
   missing===b.lesson.cards.length?t('Повторение','Review'):t('В наборе уже ','Already saved ')+(b.lesson.cards.length-missing);
  footer.append(el('small',status),study);
  page.append(el('small',b.author+' · '+b.year+' · '+theme(b)),title,credit,actions,copy,quiz,vocab);
  body.replaceChildren(page,footer);body.scrollTop=0;heading.focus({preventScroll:true});
 }
 document.body.append(modal);modal.showModal();
 const resume=initial&&editions.find(b=>b.id===initial);
 if(resume)story(resume);else catalog();
}
