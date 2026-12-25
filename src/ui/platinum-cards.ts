import {linkPair,fragmentCards,type Fragment} from '../core/reading-pair';
import {pairContext} from './pair-context';
import {tr} from './locale';
import {studyWorkspace} from './study-workspace';
import {gapPrompt} from '../core/reading-card';
import {say} from './study-shelf';
import {type Flashcard,type ManualLanguage,type ReadingDraft,manualLanguages,manualLanguage,newCardId,manualSource,readingLocation,readingSource,validCard} from '../core/flashcards';
import {languages} from './library-meta';
import {flashcardsAvailable,readFlashcards,writeFlashcard} from '../private/profile-storage';
import {coverById,coverScope,rememberCardCover,savedCardCover} from './platinum-covers';
import './study.css';
type Ref={sourceId:string;sourceName:string;heading:string;entryId?:number};
type Entry={node:HTMLElement;ref:Ref;scope:symbol};
type SelectedQuote={host:HTMLElement;entry:Entry;quote:string};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text:string,fn:()=>void,cls='')=>Object.assign(el('button',text),{type:'button',onclick:fn,className:cls});
const label=(name:string,field:HTMLElement)=>{const l=el('label');l.append(el('span',name),field);return l;};
const cleaned=(v:string)=>v.trim().replace(/\s+/g,' ');
export function installFlashcards(out:HTMLElement,sourceAvailable:(id:string)=>boolean,openSource:(c:Flashcard)=>Promise<void>,sourceLanguage:(id:string)=>string,openBook?:()=>void){
 const view=el('dialog');view.id='pd-card-workspace';view.setAttribute('aria-label',tr('Карточки слов'));
 const editor=el('dialog');editor.id='pd-card-editor';editor.setAttribute('aria-label',tr('Новая карточка'));
 const toast=el('div');toast.className='pd-card-toast';toast.hidden=true;toast.setAttribute('role','status');
 document.body.append(view,editor,toast);
 let timer=0,last:SelectedQuote|undefined,focusHost:HTMLElement|undefined;
 const metadata=new WeakMap<HTMLElement,Entry[]>();
 const notice=(message:string)=>{toast.textContent=message;toast.hidden=false;clearTimeout(timer);timer=window.setTimeout(()=>toast.hidden=true,2800);};
 const hideNotice=()=>{toast.hidden=true;clearTimeout(timer);};
 view.addEventListener('pointerdown',hideNotice,true);
 view.addEventListener('keydown',hideNotice,true);
 view.addEventListener('close',hideNotice);
 const get=()=>readFlashcards();
 const workspace=studyWorkspace(view,{edit,notice,sourceAvailable,openSource,sourceLanguage,openBook});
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
  // Snapshot suggestions for one edit. Saving still reads and checks current data.
  let suggestions:ReturnType<typeof deckCounts>|undefined;
  function populate(query:string){
   try{suggestions??=deckCounts(get());}catch{/* saving reports storage errors */}
   const known=suggestions??[];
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
 function edit(existing?:Flashcard,entries:Entry[]=[],quote='',selected?:Entry,draft?:ReadingDraft,added?:()=>void){
  editor.replaceChildren();
  const personal=existing?manualLanguage(existing.sourceId)!==undefined:entries.length===0;
  const language=el('select');
  if(personal){
   for(const code of manualLanguages)language.add(new Option(languageName(code),code));
   language.value=existing?manualLanguage(existing.sourceId)!:draft?manualLanguages.find(lang=>lang===draft.language)??'other':lastLanguage;
  }
  const heading=el('h2',existing?tr('Редактировать карточку'):tr('Новая карточка'));editor.append(heading);
  editor.setAttribute('aria-label',heading.textContent!);
  const picker=el('select');picker.setAttribute('aria-label',tr('Словарная статья'));
  for(const [i,e] of entries.entries())picker.add(new Option(e.ref.heading+(entries.length>1?' · '+(i+1):''),String(i)));
  if(selected&&entries.includes(selected))picker.value=String(entries.indexOf(selected));
  const link=existing&&readingLocation(existing.sourceId);
  const pair=draft?.pair??link?.pair;
  const target=el('select');target.id='pd-target-language';
  const gloss=el('input');gloss.id='pd-pair-gloss';gloss.maxLength=256;
  if(pair){
   for(const code of manualLanguages)target.add(new Option(languageName(code),code));
   target.value=pair.other.language;gloss.value=pair.gloss;
  }
  const front=draft||link||existing?.front.includes('___')?el('textarea'):el('input');
  front.id='pd-card-front';front.maxLength=256;
  front.value=existing?.front||(draft?(draft.prompt??cleaned(draft.quote)):entries[Number(picker.value)]?.ref.heading.slice(0,256))||'';
  const fitFront=()=>{if(front instanceof HTMLTextAreaElement)front.rows=Math.min(6,Math.max(1,Math.ceil(front.value.length/32)));};
  fitFront();
  const back=el('textarea');back.id='pd-card-back';back.maxLength=1200;back.rows=draft?3:5;back.value=existing?.back||draft?.answer||quote;
  back.placeholder=personal?tr('Перевод или значение'):tr('Выдели нужное значение в статье или введи его здесь');
  const title=draft?cleaned(draft.title).slice(0,256)||say('Из чтения','Reading'):'';
  const deckInput=el('input');deckInput.id='pd-deck-input';deckInput.maxLength=80;deckInput.value=existing?.deck||draft?.deck?.slice(0,80)||title.slice(0,80)||workspace.deck||(personal&&lastDeck)||tr('Общее');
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
    const ref:Ref|undefined=draft?.documentId?readingSource(code,title,draft.documentId,draft.start,draft.quote):
     link&&existing?.entryId!==undefined?readingSource(code,existing.sourceName,link.documentId,existing.entryId,existing.heading):
     personal?manualSource(code,personalName(code),front.value.trim()):existing||entry?.ref;
    if(!ref)throw Error(tr('Источник недоступен.'));
    if(pair){
     ref.sourceId=linkPair(ref.sourceId,{...pair,other:{...pair.other,language:target.value},gloss:gloss.value.trim()});
     if(!readingLocation(ref.sourceId)?.pair)throw Error(say('Слишком длинные отрывки. Сократи выделение или пояснение.','Passages too long. Shorten the selection or note.'));
    }
    const now=Date.now(),record:Flashcard={...existing,id:existing?.id||newCardId(),sourceId:ref.sourceId,sourceName:ref.sourceName,heading:ref.heading,...(ref.entryId===undefined?{}:{entryId:ref.entryId}),front:front.value.trim(),back:back.value.trim(),deck:deckInput.value.trim(),createdAt:existing?.createdAt??now,due:existing?.due??now,interval:existing?.interval??0,reviews:existing?.reviews??0,...(existing?.stats?{stats:existing.stats}:{})};
    if(!validCard(record))throw Error(tr('Заполни слово, значение и название набора.'));
    const cards=get();
    if(existing&&JSON.stringify(cards.find(c=>c.id===existing.id))!==JSON.stringify(existing))
     throw Error(say('Карточка уже изменилась. Открой её заново.','This card has changed. Reopen it before editing.'));
    if(cards.some(c=>c.id!==record.id&&c.sourceId===record.sourceId&&c.heading===record.heading&&c.entryId===record.entryId&&c.back===record.back&&c.deck===record.deck))throw Error(tr('Это значение уже есть в этом наборе.'));
    writeFlashcard(record,existing??null);
    if(!existing&&entry)rememberCardCover(record,entry.scope);
    if(personal&&!existing&&!draft){lastLanguage=code;lastDeck=record.deck;}
    if(view.open)workspace.saved(record,!!existing);
    if(another){
     front.value='';back.value='';deckInput.value=record.deck;
     message.textContent=tr('Карточка добавлена');front.focus();return;
    }
    editor.close();last=undefined;notice(existing?tr('Карточка обновлена'):tr('Карточка добавлена'));added?.();
   }catch(e){message.textContent=e instanceof Error?e.message:String(e);}
  };
  const actions=el('div');actions.className='pd-card-actions';actions.append(button(tr('Отмена'),()=>editor.close()));
  if(personal&&!existing&&!draft)actions.append(button(tr('Сохранить и ещё'),()=>submit(true)));
  actions.append(button(tr('Сохранить'),()=>submit(false),'pd-card-primary'));
  if(draft||link){
   const caption=el('p',title||existing?.sourceName);caption.className='pd-reading-title';
   editor.append(caption);
  }
  const frontLabel=label(personal?tr('Слово или выражение'):tr('Лицевая сторона'),front);
  const backLabel=label(personal?tr('Перевод или значение'):tr('Значение / оборот'),back);
  const describe=(gap:boolean)=>{
   if(!personal)return;
   frontLabel.firstElementChild!.textContent=gap?say('Фраза с пропуском','Sentence with a gap'):tr('Слово или выражение');
   backLabel.firstElementChild!.textContent=gap?say('Пропущенное слово или фраза','Missing word or phrase'):tr('Перевод или значение');
  };
  describe(front.value.includes('___'));
  if(pair)editor.append(pairContext(pair,title||existing?.sourceName||'',false,true));
  if(!pair&&draft&&/[\p{L}\p{N}]/u.test((draft.before??'')+(draft.after??''))){
   const context=el('blockquote');context.className='pd-reading-context';
   const before=draft.before??'',after=draft.after??'';
   context.append(before,el('mark',draft.quote),after);
   const texts=[{front:front.value,back:back.value},{front:gapPrompt(before,draft.quote,after),back:cleaned(draft.quote)}];
   let index=0;
   const labels=[say('Пропуск в тексте','Fill the gap'),say('Слово и перевод','Word and meaning')];
   const change=button(labels[0],()=>{
    texts[index]={front:front.value,back:back.value};
    index=1-index;
    front.value=texts[index].front;back.value=texts[index].back;
    change.textContent=labels[index];fitFront();describe(index===1);
    context.hidden=index===1;
    if(index)front.setSelectionRange(0,0);
    (index?front:back).focus();
   },'pd-reading-gap');
   editor.append(context,change);
  }
  editor.append(personal?label(tr('Язык слова'),language):source);if(entries.length>1)editor.append(label(tr('Статья'),picker));
  editor.append(frontLabel);
  if(pair)editor.append(label(say('Язык второй стороны','Second language'),target));
  editor.append(backLabel);
  if(pair)editor.append(label(say('Русский эквивалент или заметка · необязательно','Russian equivalent or note · optional'),gloss));
  editor.append(deckControl,message,actions);
  if(!editor.open)editor.showModal();(draft?back:personal||back.value?front:back).focus();
 }
 return {
  attach,view,startDeck:workspace.startDeck,
  reviewOne(id:string){
    const row=get().find(c=>c.id===id);
    if(row){hideNotice();workspace.practiceFragment([row]);}
  },
  practiceFragment(scope:Fragment){
   if(!flashcardsAvailable())return false;
   const rows=fragmentCards(get(),scope,manualLanguages).sort((a,b)=>a.reviews-b.reviews||a.due-b.due).slice(0,10);
   if(!rows.length)return false;
   hideNotice();workspace.practiceFragment(rows);return true;
  },
  fromReading(draft:ReadingDraft,added?:()=>void){
   if(flashcardsAvailable()&&draft.quote.trim())edit(undefined,[],'',undefined,draft,added);
  },
  prepare(refs:Ref[],front:string,book:string){
   if(!flashcardsAvailable()||!refs.length)throw Error(tr('Источник недоступен.'));
   const scope=coverScope();edit(undefined,refs.map(ref=>({ref,node:el('div'),scope})));
   const input=editor.querySelector<HTMLInputElement>('input');if(input)input.value=front.slice(0,256);
   const deck=editor.querySelector<HTMLInputElement>('#pd-deck-input');if(deck)deck.value=book.slice(0,80);
  },
  open(){if(!flashcardsAvailable()){notice(tr('Сервер пока не поддерживает карточки.'));return;}workspace.open();},
  close(){if(view.open)view.close();},
 };
}
