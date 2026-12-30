import {resumeTarget} from './reading-resume';
import {supportButton} from './support';
import {sprite} from './platinum-sprites';
import {createProgressButton,launcherRoom} from './platinum-progress';
import {tr} from './locale';
import {publicTelemetry,publicAnalyticsNotice} from './public-analytics';
// Opt-in integration: existing search, library, reader and profiles remain authoritative.
import './platinum.css';
import publicLauncherStyles from './launcher-public.css?inline';
import {installSourceIndex} from './platinum-index';
import {coverReserve,launcherCovers} from './platinum-covers';
import {setPixelLabel} from './platinum-pixel';
import {MenuAudio} from './platinum-audio';
import {BookFlight} from './platinum-flight';
import {flashcardsAvailable,countersAvailable,counterNotice,platinumPreference,savePlatinumPreference,flushPreferences} from '../private/profile-storage';
import type {installFlashcards} from './platinum-cards';
import {configureInterface} from './interface-mode';
export const platinumPreview=configureInterface();
type Action='home'|'search'|'library'|'linguistics'|'reader'|'compare'|'settings'|'cards'|'coverage';
const names:Record<Action,[string,string]>={home:['Меню','Menu'],search:['Поиск','Search'],library:['Библиотека','Library'],linguistics:['Лингвистика','Linguistics'],reader:['Читалка','Reader'],compare:['Сравнение','Compare'],settings:['Настройки','Settings'],cards:['Карточки слов','Flashcards'],coverage:['Анализ книги','Book analysis']};
const paths:Record<Action,string>={home:'M3 10 12 3l9 7v11h-6v-7H9v7H3z',search:'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',library:'M4 3h4v18H4zM11 3h4v18h-4zM18 5l3-1 2 16-3 1z',linguistics:'M3 20 9 4l6 16M5 15h8M16 8h6M19 8v12',reader:'M12 6C8 3 5 3 2 4v15c4-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-6-1-10 2zM12 6v15',compare:'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',settings:'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',cards:'M4 5h14v16H4zM7 2h14v16M7 10h8m-8 4h6',coverage:'M3 3v18h18M7 17v-5m5 5V6m5 11v-8'};
const svg=(p:string)=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+p+'"/></svg>';
const btn=(label:string,cls='')=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;return b;};
const el=(id:string)=>document.getElementById(id);
const click=(id:string)=>el(id)?.click();
export function installPlatinum(privateMode:boolean,onSearch:()=>void,onLibrary:()=>void,onAnalysis:()=>void,onAll:(on:boolean,ids?:ReadonlySet<string>)=>(()=>void)|undefined,onPalette:(id:string)=>void,getPalette:()=>string,onJump:(card:HTMLElement)=>void,flashcards?:ReturnType<typeof installFlashcards>,readerAvailable=!privateMode,openCoverage?:()=>void,librarySources:()=>readonly {id:string}[]=()=>[],visitText?:(docId?:string,offset?:number,quote?:string)=>Promise<boolean>){
 if(!platinumPreview)return;
 // Only the web launcher has both the download and privacy controls.
 if(import.meta.env.MODE==='production'){
   const style=document.createElement('style');
   style.textContent=publicLauncherStyles;
   document.head.append(style);
 }
 document.title='Platinum Dict';
 const override=new URLSearchParams(location.search).get('pixel');
 const workspaceLanguage=document.documentElement.lang;
 const applied=workspaceLanguage==='en'?1:0;
 let lang:0|1=applied,pixelNav=override===null?platinumPreference('pd-pixel','1')==='1':override!=='0';
 let active:Action='search';let motion=platinumPreference('pd-motion','1')==='1';
 const root=document.documentElement;
 const dialog=document.createElement('dialog');dialog.id='pd-launcher';dialog.setAttribute('aria-label','Platinum Dict');
 const audio=new MenuAudio(()=>dialog.open);audio.enabled=platinumPreference('pd-sound','0')==='1';
 // Saved sound is a preference, not permission to autoplay before a gesture.
 dialog.addEventListener('pointerdown',()=>{if(audio.enabled)void audio.unlock();},{once:true});
 dialog.addEventListener('keydown',()=>{if(audio.enabled)void audio.unlock();},{once:true});
 const flight=new BookFlight(dialog);
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 const pixelButton=(label:string,cls='')=>{const b=btn('',cls);setPixelLabel(b,label);b.setAttribute('aria-label',label);return b;};
 const aside=document.querySelector<HTMLElement>('body > aside')!;
 const out=el('out')!;
 const nav=document.createElement('nav');nav.className='pd-nav';nav.setAttribute('aria-label',tr('Рабочее пространство'));
 const mobile=document.createElement('nav');mobile.className='pd-mobile';mobile.setAttribute('aria-label',tr('Мобильная навигация'));
 const brand=el('brand-home')!;
 brand.replaceChildren();const mark=document.createElement('img');mark.src=coverReserve;mark.alt='';mark.className='pd-cover';brand.append(mark);const wordmark=document.createElement('span');wordmark.className='pd-wordmark';wordmark.textContent='Platinum Dict';brand.append(wordmark);
 brand.title=tr('Меню');brand.onclick=()=>openMenu();
 const scope=btn(tr('Словари для поиска'),'pd-scope');
 const scopeNode=el('scope')!;
 const scopeText=(ru:string,en:string)=>applied?en:ru;
 const plural=new Intl.PluralRules(applied?'en':'ru');
 const reset=btn(scopeText('Снять ограничение поиска','Clear search scope'),'chip');
 reset.onclick=()=>scopeNode?.querySelector<HTMLButtonElement>('[data-scope=""]')?.click();
 const refreshScope=()=>{
   const data=scopeNode?.dataset;
   scope.textContent=tr('Словари для поиска');scope.title=scope.textContent;
   if(data?.pdScopeCount!==undefined){
     const label=document.createElement('span'),count=document.createElement('span');
     label.textContent=data.pdScopeActive==='true'?data.pdScopeLabel||'':scopeText('Все языки','All languages');
     label.classList.toggle('pd-value',data.pdCustomScope==='true');
     count.className='pd-value';count.textContent=data.pdScopeCount;
     const form=plural.select(Number(data.pdScopeCount));
     const unit=scopeText(form==='one'?'словарь':form==='few'?'словаря':'словарей',form==='one'?'dictionary':'dictionaries');
     scope.replaceChildren(label,' · ',count,' '+unit);
     scope.title=scope.textContent||'';
     reset.hidden=data.pdScopeActive!=='true';
   }
 };
 if(scopeNode)new MutationObserver(refreshScope).observe(scopeNode,{attributes:true,attributeFilter:['data-pd-scope-count','data-pd-scope-label','data-pd-custom-scope','data-pd-scope-active']});refreshScope();
 const dictlist=el('dictlist')!,placeholder=document.createComment('Original dictionary-list position');dictlist.before(placeholder);
 const panel=document.createElement('section');panel.className='pd-scope-panel';panel.hidden=true;panel.id='pd-scope-panel';
 const panelHead=document.createElement('div');panelHead.className='pd-scope-head';
 const filter=document.createElement('input');filter.type='search';filter.placeholder=tr('Найти словарь…');filter.setAttribute('aria-label',tr('Фильтр словарей'));
 const all=btn(''),none=btn('');
 panelHead.append(filter,all,none);
 const global=document.createElement('details');global.className='pd-all-sources';
 const globalTitle=document.createElement('summary'),allOn=btn('','chip'),allOff=btn('','chip');
 global.append(globalTitle,allOn,allOff);
 const notice=document.createElement('div'),message=document.createElement('span'),undo=btn(scopeText('Отменить','Undo'),'chip');
 notice.className='pd-bulk-notice';message.setAttribute('role','status');notice.append(message,undo);
 undo.hidden=true;panel.append(panelHead,notice,global,reset);
 const readyRows=()=>[...dictlist.querySelectorAll<HTMLElement>('.dict[data-ready=true]')];
 const applyFilter=()=>{
   const q=filter.value.trim().toLowerCase();
   for(const row of dictlist.querySelectorAll<HTMLElement>('.dict'))row.toggleAttribute('data-pd-filtered',!!q&&!row.textContent?.toLowerCase().includes(q));
   const total=Number(scopeNode?.dataset.pdReadyCount||0);
   const count=readyRows().filter(row=>!row.hasAttribute('data-pd-filtered')).length;
   const subset=count!==total||!!q;
   all.textContent=(subset?scopeText('Включить показанные','Enable shown'):scopeText('Включить все','Enable all'))+' ('+count+')';
   none.textContent=(subset?scopeText('Выключить показанные','Disable shown'):scopeText('Выключить все','Disable all'))+' ('+count+')';
   none.disabled=all.disabled=!count;
   global.hidden=!subset||!total;
   globalTitle.textContent=scopeText('Все словари, включая скрытые фильтром','All dictionaries, including hidden rows')+' ('+total+')';
   allOn.textContent=scopeText('Включить все','Enable all')+' ('+total+')';
   allOff.textContent=scopeText('Выключить все','Disable all')+' ('+total+')';
 };
 const bulk=(on:boolean,every=false)=>{
   const ids=every?undefined:new Set(readyRows().filter(row=>!row.hasAttribute('data-pd-filtered')).map(row=>row.dataset.id!));
   const revert=onAll(on,ids);
   if(!revert)return;
   message.textContent=scopeText('Выбор обновлён','Selection updated');
   undo.hidden=false;
   undo.onclick=()=>{undo.hidden=true;undo.onclick=null;revert();message.textContent=scopeText('Выбор восстановлен','Selection restored');filter.focus();};
 };
 all.onclick=()=>bulk(true);none.onclick=()=>bulk(false);
 allOn.onclick=()=>bulk(true,true);allOff.onclick=()=>bulk(false,true);
 const clearUndo=()=>{undo.hidden=true;undo.onclick=null;message.textContent='';};
 window.addEventListener('library-source-changed',clearUndo);
 dictlist.addEventListener('change',clearUndo);
 filter.oninput=applyFilter;new MutationObserver(applyFilter).observe(dictlist,{childList:true});
 const closeScope=()=>{if(panel.hidden)return;panel.hidden=true;placeholder.after(dictlist);filter.value='';global.open=false;clearUndo();applyFilter();scope.setAttribute('aria-expanded','false');};
 scope.setAttribute('aria-controls',panel.id);scope.setAttribute('aria-expanded','false');
 scope.onclick=()=>{if(!panel.hidden){closeScope();return;}panel.hidden=false;panel.append(dictlist);panel.scrollTop=0;applyFilter();scope.setAttribute('aria-expanded','true');};
 new MutationObserver(()=>{if(document.body.classList.contains('drawer'))closeScope();}).observe(document.body,{attributes:true,attributeFilter:['class']});
 const controls=document.createElement('div');controls.className='pd-controls';controls.append(scope);scopeNode.before(controls,panel);
 panel.prepend(scopeNode);
 panel.setAttribute('aria-label',tr('Словари для поиска'));
 document.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||panel.hidden||document.querySelector('dialog[open]'))return;
   if(e.target===filter&&filter.value)return;
   if(panel.contains(e.target as Node)||e.target===scope){
     e.preventDefault();e.stopPropagation();closeScope();scope.focus();
   }
 },true);
 document.addEventListener('click',e=>{
   if(!panel.hidden&&!e.composedPath().includes(panel)&&!e.composedPath().includes(scope))closeScope();
 });
 el('q')?.addEventListener('focus',closeScope);
 installSourceIndex(aside,out,document.querySelector<HTMLElement>('.search')!,()=>applied,onJump);
 const fontToggle=btn('','pd-font-toggle');
 const updateFont=()=>{root.dataset.pdChrome=pixelNav?'pixel':'editorial';fontToggle.textContent=pixelNav?(applied?'Aa · Editorial type':'Aa · Обычный шрифт'):(applied?'Aa · Pixel type':'Aa · Пиксельный шрифт');fontToggle.setAttribute('aria-pressed',String(pixelNav));const b=el('pd-settings-font');if(b)b.textContent=pixelNav?(applied?'Interface font: pixel':'Шрифт интерфейса: пиксельный'):(applied?'Interface font: editorial':'Шрифт интерфейса: обычный');};
 fontToggle.onclick=()=>{pixelNav=!pixelNav;savePlatinumPreference('pd-pixel',pixelNav?'1':'0');updateFont();refreshNav();};
 updateFont();aside.querySelector('.side-foot')?.before(fontToggle);
 const settingsFont=btn('Шрифт интерфейса: пиксельный','chip');settingsFont.id='pd-settings-font';settingsFont.onclick=()=>fontToggle.click();el('settings')?.querySelector('#settitle')?.after(settingsFont);updateFont();
 const activate=(a:Action)=>{
   // The navigation buttons are actions, not a request to type.
   const focused=document.activeElement;
   if(focused instanceof HTMLInputElement||focused instanceof HTMLTextAreaElement)focused.blur();
   if(a!=='cards')flashcards?.close();
   if(a!=='coverage'){const c=el('coverage-workspace') as HTMLDialogElement|null;if(c?.open)c.close();}
   if(a!=='library'){const lib=el('library-dialog') as HTMLDialogElement|null;if(lib?.open)lib.close();}
   if(a==='home'){openMenu();return;}
   if(dialog.open)dialog.close();audio.stop();closeScope();
       active=a;refreshNav();
    if(!privateMode)publicTelemetry.record('mode_'+a);
   if(a==='cards'){flashcards?.open();return;}
   if(a==='coverage'){openCoverage?.();return;}
   if(a==='search')onSearch();
   if(a==='library'){(el('q') as HTMLInputElement|null)?.blur();onLibrary();}
   if(a==='linguistics')onAnalysis();
   if(a==='reader'&&document.querySelector<HTMLElement>('.workspace')?.dataset.reader!=='reading')click('reader-open');
   if(a==='compare')document.querySelector<HTMLButtonElement>('[data-workspace-action=compare]')?.click();
   if(a==='settings')click('settingsbtn');
 };
 const item=(a:Action,cls:string)=>{
   const label=a==='reader'&&cls==='pd-game'?(lang?'Read a file':'Читать файл'):names[a][cls==='pd-game'?lang:applied];
   const b=btn('',cls);b.dataset.pdAction=a;b.innerHTML=cls==='pd-game'&&a!=='home'&&a!=='compare'?sprite(a):svg(paths[a]);
   const span=document.createElement('span');span.textContent=label;b.append(span);b.title=label;b.setAttribute('aria-label',label);
   if(a===active)b.setAttribute('aria-current','page');
   if((a==='cards'&&!flashcardsAvailable())||(a==='reader'&&!readerAvailable)){b.disabled=true;b.title=a==='cards'?tr('Карточки недоступны на текущем сервере'):tr('Читалка недоступна в текущей серверной сборке');}
   if(cls==='pd-game'||pixelNav){setPixelLabel(span,label);}b.onclick=()=>{audio.tone();activate(a);};return b;
 };
 function refreshNav(){
   nav.replaceChildren(...(['home','search','library','cards','linguistics','reader','compare',...(openCoverage?['coverage']:[]),'settings'] as Action[]).map(a=>item(a,'pd-nav-item')));
   mobile.replaceChildren(...(['search','library','cards'] as Action[]).map(a=>item(a,'pd-nav-item')));
 }
 aside.insertBefore(nav,aside.querySelector('.pd-source-index'));document.body.append(mobile);refreshNav();
 const mobileHome=btn('','pd-mobile-home');mobileHome.innerHTML=svg(paths.home);mobileHome.title=tr('Главное меню');mobileHome.setAttribute('aria-label',tr('Главное меню'));mobileHome.onclick=()=>openMenu();document.querySelector('.sbox')?.prepend(mobileHome);
 const drawerButton=el('menubtn');if(drawerButton){drawerButton.title=tr('Словари и настройки');drawerButton.setAttribute('aria-label',drawerButton.title);}
 const updateActive=()=>{const workspace=document.querySelector<HTMLElement>('.workspace');if(!workspace)return;const next=(el('coverage-workspace') as HTMLDialogElement|null)?.open?'coverage':flashcards?.view.open?'cards':(el('library-dialog') as HTMLDialogElement|null)?.open?'library':workspace.dataset.reader==='reading'?'reader':workspace.dataset.profile!=='dictionary'?'linguistics':'search';if(next!==active){active=next;refreshNav();}};
 const workspace=document.querySelector('.workspace');if(workspace)new MutationObserver(updateActive).observe(workspace,{attributes:true,attributeFilter:['data-profile','data-reader']});
 for(const id of ['library-dialog','settings','concept-dialog','pd-card-workspace','coverage-workspace'])el(id)?.addEventListener('close',updateActive);
 // The launcher is a native dialog, so it leaves the actual workspace and its state intact.
 const room=launcherRoom(dialog,()=>!!lang);
 const tutor=async()=>{
  if(!dialog.open||!room.studio||!visitText||!flashcardsAvailable())return;
  try{
   const {openTutor}=await import('./tutor');
   await openTutor(dialog,!!lang,visitText,room.refresh);
  }catch{
   const trigger=document.getElementById('pd-tutor-open');
   if(trigger)trigger.textContent=lang?'Retry lesson':'Повторить загрузку';
  }
 };
 window.addEventListener('platinum-open-tutor',tutor);
 let loadingReaders=false;
 async function openReaders(id?:string){
   if(!flashcards||!dialog.open||loadingReaders||document.getElementById('pd-readers'))return;
   const control=document.getElementById('pd-readers-open');
   if(!control)return;
   loadingReaders=true;control.setAttribute('aria-busy','true');
   try{
     const {showReaders}=await import('./web-readers');
     if(!dialog.open||!control.isConnected)return;
     showReaders(dialog,!!lang,privateMode,(deck,story)=>{
       dialog.close();audio.stop();closeScope();active='cards';refreshNav();
       flashcards.startDeck(deck,()=>{openMenu();void openReaders(story);});
     },id);
   }catch{
     control.textContent=lang?'Retry textbook':'Загрузить учебник ещё раз';
   }finally{loadingReaders=false;control.removeAttribute('aria-busy');}
 }
 function refreshBindings(){
   const covers=launcherCovers(librarySources());
   dialog.querySelectorAll<HTMLImageElement>('.pd-book-float').forEach((img,i)=>{
     if(img.src!==covers[i].url)img.src=covers[i].url;
   });
 }
 window.addEventListener('library-source-changed',refreshBindings);
 const desktop=import.meta.env?.MODE==='desktop';
 // Desktop shortcuts and fonts can finish loading after the first frame.
 // Their size changes move the safe areas for the decorative books.
 const flightBounds=desktop?new ResizeObserver(layoutFlights):undefined;
 let choose=!desktop;
 if(desktop)dialog.dataset.layout='desktop';
 const draw=()=>{
   flight.clear();const focusedIndex=[...dialog.querySelectorAll('button')].findIndex(b=>b===document.activeElement);
   const screen=dialog.dataset.screen;
   dialog.replaceChildren();const top=document.createElement('div');top.className='pd-launch-top';
   const language=pixelButton(lang?'EN / RU':'RU / EN');language.onclick=()=>{lang=lang===0?1:0;savePlatinumPreference('pd-lang',lang?'en':'ru');draw();};
   const theme=pixelButton(root.dataset.theme==='dark'?(lang?'LIGHT':'СВЕТ'):(lang?'DARK':'ТЬМА'));theme.setAttribute('aria-label',lang?(root.dataset.theme==='dark'?'Light theme':'Dark theme'):(root.dataset.theme==='dark'?'Светлая тема':'Тёмная тема'));theme.onclick=()=>{click('theme');draw();audio.sync();};
   const labels:Record<string,[string,string]>={platinum:['Platinum','Platinum'],classic:['Классика','Classic'],graphite:['Графит','Graphite'],paper:['Бумага','Paper'],forest:['Лес','Forest'],ocean:['Океан','Ocean'],sakura:['Сакура','Sakura'],sunset:['Закат','Sunset'],night:['Ночь','Night'],violet:['Пастель','Soft']};
   const sound=pixelButton(audio.enabled?(lang?'SOUND ON':'ЗВУК ВКЛ'):(lang?'SOUND OFF':'ЗВУК ВЫКЛ'));sound.setAttribute('aria-pressed',String(audio.enabled));sound.title=lang?'Menu music':'Музыка меню';sound.onclick=()=>{audio.enabled=!audio.enabled;if(audio.enabled)void audio.unlock().then(()=>{savePlatinumPreference('pd-sound',audio.enabled?'1':'0');draw();});else{savePlatinumPreference('pd-sound','0');audio.stop();draw();}};
   // Native select received the dialog's initial focus on iOS, opening its picker.
   // A real button opens our palette only on an explicit activation.
   const paletteWrap=document.createElement('div');paletteWrap.className='pd-palette-wrap';
   const palette=pixelButton(labels[getPalette()]?.[lang]||'Platinum','pd-palette-trigger');
   palette.setAttribute('aria-label',lang?'Color palette':'Цветовая палитра');palette.setAttribute('aria-expanded','false');palette.setAttribute('aria-controls','pd-palette-options');
   const options=document.createElement('div');options.id='pd-palette-options';options.className='pd-palette-options';options.hidden=true;options.setAttribute('role','group');options.setAttribute('aria-label',lang?'Color palette':'Цветовая палитра');
   const closePalette=()=>{options.hidden=true;palette.setAttribute('aria-expanded','false');};
   palette.onclick=()=>{options.hidden=!options.hidden;palette.setAttribute('aria-expanded',String(!options.hidden));};
   for(const [id,label] of Object.entries(labels)){const b=btn(label[lang],'pd-palette-option');b.dataset.paletteChoice=id;b.setAttribute('aria-pressed',String(id===getPalette()));b.onclick=()=>{onPalette(id);draw();dialog.querySelector<HTMLButtonElement>('.pd-palette-trigger')?.focus({preventScroll:true});};options.append(b);}
   paletteWrap.onkeydown=e=>{if(e.key==='Escape'&&!options.hidden){e.preventDefault();e.stopPropagation();closePalette();palette.focus({preventScroll:true});}};
   paletteWrap.addEventListener('focusout',e=>{if(e.relatedTarget instanceof Node&&!paletteWrap.contains(e.relatedTarget))closePalette();});
   dialog.onpointerdown=e=>{if(e.target instanceof Node&&!paletteWrap.contains(e.target))closePalette();};
   paletteWrap.append(palette,options);top.append(paletteWrap,theme,sound,language);
   const main=document.createElement('div');main.className='pd-launch-main';const logo=document.createElement('h1');setPixelLabel(logo,'PLATINUM DICT');logo.setAttribute('aria-label','Platinum Dict');logo.tabIndex=-1;logo.setAttribute('autofocus','');
   room.render();
   const subtitle=document.createElement('p');
   subtitle.textContent=choose?(lang?'Choose your device':'Выберите устройство'):(lang?'Main menu':'Главное меню');
   main.append(room.art,logo,subtitle);
   if(desktop)window.dispatchEvent(new CustomEvent('platinum-draw-shortcuts',{detail:{main,lang}}));
   dialog.dataset.screen=choose?'choice':'menu';
   dialog.lang=lang?'en':'ru';
   const extras=document.createElement('div');extras.className='pd-launch-extras';
   extras.append(createProgressButton(!!lang,room.refresh));
   if(room.studio)extras.append(room.studio);
   if(room.studio&&readerAvailable&&visitText&&flashcardsAvailable()){
    const learn=btn('','pd-studio-button pd-ui-label');
    learn.id='pd-tutor-open';learn.setAttribute('aria-haspopup','dialog');
    learn.innerHTML='<svg viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true"><path fill="#442835" d="M1 6h9v1h4V6h9v14h-9v1h-4v-1H1z"/><path fill="#ffb043" d="M2 7h8v1h4V7h8v12h-9v1h-2v-1H2z"/><path fill="#ffe6aa" d="M3 6h7v1h1v10h-1v-1H3zm10 1h1V6h7v10h-7v1h-1z"/><path fill="#8f5446" d="M4 9h5v1H4zm0 3h4v1H4zm11-3h5v1h-5zm0 3h4v1h-4z"/><path fill="#bb403c" d="M15 5h3v7h-1v-1h-1v1h-1z"/></svg>';
    learn.append(document.createTextNode(lang?'Lesson':'Занятие'));
    learn.onclick=tutor;extras.append(learn);
   }
   let books:HTMLButtonElement|undefined;
   if(desktop||(readerAvailable&&flashcards&&flashcardsAvailable())){
     books=btn('','pd-game');
     books.id='pd-readers-open';books.setAttribute('aria-haspopup','dialog');
     books.innerHTML='<svg viewBox="0 0 20 20" fill="none" shape-rendering="crispEdges" aria-hidden="true"><path fill="#442835" d="M1 3h6v1h6V2h5v14h-5v1H7v-1H1Z"/><path fill="#388076" d="M2 4h4v11H2Z"/><path fill="#eaba66" d="M8 5h4v11H8Z"/><path fill="#c94c41" d="M14 3h3v12h-3Z"/><path stroke="#fff1cd" d="M2 7h4m-4 6h4m2-5h4m-4 6h4m2-8h3m-3 7h3"/></svg>';
     const label=lang?'Textbook':'Учебник',caption=document.createElement('span');
     setPixelLabel(caption,label);books.setAttribute('aria-label',label);books.append(caption);
     books.onclick=()=>{audio.tone();if(desktop)window.dispatchEvent(new Event('platinum-editions'));else void openReaders();};
   }
   if(import.meta.env.PLATINUM_SUPPORT_JSON){
     extras.append(supportButton(room.view,dialog,!!lang,desktop,import.meta.env.PLATINUM_SUPPORT_JSON));
   }
   if(choose){
     const choices=document.createElement('div');choices.className='pd-choice';
     for(const [label,isMobile] of [[lang?'Desktop':'Компьютер',false],[lang?'Mobile':'Телефон',true]] as const){
       const b=btn('','pd-game');
       const caption=document.createElement('span');
       setPixelLabel(caption,label);
       b.innerHTML=sprite(isMobile?'mobile':'desktop');
       b.append(caption);
       b.setAttribute('aria-label',label);
       b.onclick=()=>{
         audio.tone();
         choose=false;
         dialog.dataset.layout=isMobile?'mobile':'desktop';
         document.documentElement.toggleAttribute('data-phone-layout',isMobile);
         draw();
       };
       choices.append(b);
     }
     const entry=document.createElement('div');entry.className='pd-entry';
     entry.append(choices);
     if(books)entry.append(books);
     main.append(entry,extras);
   }else{
     const menu=document.createElement('div');menu.className='pd-menu';
     menu.append(item('search','pd-game'));
     if(books)menu.append(books);
     menu.append(item('cards','pd-game'),item('reader','pd-game'),item('library','pd-game'),item('linguistics','pd-game'));
     if(openCoverage)menu.append(item('coverage','pd-game'));
     if(desktop){
       const label=lang?'My books':'Мои книги';
       const shelf=btn('','pd-game');
       shelf.dataset.pdAction='shelf';shelf.setAttribute('aria-label',label);
       shelf.innerHTML=sprite('shelf');
       const caption=document.createElement('span');
       setPixelLabel(caption,label);shelf.append(caption);
       shelf.onclick=()=>{audio.tone();window.dispatchEvent(new Event('platinum-shelf'));};
       menu.append(shelf);
     }else if(readerAvailable&&visitText){
       const target=resumeTarget(!!lang);
       if(target){
         const resume=btn('','pd-game pd-resume');
         const caption=document.createElement('span');
         caption.textContent=(lang?'Continue · ':'Продолжить · ')+target.title;
         resume.title=caption.textContent;resume.append(caption);
         resume.onclick=async()=>{
           resume.disabled=true;
           try{
             if(await visitText(target.id)){dialog.close();audio.stop();closeScope();}
             else activate('reader');
           }catch{activate('reader');}finally{resume.disabled=false;}
         };
         menu.append(resume);
       }
     }
     const prefs=document.createElement('div');prefs.className='pd-launch-prefs';
     prefs.append(item('settings','pd-back'));
     if(!desktop){
       const back=pixelButton(lang?'Change device':'Сменить устройство','pd-back');
       back.onclick=()=>{choose=true;draw();};prefs.append(back);
     }
     main.append(menu,extras,prefs);
   }
   const foot=document.createElement('div'),version=document.createTextNode(desktop?'Platinum Dict':'Platinum Dict · 1.0');
   foot.className='pd-preview-label';foot.append(version);
   if(desktop)void window.platinumDesktop?.updateInfo?.().then(info=>{
     if(info?.version)version.textContent='Platinum Dict · '+info.version;
   }).catch(()=>{/* The native About screen remains available. */});
   const field=document.createElement('div');field.className='pd-books';field.setAttribute('aria-hidden','true');
   launcherCovers(librarySources()).forEach((c,i)=>{if(!c.url)return;const img=document.createElement('img');img.className='pd-book-float';img.src=c.url;img.alt='';img.style.setProperty('--r',[-12,13,9,-10,-7,10,6,-8,11][i]+'deg');field.append(img);});
   const enabled=motion&&!reducedMotion.matches;
   const motionButton=pixelButton(enabled?(lang?'Motion on':'Анимация вкл'):(lang?'Motion off':'Анимация выкл'),'pd-back');
   motionButton.setAttribute('aria-pressed',String(enabled));
   motionButton.disabled=reducedMotion.matches;
   if(motionButton.disabled)motionButton.title=lang?'Reduced motion is enabled on this device':'Включено ограничение движения на устройстве';
   motionButton.onclick=()=>{
     motion=!motion;
     savePlatinumPreference('pd-motion',motion?'1':'0');
     draw();
   };
   foot.append(' · ',motionButton);
   if(import.meta.env.MODE==='production'){
     const download=document.createElement('a');
     download.className='pd-back';download.href='./desktop/';download.target='_blank';download.rel='noopener';
     download.style.pointerEvents='auto';download.style.color='inherit';download.style.textUnderlineOffset='3px';
     download.textContent=lang?'Download for PC or Mac':'Скачать для ПК и Mac';
     foot.append(' · ',download);
   }
   if((lang?'en':'ru')!==workspaceLanguage){
     const apply=pixelButton(lang?'Apply language':'Применить язык','pd-back');
     apply.title=lang?'Reload workspace with the chosen language':'Перезагрузить рабочее пространство с выбранным языком';
     apply.onclick=async()=>{apply.disabled=true;const ok=await flushPreferences();if(ok)location.reload();else{apply.disabled=false;apply.title=lang?'Sync failed; try again':'Не удалось сохранить настройки; повторите';}};
     if(desktop)top.append(apply);
     else foot.append(' · ',apply);
   }
       if(!privateMode&&publicTelemetry.available)foot.append(' · ',publicAnalyticsNotice(!!lang,()=>click('settingsbtn')));
    if(countersAvailable())foot.append(counterNotice(!!lang,()=>{
     // Keep the launcher open underneath the native settings dialog.
     click('settingsbtn');document.querySelector<HTMLButtonElement>('#settings [data-group=data]')?.click();
     const row=el('settings')?.querySelector<HTMLElement>('[data-counter-control]');
     row?.querySelector('input')?.focus({preventScroll:true});row?.scrollIntoView({block:'center'});
   }));
   dialog.append(field,top,main,foot);
   if(flightBounds){
     flightBounds.disconnect();
     for(const area of [dialog,top,main,...main.children,foot])flightBounds.observe(area);
   }
   if(dialog.open&&focusedIndex>=0){
     const target=screen===dialog.dataset.screen?dialog.querySelectorAll('button')[focusedIndex]:main.querySelector('button');
     target?.focus({preventScroll:true});
   }
   dialog.dataset.motion=motion?'on':'off';if(!flightBounds)requestAnimationFrame(layoutFlights);audio.sync();
 };
 function layoutFlights(){
   if(!dialog.open)return;const field=dialog.querySelector<HTMLElement>('.pd-books'),main=dialog.querySelector<HTMLElement>('.pd-launch-main'),top=dialog.querySelector<HTMLElement>('.pd-launch-top'),foot=dialog.querySelector<HTMLElement>('.pd-preview-label');if(!field||!main||!top||!foot)return;
   const box=field.getBoundingClientRect(),W=box.width,items=[...main.children].map(e=>e.getBoundingClientRect()).filter(rect=>rect.width>0&&rect.height>0);
   const l=Math.min(...items.map(r=>r.left))-box.left,r=Math.max(...items.map(r=>r.right))-box.left,t=Math.min(...items.map(r=>r.top))-box.top,b=Math.max(...items.map(r=>r.bottom))-box.top,y0=top.getBoundingClientRect().bottom-box.top+8,y1=foot.getBoundingClientRect().top-box.top-8;
   const books=[...field.querySelectorAll<HTMLImageElement>('.pd-book-float')];
   // Wide screens share a vertical flight area on each side so books can
   // collide. On phones each book gets a corner outside the interactive area.
   const wide=Math.min(l,W-r)>=145;
   const corners=[[8,y0,W/2-5,t-5],[W/2+5,y0,W-8,t-5],[8,b+5,W/2-5,y1],[W/2+5,b+5,W-8,y1]];
   function place(i:number,area:number[],size:number,rows=1,row=0,gap=6){
     const img=books[i];
     if(!img)return;
     const [left,top,right,bottom]=area;
     const step=(bottom-top)/rows;
     const width=Math.floor(Math.min(size,right-left-2*gap-12,(step-2*gap-5)/1.25));
     if(width<23)return;
     // Stagger the starting columns even when motion is disabled.
     const fraction=[.34,.66,.72,.28,.46,.54,.75,.25,.3][i];
     const x=left+gap+(right-left-width-2*gap)*fraction;
     const y=top+step*(row+.5)-width*.625;
     img.style.setProperty('--fx0',x+'px');
     img.style.setProperty('--fy0',y+'px');
     img.style.setProperty('--flight-width',width+'px');
     img.style.setProperty('--flight-visible','visible');
     img.dataset.flightBounds=[left+gap,top+gap,right-gap,bottom-gap].join(',');
   }
   books.forEach((img,i)=>{
     img.style.setProperty('--flight-visible','hidden');
     if(wide){
       const side=i%2;
       place(i,[side?r+10:10,y0,side?W-10:l-10,y1],80,Math.ceil((books.length-side)/2),Math.floor(i/2));
     }else if(corners[i])place(i,corners[i],48);
   });
   if(!wide&&!books.some(img=>img.style.getPropertyValue('--flight-visible')==='visible')){
     // On a compact menu there can still be room beside the actions
     // below the grid. Keep the whole flight, including rotation, clear of them.
     const menu=main.querySelector('.pd-menu')?.getBoundingClientRect();
     const links=items.filter(item=>menu&&item.bottom>menu.bottom);
     if(menu&&links.length){
       const start=menu.bottom-box.top+6;
       const left=Math.min(...links.map(link=>link.left))-box.left;
       const right=Math.max(...links.map(link=>link.right))-box.left;
       place(0,[6,start,left-6,y1],38);
       place(1,[right+6,start,W-6,y1],38);
     }else{
       place(0,[2,y0,l-2,y1],27,1,0,3);
       place(1,[r+2,y0,W-2,y1],27,1,0,3);
     }
   }
   flight.layout(books);
 }
 if(!flightBounds)addEventListener('resize',layoutFlights);
 reducedMotion.addEventListener('change',()=>{if(dialog.open)draw();});
 function openMenu(){flashcards?.close();closeScope();const focused=document.activeElement;if(focused instanceof HTMLInputElement||focused instanceof HTMLTextAreaElement||focused instanceof HTMLSelectElement)focused.blur();draw();if(!dialog.open)dialog.showModal();void room.refresh();dialog.scrollTop=0;dialog.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});requestAnimationFrame(layoutFlights);audio.sync();}
 dialog.addEventListener('close',()=>{audio.stop();flight.stop();});
 dialog.addEventListener('cancel',e=>{e.preventDefault();dialog.close();});
 window.addEventListener('platinum-textbook',()=>{openMenu();void openReaders();});
 document.body.append(dialog);delete root.dataset.pdBoot;openMenu();
 if(import.meta.env.MODE!=='desktop'&&new URLSearchParams(location.search).get('readers')==='1')void openReaders();
}
