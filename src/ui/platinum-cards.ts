import {tr} from './locale';
import {advance,dueBatch,lessonCards,milestones,newToday,sessionFor,type Session,type Lesson} from '../core/study';
import {progressKey,toProgress} from '../core/flashcards';
import {say,shelf,shelfState} from './study-shelf';
import {type Flashcard,type Rating,type ManualLanguage,manualLanguages,manualLanguage,manualSource,reviewCard,validCard,difficult,forgottenToday,studyStats} from '../core/flashcards';
import {languages} from './library-meta';
import {flashcardsAvailable,readFlashcards,writeFlashcard,deleteFlashcard,platinumPreference,savePlatinumPreference} from '../private/profile-storage';
import {setPixelLabel} from './platinum-pixel';
import {coverById,coverScope,forgetCardCover,rememberCardCover,savedCardCover} from './platinum-covers';
type Ref={sourceId:string;sourceName:string;heading:string;entryId?:number};
type Entry={node:HTMLElement;ref:Ref;scope:symbol};
type SelectedQuote={host:HTMLElement;entry:Entry;quote:string};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text:string,fn:()=>void,cls='')=>Object.assign(el('button',text),{type:'button',onclick:fn,className:cls});
const label=(name:string,field:HTMLElement)=>{const l=el('label');l.append(el('span',name),field);return l;};
const cleaned=(v:string)=>v.trim().replace(/\s+/g,' ');
// getRandomValues is available on local HTTP as well as HTTPS. Never use Math.random.
function newCardId(){
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
 const h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
export function installFlashcards(out:HTMLElement,sourceAvailable:(id:string)=>boolean,openSource:(c:Flashcard)=>Promise<void>,sourceLanguage:(id:string)=>string){
 const view=el('dialog');view.id='pd-card-workspace';view.setAttribute('aria-label',tr('Карточки слов'));
 const editor=el('dialog');editor.id='pd-card-editor';editor.setAttribute('aria-label',tr('Новая карточка'));
 const toast=el('div');toast.className='pd-card-toast';toast.hidden=true;toast.setAttribute('role','status');
 document.body.append(view,editor,toast);
 let timer=0,deck='',mode:'due'|'all'|'hard'|'forgotten'|'new'|'stats'='due',advanced=platinumPreference('pd-rating','0')==='1',filtersOpen=false,index=0,flipped=false,chosen='',lastSwipe=0,last:SelectedQuote|undefined,focusHost:HTMLElement|undefined;
 const metadata=new WeakMap<HTMLElement,Entry[]>();
 const notice=(message:string)=>{toast.textContent=message;toast.hidden=false;clearTimeout(timer);timer=window.setTimeout(()=>toast.hidden=true,2800);};
 const get=()=>readFlashcards();
 const catalogState=shelfState();
 let round:Session|undefined,lesson:Lesson|undefined;
 let previous:{before?:Flashcard;after:Flashcard;round?:Session;index:number}|undefined;
 let drafts=new Map<string,Flashcard>();
 function resetRound(){
  round=undefined;previous=undefined;lesson=undefined;drafts.clear();
  chosen='';flipped=false;index=0;
 }
 function startLesson(item:Lesson){
  const all=get(),saved=new Map(all.map(c=>[c.id,c])),now=Date.now();
  resetRound();mode='due';deck='';filtersOpen=false;lesson=item;
  const items=lessonCards(item,now);
  drafts=new Map(items.filter(c=>!saved.has(c.id)).map(c=>[c.id,c]));
  round=sessionFor(dueBatch(items.map(c=>saved.get(c.id)??c),now,5,catalogState.limit-newToday(all,now)));
  if(!round.queue.length){resetRound();render();notice(say('Лимит новых на сегодня исчерпан','Daily new card limit reached'));return;}
  render(true);
 }
 function undo(){
  if(!previous)return;
  try{
   const {before,after}=previous;
   if(JSON.stringify(get().find(c=>c.id===after.id))!==JSON.stringify(after)){
    notice(say('Карточка уже изменилась.','This card has changed.'));return;
   }
   if(before)writeFlashcard(before);else deleteFlashcard(after.id);
   toast.hidden=true;
   round=previous.round;index=previous.index;chosen=after.id;flipped=true;previous=undefined;render(true);
  }catch(e){notice(String(e));}
 }
 view.addEventListener('close',resetRound);
 let lastLanguage:ManualLanguage='other',lastDeck='';
 const languageName=(code:string)=>tr(code==='grc'?'Древнегреческий':languages[code]||languages.other);
 const personalName=(code:ManualLanguage)=>code==='other'?tr('Моя карточка'):tr('Моя карточка')+' · '+languageName(code);
 // Use real saved cards, not a separate deck database. Presets are suggestions.
 const ideas=['Базовые глаголы','Базовые существительные','Базовые прилагательные','Наречия и связки','Устойчивые выражения','Разговорная лексика','Сложные слова','Слова из чтения'];
 const nameKey=(name:string)=>name.trim().normalize('NFC').toLocaleLowerCase().replace(/ё/g,'е');
 function deckCounts(cards:Flashcard[]){
  const map=new Map<string,{name:string;count:number;recent:number}>();
  for(const c of cards){const row=map.get(c.deck);if(row){row.count++;row.recent=Math.max(row.recent,c.createdAt);}else map.set(c.deck,{name:c.deck,count:1,recent:c.createdAt});}
  return [...map.values()].sort((a,b)=>b.recent-a.recent||a.name.localeCompare(b.name));
 }
 function deckField(input:HTMLInputElement){
  const field=el('div');field.className='pd-deck-field';
  const caption=el('label',tr('Набор'));caption.htmlFor=input.id;
  const line=el('div');line.className='pd-deck-input-line';
  const toggle=button('⌄',()=>{if(panel.hidden)populate('');else hide();},'pd-deck-toggle');
  toggle.setAttribute('aria-label',tr('Показать наборы'));toggle.setAttribute('aria-controls','pd-deck-suggestions');toggle.setAttribute('aria-expanded','false');
  input.setAttribute('autocomplete','off');input.placeholder=tr('Название набора…');
  const panel=el('div');panel.className='pd-deck-suggestions';panel.id='pd-deck-suggestions';panel.hidden=true;
  const hide=()=>{panel.hidden=true;toggle.setAttribute('aria-expanded','false');};
  let touch:{id:number;x:number;y:number;choice:HTMLButtonElement;name:string}|undefined;
  const choose=(name:string)=>{touch=undefined;input.value=name;hide();input.blur();};
  // Keep the text field focused until a suggestion is activated. WebKit
  // otherwise moves focus / the visual viewport before synthesizing click.
  // Use touchend for a stationary tap, never touchstart (scrolling must work).
  panel.addEventListener('pointerdown',e=>{
   if(e.target instanceof Element&&e.target.closest('.pd-deck-suggestion'))e.preventDefault();
  });
  panel.addEventListener('mousedown',e=>{
   if(e.target instanceof Element&&e.target.closest('.pd-deck-suggestion'))e.preventDefault();
  });
  panel.addEventListener('touchstart',e=>{
   const choice=e.target instanceof Element?e.target.closest<HTMLButtonElement>('.pd-deck-suggestion'):null;
   const t=e.changedTouches[0];touch=undefined;
   if(choice&&t&&e.touches.length===1)touch={id:t.identifier,x:t.clientX,y:t.clientY,choice,name:choice.dataset.deckChoice!};
  },{passive:true});
  panel.addEventListener('touchmove',e=>{
   if(!touch)return;
   const t=Array.from(e.changedTouches).find(t=>t.identifier===touch?.id);
   if(t&&Math.hypot(t.clientX-touch.x,t.clientY-touch.y)>10)touch=undefined;
  },{passive:true});
  panel.addEventListener('touchcancel',()=>{touch=undefined;},{passive:true});
  panel.addEventListener('touchend',e=>{
   const pending=touch;touch=undefined;
   if(!pending||panel.hidden||!pending.choice.isConnected)return;
   const t=Array.from(e.changedTouches).find(t=>t.identifier===pending.id);
   if(!t||Math.hypot(t.clientX-pending.x,t.clientY-pending.y)>10)return;
   // Cancel the compatibility click so it cannot land on Save after collapse.
   e.preventDefault();choose(pending.name);
  },{passive:false});
  function populate(query:string){
   let known:ReturnType<typeof deckCounts>=[];try{known=deckCounts(get());}catch{/* saving reports storage errors */}
   const key=nameKey(query),matches=(name:string)=>!key||nameKey(name).includes(key);
   const names=new Set(known.map(d=>nameKey(d.name)));
   const groups:[string,{name:string;count?:number}[]][]=[
    [tr('Мои наборы'),known.filter(d=>matches(d.name)).slice(0,40)],
    [tr('Идеи для новых наборов'),ideas.map(name=>({name:tr(name)})).filter(d=>matches(d.name)&&!names.has(nameKey(d.name)))]
   ];
   panel.replaceChildren();
   for(const [title,rows] of groups){
    if(!rows.length)continue;
    const section=el('div');section.className='pd-deck-suggestion-group';section.setAttribute('role','group');section.setAttribute('aria-label',title);
    section.append(el('small',title));
    for(const row of rows){
     const choice=button('',()=>choose(row.name),'pd-deck-suggestion');
     choice.dataset.deckChoice=row.name;choice.append(el('span',row.name));
     if(row.count!==undefined)choice.append(el('small',String(row.count)));
     section.append(choice);
    }
    panel.append(section);
   }
   panel.hidden=!panel.childElementCount;toggle.setAttribute('aria-expanded',String(!panel.hidden));
  }
  input.addEventListener('focus',()=>{populate('');input.select();});
  input.addEventListener('input',()=>{if(!touch)populate(input.value);});
  input.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&!panel.hidden){e.preventDefault();panel.querySelector('button')?.focus();}});
  field.addEventListener('focusout',e=>{if(!touch&&e.relatedTarget instanceof Node&&!field.contains(e.relatedTarget))hide();});
  field.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();hide();}});
  editor.onpointerdown=e=>{if(e.target instanceof Node&&!field.contains(e.target))hide();};
  line.append(input,toggle);field.append(caption,line,panel);return field;
 }
 const selectionBtn=button(tr('＋ В карточку'),()=>{if(last&&last.host.isConnected)edit(undefined,[last.entry],last.quote);selectionBtn.hidden=true;},'pd-selection-add');
 selectionBtn.hidden=true;document.body.append(selectionBtn);
 selectionBtn.addEventListener('pointerdown',e=>e.preventDefault());
 // WebKit can retarget getRangeAt() to the shadow host. Use real composed
 // endpoints when available, or native anchor/focus points in the same root.
 function readSelection(host:HTMLElement|undefined):SelectedQuote|undefined{
  if(!host?.isConnected)return;
  const root=host.shadowRoot,entries=metadata.get(host);if(!root||!entries)return;
  const local=(root as ShadowRoot&{getSelection?:()=>Selection|null}).getSelection?.();
  const global=window.getSelection();
  const fromEndpoints=(a:Node|null,ao:number,b:Node|null,bo:number)=>{
   if(!a||!b||a.getRootNode()!==root||b.getRootNode()!==root)return;
   const entry=entries.find(e=>e.node.contains(a)&&e.node.contains(b));if(!entry)return;
   try{
    const range=document.createRange(),end=document.createRange();
    range.setStart(a,ao);range.collapse(true);end.setStart(b,bo);end.collapse(true);
    if(range.compareBoundaryPoints(Range.START_TO_START,end)>0){range.setStart(b,bo);range.setEnd(a,ao);}
    else range.setEnd(b,bo);
    const quote=cleaned(range.toString());
    if(quote&&quote.length<=1200)return {host,entry,quote};
   }catch{/* Selection was replaced during the gesture. */}
  };
  for(const selection of new Set([local,global])){
   if(!selection)continue;
   try{
    const composed=(selection as Selection&{getComposedRanges?:(options:{shadowRoots:ShadowRoot[]})=>StaticRange[]}).getComposedRanges?.({shadowRoots:[root]});
    if(composed?.length===1){const r=composed[0],value=fromEndpoints(r.startContainer,r.startOffset,r.endContainer,r.endOffset);if(value)return value;}
   }catch{/* Older Safari/Chromium: try native endpoints. */}
   if(selection.isCollapsed)continue;
   const value=fromEndpoints(selection.anchorNode,selection.anchorOffset,selection.focusNode,selection.focusOffset);if(value)return value;
   try{if(selection.rangeCount===1){const r=selection.getRangeAt(0),v=fromEndpoints(r.startContainer,r.startOffset,r.endContainer,r.endOffset);if(v)return v;}}catch{/* No accessible range. */}
  }
 }
 const hostFromEvent=(e:Event)=>e.composedPath().find(n=>n instanceof HTMLElement&&metadata.has(n)) as HTMLElement|undefined;
 const isAdd=(e:Event)=>e.composedPath().some(n=>n===selectionBtn||n instanceof HTMLElement&&n.classList.contains('pd-add-card'));
 function remember(host:HTMLElement|undefined){
  const selected=readSelection(host);if(selected){last=selected;focusHost=selected.host;}return selected;
 }
 function trackSelection(){
  if(!flashcardsAvailable()||view.open||editor.open){selectionBtn.hidden=true;return;}
  const native=window.getSelection();
  const root=native?.anchorNode?.getRootNode();
  const host=root instanceof ShadowRoot&&root.host instanceof HTMLElement&&metadata.has(root.host)?root.host:focusHost;
  const selected=remember(host);
  // A new nonempty but invalid selection (e.g. across entries) must not
  // silently reuse a previously valid quote. A collapsed selection may be
  // the native dismissal caused by tapping the add button.
  if(!selected&&native&&!native.isCollapsed&&native.toString().trim())last=undefined;
  selectionBtn.hidden=!selected;
 }
 function afterSelection(e:Event){const host=hostFromEvent(e);if(host)focusHost=host;requestAnimationFrame(trackSelection);}
 out.addEventListener('pointerup',afterSelection);
 out.addEventListener('touchend',afterSelection,{passive:true});
 document.addEventListener('selectionchange',trackSelection);
 function beginGesture(e:Event){
  if(isAdd(e)){remember(focusHost);return;}
  const host=hostFromEvent(e);
  if(host){if(last?.host!==host)last=undefined;focusHost=host;remember(host);}
  else{last=undefined;focusHost=undefined;}
  selectionBtn.hidden=true;
 }
 document.addEventListener('pointerdown',beginGesture,true);
 document.addEventListener('touchstart',beginGesture,{capture:true,passive:true});
 // A deliberate tap in the article with no selection invalidates old quotes,
 // but scrolling and selection handles do not discard a remembered fragment.
 out.addEventListener('click',e=>{const host=hostFromEvent(e);if(host&&!isAdd(e)&&!remember(host)){last=undefined;selectionBtn.hidden=true;}});
 editor.addEventListener('close',()=>{last=undefined;selectionBtn.hidden=true;});
 function attach(host:HTMLElement,refs:Omit<Entry,'scope'>[]){
  if(!flashcardsAvailable()||!refs.length)return;
  const scope=coverScope(),entries=refs.map(e=>({...e,scope}));
  metadata.set(host,entries);
  host.shadowRoot?.addEventListener('selectionchange',()=>{focusHost=host;trackSelection();});
  const header=host.closest('.card')?.querySelector('header');if(!header)return;
  const snapshot=()=>{remember(host);};
  const add=button('＋',()=>{const sel=readSelection(host)||(last?.host===host?last:undefined);edit(undefined,entries,sel?.quote||'',sel?.entry);selectionBtn.hidden=true;last=undefined;},'pd-add-card');
  add.addEventListener('pointerdown',snapshot);
  add.addEventListener('touchstart',snapshot,{passive:true});
  add.addEventListener('mousedown',snapshot);
  add.setAttribute('aria-label',tr('Добавить значение в карточки'));add.title=tr('Добавить значение в карточки');add.addEventListener('click',e=>e.stopPropagation());
  header.querySelector('.chev')?.before(add);
 }
 function edit(existing?:Flashcard,entries:Entry[]=[],quote='',selected?:Entry){
  editor.replaceChildren();
  const personal=existing?manualLanguage(existing.sourceId)!==undefined:entries.length===0;
  const language=el('select');
  if(personal){
   for(const code of manualLanguages)language.add(new Option(languageName(code),code));
   language.value=existing?manualLanguage(existing.sourceId)!:lastLanguage;
  }
  const heading=el('h2',existing?tr('Редактировать карточку'):tr('Новая карточка'));editor.append(heading);
  editor.setAttribute('aria-label',heading.textContent!);
  const picker=el('select');picker.setAttribute('aria-label',tr('Словарная статья'));
  for(const [i,e] of entries.entries())picker.add(new Option(e.ref.heading+(entries.length>1?' · '+(i+1):''),String(i)));
  if(selected&&entries.includes(selected))picker.value=String(entries.indexOf(selected));
  const front=el('input');front.maxLength=256;front.value=existing?.front||entries[Number(picker.value)]?.ref.heading.slice(0,256)||'';
  const back=el('textarea');back.maxLength=1200;back.rows=5;back.value=existing?.back||quote;
  back.placeholder=personal?tr('Перевод или значение'):tr('Выдели нужное значение в статье или введи его здесь');
  const deckInput=el('input');deckInput.id='pd-deck-input';deckInput.maxLength=80;deckInput.value=existing?.deck||deck||(personal&&lastDeck)||tr('Общее');
  const deckControl=deckField(deckInput);
  const source=el('p');source.className='pd-card-source pd-card-source-line';
  const picked=()=>entries[Number(picker.value)];
  const showSource=()=>{
   const entry=picked(),ref=existing??entry?.ref;
   source.textContent=ref?.sourceName??'';
   if(!ref)return;
   const img=el('img');img.className='pd-cover';img.alt='';
   img.src=existing?savedCardCover(existing):coverById(ref.sourceId,entry.scope);
   source.prepend(img);
  };
  showSource();
  const message=el('p');message.setAttribute('role','status');message.className='pd-card-message';
  picker.onchange=()=>{front.value=picked()?.ref.heading.slice(0,256)||'';back.value='';showSource();};
  const submit=(another:boolean)=>{
   try{
    const entry=picked(),code=language.value as ManualLanguage;
    const ref:Ref|undefined=personal?manualSource(code,personalName(code),front.value.trim()):existing||entry?.ref;
    if(!ref)throw Error(tr('Источник недоступен.'));
    const now=Date.now(),record:Flashcard={id:existing?.id||newCardId(),sourceId:ref.sourceId,sourceName:ref.sourceName,heading:ref.heading,...(ref.entryId===undefined?{}:{entryId:ref.entryId}),front:front.value.trim(),back:back.value.trim(),deck:deckInput.value.trim(),createdAt:existing?.createdAt??now,due:existing?.due??now,interval:existing?.interval??0,reviews:existing?.reviews??0,...(existing?.stats?{stats:existing.stats}:{})};
    if(!validCard(record))throw Error(tr('Заполни слово, значение и название набора.'));
    if(get().some(c=>c.id!==record.id&&c.sourceId===record.sourceId&&c.heading===record.heading&&c.entryId===record.entryId&&c.back===record.back&&c.deck===record.deck))throw Error(tr('Это значение уже есть в этом наборе.'));
    writeFlashcard(record);
    if(!existing&&entry)rememberCardCover(record,entry.scope);
    resetRound();
    if(personal&&!existing){
     lastLanguage=code;lastDeck=record.deck;
     if(deck)deck=record.deck;
     mode='due';chosen=record.id;flipped=false;index=0;
    }
    if(view.open)render();
    if(another){
     front.value='';back.value='';deckInput.value=record.deck;
     message.textContent=tr('Карточка добавлена');front.focus();return;
    }
    editor.close();last=undefined;notice(existing?tr('Карточка обновлена'):tr('Карточка добавлена'));
   }catch(e){message.textContent=e instanceof Error?e.message:String(e);}
  };
  const actions=el('div');actions.className='pd-card-actions';actions.append(button(tr('Отмена'),()=>editor.close()));
  if(personal&&!existing)actions.append(button(tr('Сохранить и ещё'),()=>submit(true)));
  actions.append(button(tr('Сохранить'),()=>submit(false),'pd-card-primary'));
  editor.append(personal?label(tr('Язык слова'),language):source);if(entries.length>1)editor.append(label(tr('Статья'),picker));
  editor.append(label(personal?tr('Слово или выражение'):tr('Лицевая сторона'),front),label(personal?tr('Перевод или значение'):tr('Значение / оборот'),back),deckControl,message,actions);
  if(!editor.open)editor.showModal();(personal||back.value?front:back).focus();
 }
 function render(refocus=false){
  view.replaceChildren();
  const top=el('div'),title=el('h1',tr('Карточки слов'));
  top.className='pd-card-top';top.append(title,button(tr('Закрыть'),()=>view.close()));view.append(top);
  let all:Flashcard[];try{all=get();}catch(e){view.append(el('p',tr('Не удалось прочитать сохранённые карточки. Данные не перезаписывались.')));return;}
  title.after(button(tr('＋ Добавить слово'),()=>edit(),'pd-add-word pd-card-primary'));
  const saved=new Map(all.map(c=>[c.id,c])),prior=milestones(all);
  const catalog=shelf(saved,prior,startLesson,!all.length&&!lesson,Date.now(),catalogState);
  view.append(catalog);
  const knownDecks=deckCounts(all).sort((a,b)=>a.name.localeCompare(b.name));
  if(deck&&!knownDecks.some(d=>d.name===deck))deck='';
  // iOS native select popup cannot reliably display a custom webfont.
  const decks=el('details');decks.className='pd-deck-picker';
  const selectedDeck=el('summary');selectedDeck.className='pd-deck-picker-current';
  selectedDeck.setAttribute('aria-label',tr('Набор карточек')+': '+(deck||tr('Все наборы')));
  const selectedName=el('span',deck||tr('Все наборы'));selectedName.className=deck?'pd-value':'pd-ui-label';
  selectedDeck.append(selectedName,el('span','⌄'));
  const deckList=el('div');deckList.className='pd-deck-picker-list';
  for(const d of [{name:'',count:all.length},...knownDecks]){
   const choice=button('',()=>{filtersOpen=true;deck=d.name;resetRound();render();view.querySelector<HTMLElement>('.pd-deck-picker-current')?.focus({preventScroll:true});},'pd-deck-option');
   choice.dataset.deckValue=d.name;choice.setAttribute('aria-pressed',String(deck===d.name));
   choice.append(el('span',d.name||tr('Все наборы')),el('small',String(d.count)));deckList.append(choice);
  }
  decks.append(selectedDeck,deckList);
  const filtered=all.filter(c=>!deck||c.deck===deck),now=Date.now();
  const due=filtered.filter(c=>c.due<=now).sort((a,b)=>a.due-b.due||a.createdAt-b.createdAt);
  if(mode==='due'&&!round&&due.length){
   const queue=dueBatch(filtered,now);
   const pin=due.find(c=>c.id===chosen);
   if(pin&&!queue.includes(pin))queue.unshift(pin);
   round=sessionFor(queue);
  }
  const rows=mode==='due'?(round?.queue??[]).flatMap(id=>saved.get(id)??drafts.get(id)??[]):filtered.filter(c=>mode==='hard'?difficult(c):mode==='forgotten'?forgottenToday(c,now):mode==='new'?c.reviews===0:true).sort((a,b)=>a.createdAt-b.createdAt);
  const filters=el('details');filters.className='pd-study-filters';filters.open=filtersOpen;
  const summary=el('summary');summary.className='pd-study-summary';
  const heading=el('span');heading.className='pd-study-summary-label';setPixelLabel(heading,tr('Наборы и режимы'));
  const currentMode=el('small');currentMode.className='pd-study-summary-current';
  const arrow=el('span','⌄');arrow.className='pd-study-summary-arrow';arrow.setAttribute('aria-hidden','true');
  summary.append(heading,currentMode,arrow);filters.append(summary);
  filters.addEventListener('toggle',()=>{if(filters.isConnected)filtersOpen=filters.open;});
  const toolbar=el('div');toolbar.className='pd-card-tools';
  const pixel=(text:string,fn:()=>void,cls='')=>{const b=button('',fn,cls);setPixelLabel(b,text);b.setAttribute('aria-label',text);return b;};
  toolbar.append(decks);
  const tabs=el('div');tabs.className='pd-study-tabs';
  const options=[['due',tr('К повторению'),due.length],['all',tr('Все'),filtered.length],['hard',tr('Трудные'),filtered.filter(difficult).length],['forgotten',tr('Забытые сегодня'),filtered.filter(c=>forgottenToday(c,now)).length],['new',tr('Новые'),filtered.filter(c=>c.reviews===0).length],['stats',tr('Статистика'),null]] as const;
  for(const [key,title,count] of options){const b=pixel(title,()=>{filtersOpen=false;mode=key;resetRound();render();});b.dataset.studyMode=key;b.setAttribute('aria-pressed',String(mode===key));if(count!==null)b.append(el('small',String(count)));tabs.append(b);}
  const activeOption=options.find(o=>o[0]===mode)!;
  const deckName=el('span',lesson?.title||deck||tr('Все наборы'));if(lesson||deck)deckName.className='pd-study-deck-name';
  currentMode.append(deckName,' · '+(lesson?say('Занятие','Lesson'):activeOption[1]));
  if(!lesson&&activeOption[2]!==null){const count=el('span',' ('+activeOption[2]+')');count.className='pd-value';currentMode.append(count);}
  summary.setAttribute('aria-label',tr('Наборы и режимы: ')+currentMode.textContent);
  toolbar.append(tabs);filters.append(toolbar);view.append(filters);
  if(previous){
   view.append(button(say('↶ Отменить оценку','↶ Undo rating'),undo,'pd-undo'));
  }
  if(mode==='stats'){
   const stat=studyStats(filtered,now),grid=el('div');grid.className='pd-study-stats';
   for(const [name,value] of [[tr('Всего карточек'),stat.total],[tr('К повторению'),stat.due],[tr('Повторений сегодня'),stat.today],[tr('Помню'),stat.accuracy===null?'—':stat.accuracy+'%'],[tr('Серия дней'),stat.streak],[tr('Трудные'),stat.difficult]]){const box=el('div');box.append(el('small',String(name)),el('strong',String(value)));grid.append(box);}view.append(grid);
   const detail=(title:string,groups:Map<string,Flashcard[]>)=>{const section=el('section');section.className='pd-study-breakdown';section.append(el('h2',title));for(const [name,items] of groups){const st=studyStats(items,now);const row=el('p');row.append(el('span',name),el('small',st.total+tr(' карточек · ')+st.due+tr(' к повторению · ')+(st.accuracy===null?'—':st.accuracy+tr('% помню'))));section.append(row);}view.append(section);};
   const byDeck=new Map<string,Flashcard[]>(),byLang=new Map<string,Flashcard[]>();
   for(const c of filtered){const code=manualLanguage(c.sourceId);const lang=code?languageName(code):tr(languages[sourceLanguage(c.sourceId)]||languages.other);for(const [map,key] of [[byDeck,c.deck],[byLang,lang]] as const){const group=map.get(key)||[];group.push(c);map.set(key,group);}}
   detail(tr('По наборам'),byDeck);view.querySelector('.pd-study-breakdown')?.classList.add('pd-deck-breakdown');detail(tr('По языкам'),byLang);
   const hard=filtered.filter(difficult).sort((a,b)=>(b.stats?.forgotten||0)-(a.stats?.forgotten||0)).slice(0,10);const section=el('section');section.className='pd-study-breakdown';section.append(el('h2',tr('Трудные слова')));for(const c of hard)section.append(button(c.front+' · '+(c.stats?.forgotten||0)+tr(' забыто'),()=>{mode='hard';chosen=c.id;flipped=false;render();}));view.append(section,el('small',say('На карточку хранится до 21 дня занятий в новых наборах и до 90 дней в личных и первых наборах. Итоги включают все записанные оценки.','Daily history covers up to 21 study days for new sets and 90 for personal and original cards. Totals include all recorded ratings.')));return;
  }
  if(!rows.length){
   const done=round&&round.answered===round.total;
   const next=filtered.filter(c=>c.due>now).sort((a,b)=>a.due-b.due)[0];
   const empty=el('p',done?say('Занятие завершено','Session complete'):all.length?
    (mode==='due'?say('Пока всё!','Caught up!'):tr('В этом режиме нет карточек.')):
    tr('Введи слово и перевод через «Добавить слово» или выдели значение в словаре и нажми «В карточку».'));
   empty.className='pd-study-empty';empty.tabIndex=-1;view.append(empty);
   if(done&&round){
    const summary=el('p',say('Вспомнил с первого раза · ','Recalled on first try · ')+(round.total-round.missed.length)+' / '+round.total);
    summary.className='pd-round-score';view.append(summary);
    if(lesson){
     const item=lesson,remaining=catalogState.limit-newToday(all,now);
     const batch=dueBatch(lessonCards(item,now).map(c=>saved.get(c.id)??c),now,5,remaining);
     if(batch.length)view.append(button(say('Дальше · ','Next · ')+batch.length,()=>startLesson(item),'pd-card-primary'));
     else if(remaining<=0)view.append(el('p',say('Лимит новых на сегодня исчерпан.','Daily new card limit reached.')));
     view.append(button(say('Выбрать набор','Choose a set'),()=>{catalog.open=true;catalog.scrollIntoView({block:'start'});}));
    }
   }
   if(mode==='due'&&all.length){
    if(!due.length&&next){
     view.append(el('p',say('Следующее повторение · ','Next review · ')+new Date(next.due).toLocaleString(undefined,{dateStyle:'short',timeStyle:'short'})));
    }
    view.append(button(due.length?say('К повторению · ','Review · ')+due.length:say('Обновить','Refresh'),()=>{resetRound();render(true);}));
   }
   if(refocus)empty.focus();return;
  }
  const savedIndex=rows.findIndex(c=>c.id===chosen);index=savedIndex>=0?savedIndex:Math.max(0,Math.min(index,rows.length-1));const c=rows[index];chosen=c.id;
  const progress=el('div');progress.className='pd-card-progress';
  const bar=el('progress');bar.max=round?.total??rows.length;bar.value=round?round.answered:index+1;
  const position=round?.replay?say('Ещё раз без оценки · ','Retry without grading · ')+rows.length:
   round?say('Пройдено ','Done ')+round.answered+' / '+round.total:(index+1)+' / '+rows.length;
  progress.append(el('span',position),bar);view.append(progress);
  const face=button('',()=>{if(Date.now()-lastSwipe<400)return;flipped=!flipped;render(true);},'pd-flash-face');face.setAttribute('aria-label',c.front+(flipped?' — '+c.back+tr('. Скрыть значение.'):tr('. Показать значение.')));
  const personal=manualLanguage(c.sourceId);
  const source=el('span');source.className='pd-card-source-line';const img=el('img');img.className='pd-cover';img.alt='';img.src=savedCardCover(c);source.append(img,el('span',lesson?.title||(personal?personalName(personal):c.sourceName)));
  const word=el('strong',c.front);word.className='pd-flash-word';
  face.append(source,word);if(flipped){const answer=el('span',c.back);answer.className='pd-flash-answer';face.append(answer);}
  face.append(el('small',flipped?tr('Нажми, чтобы перевернуть'):tr('Нажми, чтобы увидеть значение')));view.append(face);
  const navigation=el('div');navigation.className='pd-card-actions';
  const step=(d:number)=>{index=(index+rows.length+d)%rows.length;chosen='';flipped=false;render(true);};
  // Space and Enter already flip the focused button. Leave other controls alone.
  face.onkeydown=e=>{
   if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.isComposing)return;
   const direction=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0;
   const rating=/^[1-4]$/.test(e.key)?view.querySelectorAll<HTMLButtonElement>('[data-rating]')[Number(e.key)-1]:undefined;
   if(!direction&&!rating)return;
   e.preventDefault();e.stopPropagation();
   if(!e.repeat){if(direction)step(direction);else rating?.click();}
  };
  let swipeX:number|null=null,swipeY=0;
  face.addEventListener('touchstart',e=>{swipeX=e.changedTouches[0].clientX;swipeY=e.changedTouches[0].clientY;},{passive:true});
  face.addEventListener('touchend',e=>{if(swipeX===null)return;const dx=e.changedTouches[0].clientX-swipeX,dy=e.changedTouches[0].clientY-swipeY;swipeX=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5){lastSwipe=Date.now();step(dx<0?1:-1);}},{passive:true});
  navigation.append(button('‹',()=>step(-1)),button(flipped?tr('Скрыть значение'):tr('Показать значение'),()=>{flipped=!flipped;render(true);},'pd-card-primary'),button('›',()=>step(1)));view.append(navigation);
  if(flipped){
   if(round?.replay){
    const pass=round;
    view.append(button(say('Дальше · оценка сохранена','Next · rating unchanged'),()=>{
     round=advance(pass,c.id,false);previous=undefined;chosen='';flipped=false;index=0;render(true);
    },'pd-card-primary'));
   }else{
   const ratings=el('div');ratings.className='pd-card-ratings'+(advanced?'':' pd-simple-ratings');
   for(const [r,t] of (advanced?[['again',tr('Снова')],['hard',tr('Трудно')],['good',tr('Хорошо')],['easy',tr('Легко')]]:[['again',tr('Не помню')],['good',tr('Помню')]]) as [Rating,string][]){
    const reviewed=reviewCard(c,r,now),minutes=reviewed.interval,caption=minutes<60?minutes+tr(' мин'):minutes<1440?Math.round(minutes/60)+tr(' ч'):Math.round(minutes/1440)+tr(' д');
    const b=pixel(t,()=>{
     try{
      const before=saved.get(c.id);
      if(JSON.stringify(get().find(item=>item.id===c.id))!==JSON.stringify(before)){
       notice(say('Карточка уже изменилась.','This card has changed.'));resetRound();render();return;
      }
      const time=Date.now(),after=reviewCard(c,r,time);
      if(!before&&lesson)after.createdAt=time;
      if(progressKey(after.id))after.stats=toProgress(after)[5];
      const next=round?advance(round,c.id,r==='again'):undefined;
      writeFlashcard(after);
      previous={before,after,round,index};round=next;chosen='';flipped=false;
      if(round)index=0;
      else if(mode==='all'||mode==='forgotten')index=(index+1)%rows.length;
      render(true);
      const earned=milestones([...all.filter(item=>item.id!==after.id),after]).filter((m,i)=>prior[i].count<m.goal&&m.count>=m.goal);
      if(earned.length)notice(say('Получено · ','Earned · ')+earned.map(m=>say(m.ru,m.en)).join(', '));
     }catch(e){notice(String(e));}
    });
    const key=String(ratings.childElementCount+1);
    b.dataset.rating=r;b.setAttribute('aria-keyshortcuts',key);
    const hint=el('kbd',key);hint.setAttribute('aria-hidden','true');
    b.append(el('small',caption),hint);ratings.append(b);
   }view.append(ratings,pixel(advanced?tr('Простые оценки'):tr('Расширенные оценки'),()=>{advanced=!advanced;savePlatinumPreference('pd-rating',advanced?'1':'0');render(true);},'pd-rating-mode'));
  }
  }
  if(!saved.has(c.id)||round?.replay){if(refocus)face.focus();return;}
  const footer=el('div');footer.className='pd-card-footer';
  const go=button(tr('К словарной статье'),()=>{if(!sourceAvailable(c.sourceId)){notice(tr('Источник недоступен.'));return;}void openSource(c).then(()=>view.close()).catch(e=>notice(e instanceof Error?e.message:String(e)));});
  if(!personal){go.disabled=!sourceAvailable(c.sourceId);footer.append(go);}
  const fixed=!!progressKey(c.id);
  if(!fixed)footer.append(button(tr('Изменить'),()=>edit(c)));
  footer.append(button(fixed?say('Сбросить прогресс карточки','Reset card progress'):tr('Удалить'),()=>{
   if(!confirm(fixed?say('Сбросить историю этой карточки?','Reset this card’s history?'):tr('Удалить эту карточку?')))return;
   try{deleteFlashcard(c.id);forgetCardCover(c.id);resetRound();render(true);}catch(e){notice(String(e));}
  }));view.append(footer);if(refocus)face.focus();
 }
 view.addEventListener('keydown',e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||editor.open)return;if(e.key==='Escape'){const picker=view.querySelector<HTMLDetailsElement>('.pd-deck-picker[open]');if(picker){e.preventDefault();picker.open=false;picker.querySelector('summary')?.focus();}else view.close();e.stopPropagation();}});
 return {attach,prepare(refs:Ref[],front:string,book:string){if(!flashcardsAvailable()||!refs.length)throw Error(tr('Источник недоступен.'));const scope=coverScope();edit(undefined,refs.map(ref=>({ref,node:el('div'),scope})));const input=editor.querySelector<HTMLInputElement>('input');if(input)input.value=front.slice(0,256);const deck=editor.querySelector<HTMLInputElement>('#pd-deck-input');if(deck)deck.value=book.slice(0,80);},open(){if(!flashcardsAvailable()){notice(tr('Сервер пока не поддерживает карточки.'));return;}chosen='';flipped=false;index=0;filtersOpen=false; render();if(!view.open)view.show();},close(){if(view.open)view.close();},view};
}
