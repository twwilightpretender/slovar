import {manualSource,newCardId,schedule,type Flashcard} from '../core/flashcards';
import {suggestDeck} from '../core/book-cards';
import {readFlashcards,writeFlashcard,savePlatinumPreference,platinumPreference,flushPreferences} from '../private/profile-storage';
import {sampleTitle,sentences,vocabulary} from './desktop-example';
import {uiEnglish} from './locale';
import {sprite} from './platinum-sprites';
import {setPixelLabel} from './platinum-pixel';
import {chooseReaderArchive} from './reader-archive';
import {createRoom} from './room';
import {el,button} from './study-elements';
import {studyTransfer} from './study-transfer';
import './desktop-welcome.css';

interface Actions {
 openFolder:()=>void|Promise<void>;
 starter:()=>Promise<void>;
 startDeck:(deck:string)=>void;
}

const seen='pd-desktop-welcome-v1';
const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const icon=(key:Parameters<typeof sprite>[0])=>{
 const span=el('span','','dw-icon');span.innerHTML=sprite(key);return span;
};

export function installDesktopWelcome(actions:Actions){
 const launcher=document.querySelector<HTMLDialogElement>('#pd-launcher');
 const settings=document.querySelector<HTMLDialogElement>('#settings');
 const dialog=el('dialog');dialog.id='desktop-welcome';
 dialog.setAttribute('aria-labelledby','desktop-heading');
 const room=createRoom(dialog);
 let initialVisit=false;
 const header=el('header'),left=el('section','','dw-page dw-left'),right=el('section','','dw-page dw-right');
 const spread=el('div','','dw-spread');spread.append(left,right);
 const shell=el('div','','dw-shell');shell.append(header,spread);
 dialog.append(shell);document.body.append(dialog);

 function remember(){
  try{localStorage.setItem(seen,'1');}catch{/* Showing the introduction again is harmless. */}
 }
 function close(){
  if(dialog.open)dialog.close();
 }
 function leave(){
  remember();close();
  if(launcher?.open)launcher.close();
 }
 function skip(){remember();close();}
 function pages(screen:'home'|'story'|'transfer',title:string){
  dialog.dataset.screen=screen;dialog.lang=uiEnglish()?'en':'ru';
  const brand=el('div','','dw-brand');
  brand.append(icon('reader'),el('span','Platinum Dict'));
  const back=button('← '+say('Назад','Back'),home,'dw-link');
  back.id='desktop-back';
  const skipButton=button(launcher?.open?say('В меню','Main menu')+'  →':say('Закрыть','Close'),skip,'dw-link');
  skipButton.id='desktop-skip';
  header.replaceChildren(screen==='home'?brand:back,skipButton);
  const heading=el('h1',title);heading.id='desktop-heading';heading.tabIndex=-1;
  left.replaceChildren();right.replaceChildren();dialog.scrollTop=0;
  return heading;
 }
 function focus(){
  if(!dialog.open)dialog.showModal();
  dialog.querySelector<HTMLElement>('#desktop-heading')?.focus({preventScroll:true});
  dialog.scrollTop=0;
 }
 function option(id:string,key:Parameters<typeof sprite>[0],label:string,hint:string,run:()=>void){
  const control=button('',run,'dw-option');control.id=id;
  const text=el('span'),description=el('small',hint);description.id=id+'-hint';
  control.setAttribute('aria-label',label);control.setAttribute('aria-describedby',description.id);
  text.append(el('strong',label),description);
  const arrow=el('span','→','dw-arrow');arrow.setAttribute('aria-hidden','true');
  control.append(icon(key),text,arrow);
  return control;
 }
 function illustration(){
  room.update([],0,uiEnglish());
  return room.view;
 }
 function home(){
  const heading=pages('home',say('С чего начнём?','Where to start?'));
  if(initialVisit)addLanguageSwitch();
  const logo=el('div','','dw-logo');setPixelLabel(logo,'PLATINUM DICT');logo.setAttribute('aria-hidden','true');
  const books=button(say('230 текстов с уроками  →','230 texts with lessons  →'),()=>{
    remember();window.dispatchEvent(new Event('platinum-editions'));
  },'dw-link');
  books.id='desktop-editions';
  left.append(illustration(),logo,el('p',say('Читайте книги, переводите слова и повторяйте их по карточкам.',
   'Read books, look up words and practise with flashcards.'),'dw-tagline'),books);
  const error=el('p','','dw-error');error.setAttribute('role','status');
  right.append(heading,
   option('desktop-example','reader',say('Попробовать на примере','Try a sample'),
    say('Первая карточка из рассказа. Словари не нужны.','A short story and your first card. No dictionaries required.'),story),
   option('desktop-starter','search',say('Подключить 8 словарей','Get 8 free dictionaries'),
    say('Переводы и определения. Без интернета.','Translations and definitions. Works offline.'),async()=>{
      const control=right.querySelector<HTMLButtonElement>('#desktop-starter')!;
      control.disabled=true;
      error.textContent=say('Устанавливаем словари…','Installing dictionaries…');
      try{await actions.starter();if(!dialog.open)remember();}
      finally{control.disabled=false;error.textContent='';}
    }),
   option('desktop-folder','library',say('Открыть свою папку','Open your folder'),
    say('Подключите словари с компьютера.','Connect dictionaries on this computer.'),async()=>{
     // The desktop client closes the welcome only after a folder is chosen.
     // Cancelling the native dialog leaves these three choices available.
     try{await actions.openFolder();if(!dialog.open)remember();}
     catch{
      home();
      right.querySelector('.dw-error')!.textContent=say('Не удалось открыть папку. Проверьте доступ и повторите.',
       'Could not open this folder. Check access and try again.');
     }
    }),
   option('desktop-transfer','cards',say('Перенести с сайта','Import from the website'),
    say('Книги, заметки и прогресс занятий.','Books, notes and study progress.'),transfer),error);
  focus();
 }
 function transfer(){
  const heading=pages('transfer',say('Перенести с сайта','Import from the website'));
  left.append(heading,el('p',say('В браузере сохраните две копии. В приложении откройте их по очереди.',
   'Save two backups in your browser, then open them here one at a time.')));
  const steps=el('ol');
  for(const [title,description] of [
   [say('Карточки и прогресс','Cards and progress'),say('Мой прогресс → Перенос карточек и прогресса → Скачать копию.',
    'My progress → Move cards and progress → Download a copy.')],
   [say('Книги и заметки','Books and notes'),say('Читать файл → меню «⋯» → Личный исследовательский архив → Скачать архив.',
    'Read a file → “⋯” menu → Personal research archive → Download archive.')],
  ]){
   const item=el('li');item.append(el('strong',title),el('p',description));steps.append(item);
  }
  left.append(steps,el('p',say('Папку со словарями подключите отдельно.','Connect your dictionary folder separately.'),'dw-note'));
  const progress=studyTransfer(uiEnglish(),()=>{},true);progress.id='desktop-study-transfer';
  const archive=button(say('Выбрать архив читалки','Choose reader archive'),()=>void chooseReaderArchive(),'dw-action');
  archive.id='desktop-reader-archive';
  right.append(el('h2',say('Карточки и прогресс','Cards and progress')),progress,
   el('h2',say('Книги и заметки','Books and notes')),
   el('p',say('Для восстановления нужна пустая читалка. Выберите файл .slovar-archive. После восстановления приложение перезагрузится.',
    'The reader must be empty. Choose a .slovar-archive file. The app reloads after restoring your library.')),archive);
  remember();focus();
 }

 function story(){
  const heading=pages('story',sampleTitle);heading.lang='en';
  const passage=el('div','','dw-passage');passage.lang='en';
  const prompt=el('p',say('Нажмите на любое слово в рассказе.','Click any word in the story.'),'dw-prompt');
  left.append(el('small',say('Английский → Русский','English → Russian'),'dw-label'),heading,passage,prompt);
  const detail=el('div','','dw-detail');detail.setAttribute('aria-live','polite');
  detail.append(illustration(),el('h2',say('Что оставил воробей?','What did the sparrow leave?')),
   el('p',say('Выберите слово, чтобы увидеть перевод и сделать карточку.',
    'Select a word to see its meaning and make a flashcard.')));
  right.append(detail);
  for(const [line,translation] of sentences){
   const paragraph=el('p');
   for(const token of line.match(/in return|[a-z]+|[^a-z]+/gi)??[]){
    const word=token.toLowerCase(),entry=vocabulary[word];
    if(!entry){paragraph.append(token);continue;}
    const pick=button(token,()=>{
     for(const selected of passage.querySelectorAll('[aria-pressed=true]'))selected.setAttribute('aria-pressed','false');
     pick.setAttribute('aria-pressed','true');show(word,line,translation);
    },entry.feature?'dw-feature':'');
    pick.addEventListener('click',event=>{
     if(!event.detail)detail.querySelector('button')?.focus();
    });
    pick.dataset.word=word;pick.setAttribute('aria-pressed','false');paragraph.append(pick);
   }
   passage.append(paragraph);
  }
  function show(word:string,line:string,translation:string){
   const {ru,hint}=vocabulary[word];
   const term=el('h2',word);term.lang='en';
   const gloss=el('p',ru,'dw-gloss');gloss.lang='ru';
   const context=el('blockquote'),sentence=el('p',line),meaning=el('p',translation);
   sentence.lang='en';meaning.lang='ru';context.append(sentence,meaning);
   const status=el('p','','dw-error');status.setAttribute('role','status');
   detail.replaceChildren(el('small',say('Перевод','Translation'),'dw-label'),term,gloss);
   if(hint)detail.append(el('p',hint,'dw-note'));
   detail.append(context);
   function study(deck:string){leave();actions.startDeck(deck);}
   const find=(cards:Flashcard[])=>cards.find(card=>card.sourceName===sampleTitle&&card.sourceId==='slovar:manual:en'&&card.heading===word);
   function existing(card:Flashcard){
    const due=schedule(card).due;
    detail.append(el('p',say('В наборе «','In “')+card.deck+say('»','”'),'dw-note'));
    if(due<=Date.now())detail.append(button(say('Начать занятие','Start studying'),()=>study(card.deck),'dw-action'));
    else detail.append(el('p',say('Следующее повторение · ','Next review · ')+new Date(due).toLocaleString(uiEnglish()?'en':'ru'),'dw-note'));
   }
   const make=button(say('Создать карточку','Make a card'),()=>{
    const label=el('label',say('Ответ на карточке','Card answer'));
    const field=el('input');field.value=ru;field.maxLength=256;field.lang='ru';label.append(field);
    const save=button(say('Сохранить и учить','Save and study'),()=>{
     if(!field.value.trim())return;
     try{
      const current=readFlashcards();
      if(find(current)){show(word,line,translation);return;}
      const deck=current.find(c=>c.sourceName===sampleTitle&&c.sourceId==='slovar:manual:en')?.deck??
       suggestDeck(say('Первый рассказ','First story'),new Set(current.map(c=>c.deck)));
      const now=Date.now();
      writeFlashcard({...manualSource('en',sampleTitle,word),id:newCardId(),front:word,back:field.value.trim()+'\n\n'+line,
       deck,createdAt:now,due:now,interval:0,reviews:0},null);
      study(deck);
     }catch{
      status.textContent=say('Не удалось сохранить карточку. Проверьте свободное место и доступ к хранилищу.',
       'Could not save your card. Check available space and storage access.');
     }
    },'dw-action');
    field.oninput=()=>{save.disabled=!field.value.trim();};
    field.onkeydown=e=>{
     if(e.key==='Enter'&&!e.isComposing&&!e.repeat){e.preventDefault();save.click();}
    };
    save.id='desktop-study';
    detail.replaceChildren(el('small',say('Лицевая сторона','Front'),'dw-label'),term,label,
     el('p',say('На обороте также будет фраза из рассказа.','The sentence from the story will appear on the back too.'),'dw-note'),
     sentence,save,status);
    field.focus();field.select();
   },'dw-action');
   make.id='desktop-make-card';
   try{
    const saved=find(readFlashcards());
    if(saved)existing(saved);else detail.append(make,status);
   }catch{
    detail.append(el('p',say('Карточки недоступны. Проверьте хранилище приложения.','Cards unavailable. Check app storage.'),'dw-error'));
   }
  }
  remember();focus();
 }

 function open(initial=false){
  initialVisit=initial;
  if(settings?.open)settings.close();
  home();
 }
 function firstRun(){
  let shown=false;
  try{shown=localStorage.getItem(seen)==='1';}catch{/* Keep the sample usable without storage. */}
  if(shown)return;
  open(true);
 }
 function addLanguageSwitch(){
  // Only offer the immediate language change on first launch. Returning to
  // this dialog from an edited book must never reload an unsaved workspace.
  const language=button(say('English','Русский'),async()=>{
   const next=uiEnglish()?'ru':'en';
   language.disabled=true;
   savePlatinumPreference('pd-lang',next);
   if(platinumPreference('pd-lang','')===next&&await flushPreferences()){
    // Visiting the sample or import instructions marked this introduction
    // as seen. Stay on its home page across the language reload.
    try{localStorage.removeItem(seen);}catch{/* Storage is optional. */}
    location.reload();
    return;
   }
   language.disabled=false;
   const error=right.querySelector('.dw-error');
   if(error)error.textContent=say('Не удалось сохранить язык. Проверьте доступ к хранилищу.',
     'Unable to save the language. Check storage access.');
  },'dw-link');
  language.id='desktop-language';
  language.lang=uiEnglish()?'ru':'en';
  header.insertBefore(language,header.lastChild);
 }
 function backOrClose(){
  if(dialog.dataset.screen==='home')skip();else home();
 }
 // Chromium can send a non-cancelable dialog cancel event on a second
 // Escape and dismiss the launcher underneath. Handle the key first.
 dialog.onkeydown=event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.isComposing)return;
  event.preventDefault();event.stopPropagation();
  if(!event.repeat)backOrClose();
 };
 dialog.oncancel=event=>{event.preventDefault();backOrClose();};
 const row=el('div','','srow');
 const label=el('span',say('Быстрый старт','Quick start'));
 const hint=el('small',say('Рассказ, подключение словарей и перенос с сайта','Sample story, dictionary folder and website import'));
 hint.id='desktop-welcome-description';label.append(hint);
 const launch=button(say('Открыть','Open'),()=>open(),'chip');launch.id='desktop-welcome-open';
 launch.setAttribute('aria-label',say('Открыть быстрый старт','Open quick start'));
 launch.setAttribute('aria-describedby',hint.id);
 launch.setAttribute('aria-haspopup','dialog');
 row.append(label,launch);settings?.querySelector('section')?.append(row);
 return {open,close,firstRun};
}
