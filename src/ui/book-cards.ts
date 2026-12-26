import type {CoverageSection,CoverageWord} from '../core/coverage';
import {bookAnswer,bookCard,suggestDeck} from '../core/book-cards';
import {CARD_LIMIT,progressKey,type Flashcard,type ReadingDraft} from '../core/flashcards';
import {studyKey} from '../core/reading-picks';
import {planStudyImport,StudyConflict} from '../core/study-storage';
import {applyStudyPlan,readFlashcards,studyStorage} from '../private/profile-storage';
import {excerpt,marks,savedForms,selectionKey} from './book-words';
import type {CoverageSource} from './coverage';
import {button,el,meter} from './study-elements';
import {say} from './study-shelf';
import './book-cards.css';

type Word=Pick<CoverageWord,'word'|'contexts'>;
interface Options {
 preselectAll?:boolean;
 words:Word[];sections:CoverageSection[];title:string;language:string;remote:boolean;
 sources:()=>CoverageSource[]|undefined;
 lookup:(ids:string[],word:string)=>Promise<Map<string,string[]>>;
 current:()=>boolean;
 start:(deck:string)=>void;
}
interface Candidate {front:string;draft:ReadingDraft;key:string}
interface Prepared extends Candidate {back:string;missing:number;include:boolean}

function labelled(text:string,input:HTMLElement){
 const label=el('label');label.append(el('span',text),input);return label;
}
function toggle(text:string,checked=false){
 const input=el('input');input.type='checkbox';input.checked=checked;
 const label=el('label','','book-check');label.append(input,el('span',text));
 return {input,label};
}

// The two lists have different ranking and filtering. Keep each one's order,
// then exclude known, skipped and saved forms under the same key as studyWords.
function candidates({words,language,title,sections}:Options,existing:Flashcard[]){
 const known=marks('reader-known-v1:'+language);
 const skip=marks('reader-skip-v1:'+language+':'+selectionKey(title,sections));
 const seen=new Set(savedForms(language,existing).keys());
 const rows:{word:Word;key:string}[]=[];
 let total=0;
 for(const word of words){
  const key=studyKey(word.word,language);
  if(seen.has(key)||skip.has(key)||known.has(key)||word.word.length>256||!word.contexts.length)continue;
  seen.add(key);total++;
  if(rows.length>=CARD_LIMIT)continue;
  rows.push({word,key});
 }
 // A book may have 100,000 distinct words. Only extract context for the
 // requested selection and the six sample words on the options screen.
 function candidate({word,key}:typeof rows[number]):Candidate{
  const hit=word.contexts[0],draft=excerpt(sections[hit.section],hit.start,hit.end,title,language);
  const front=language==='de'&&/^\p{Lu}/u.test(draft.quote)?word.word[0].toUpperCase()+word.word.slice(1):word.word;
  return {front,draft,key};
 }
 const free=CARD_LIMIT-existing.filter(c=>!progressKey(c.id)).length;
 return {rows,total,candidate,max:Math.min(free,total)};
}

function dictionaryOption(language:string,sources:CoverageSource[],role:'translation'|'definition'){
 const translation=role==='translation';
 const list=sources.filter(s=>{
  if(language!=='other'&&s.language!=='other'&&s.language!==language&&!(s.bidirectional&&s.to===language))return false;
  if(s.type==='other')return true;
  if(translation)return s.type==='translation'||s.to!=='other'&&s.to!==s.language;
  return s.type==='definition'||s.to===s.language&&s.type==='historical';
 }).sort((a,b)=>Number(b.type===role)-Number(a.type===role));
 const {label,input}=toggle(translation?say('Перевод','Translation'):say('Определение на языке книги','Definition in the book language'));
 input.id='book-'+role;input.disabled=!list.length;
 const choices=el('div','','book-sources');choices.hidden=true;
 const sourcesById=list.map((source,i)=>{
  const {input:check,label:row}=toggle(source.name,i===0);
  if(source.type==='other')row.append(el('small',say('Тип не указан','Unclassified')));
  choices.append(row);
  return {source,check};
 });
 const section=el('section');section.append(label,choices);
 input.onchange=()=>{choices.hidden=!input.checked;};
 if(!list.length&&sources.length)section.append(el('small',say('Нет подходящих словарей среди выбранных.','No matching dictionaries selected.')));
 return {section,input,selection:()=>input.checked?sourcesById.filter(x=>x.check.checked).map(x=>x.source):[]};
}

export function openBookCards(options:Options){
 if(document.getElementById('book-cards'))return;
 const {title,words,remote,language}=options;
 const existing=readFlashcards(),decks=new Set(existing.map(c=>c.deck));
 const {total,max,rows,candidate}=candidates(options,existing);
 const dialog=el('dialog');dialog.id='book-cards';
 const heading=el('h2',say('Набор из книги','Set from a book'));heading.id='book-cards-title';
 dialog.setAttribute('aria-labelledby',heading.id);
 const cancel=button(say('Отмена','Cancel'),()=>dialog.close(),'chip');
 const header=el('header');header.append(heading,cancel);
 dialog.append(header);
 const lifetime=new AbortController();
 dialog.onclose=()=>{lifetime.abort();dialog.remove();};
 document.body.append(dialog);
 if(!max){
  dialog.append(el('p',total?say('Хранилище карточек заполнено. Освободи место в своих наборах.','Card storage is full. Free up space in personal sets.'):
   say('Новых слов нет. Уже сохранённые, знакомые и пропущенные слова исключены.','No new words. Saved, known and skipped words are excluded.')));
  dialog.showModal();return;
 }
 const settings=el('fieldset'),review=el('fieldset');review.hidden=true;
 const name=el('input');name.id='book-deck';name.maxLength=80;
 name.value=suggestDeck(!remote&&title.trim()?title:say('Слова из книги','Book vocabulary'),decks);
 const count=el('input');count.id='book-count';count.type='number';count.inputMode='numeric';
 count.min='1';count.max=String(max);count.value=String(options.preselectAll?max:Math.min(20,max));count.required=true;
 const sizing=el('div','','book-size');
 const all=button((total>max?say('Максимум','Maximum'):say('Все','All'))+' · '+max,()=>{
  count.value=String(max);update();
 },'chip');
 sizing.append(labelled(say('Сколько слов взять','Number of words'),count),all);
 settings.append(labelled(say('Название набора','Set name'),name),sizing);
 const summary=el('p','','book-summary');
 summary.textContent=say('Новых слов · ','New words · ')+total+
  (total<words.length?say(' · Исключено повторов, знакомых, пропущенных и слишком длинных слов · ',' · Duplicates, known, skipped and overlong words excluded · ')+(words.length-total):'')+
  (total>max?say(' · Свободных мест · ',' · Free slots · ')+max:'');
 const sample=el('p','','book-sample');
 const examples=rows.slice(0,6).map(row=>candidate(row).front);
 const example=toggle(say('Пример из книги','Example from the book'),true);example.input.id='book-example';
 const sourcesPanel=el('div');
 settings.append(summary,sample,el('h3',say('Оборот карточки','Card back')),example.label,sourcesPanel);
 function dictionaryFields(sources:CoverageSource[]|undefined){
  const translate=dictionaryOption(language,sources??[],'translation');
  const define=dictionaryOption(language,sources??[],'definition');
  const tip=!sources?say('Индекс словарей ещё собирается. Можно уже взять примеры из книги.',
    'Dictionaries are still indexing. Book examples are already available.'):
   sources.length?say('До четырёх словарей. Берём короткий фрагмент статьи по точному совпадению. Проверь значение в контексте.',
    'Up to four dictionaries. We use a short excerpt from an exact entry. Check its meaning in context.'):
    say('Примеры работают без словарей. Для перевода и определений подключи и выбери словари в анализе.',
     'Examples work without dictionaries. Connect and select dictionaries in the analysis for translations and definitions.');
  sourcesPanel.replaceChildren(translate.section,define.section,el('small',tip));
  return {translate,define};
 }
 const initial=options.sources();
 let {translate,define}=dictionaryFields(initial);
 if(!initial){
  const indexed=()=>{
   const sources=options.sources();
   if(!sources)return;
   ({translate,define}=dictionaryFields(sources));
   window.removeEventListener('library-source-changed',indexed);update();
  };
  window.addEventListener('library-source-changed',indexed,{signal:lifetime.signal});
 }
 const consent=toggle(say('Разрешаю запросить выбранные слова у сервера словарей. При создании в профиль отправятся название набора и карточки, включая выбранные примеры. Файл книги останется на устройстве.',
  'Allow the dictionary server to look up selected words. Creating a set sends its name and cards, including selected excerpts, to my profile. The book file stays on this device.'));
 if(remote)settings.append(consent.label);
 const progress=meter(0,max,say('Подготовка карточек','Preparing cards'));progress.hidden=true;
 const status=el('p');status.setAttribute('role','status');
 const footer=el('footer'),buttons=el('div','','book-actions');
 const preview=button(say('Предпросмотр','Preview'),()=>void prepare(true),'chip');
 const submit=button(say('Создать и учить','Create and study'),()=>void prepare(false),'chip coverage-primary');
 submit.id='book-submit';preview.id='book-preview';
 const back=button(say('К настройкам','Back to options'),()=>{
  review.hidden=true;review.replaceChildren();settings.hidden=false;prepared=[];update();dialog.scrollTop=0;name.focus();
 },'chip');
 buttons.append(preview,back,submit);footer.append(progress,status,buttons);
 dialog.append(settings,review,footer);
 let prepared:Prepared[]=[],busy=false;
 // Only explicit edits survive a trip back to the settings. Rebuild untouched
 // answers from the new dictionary selection, even after changing the count.
 const edits=new Map<string,{back?:string;include:boolean}>();
 function selected(){return [...translate.selection(),...define.selection()];}
 function update(){
  if(busy)return;
  const n=count.valueAsNumber,dicts=selected();
  const valid=count.validity.valid&&Number.isInteger(n);
  let checked=0,skipped=0,partial=0;
  for(const x of prepared){
   if(!x.back.trim()){skipped++;continue;}
   if(x.include)checked++;
   if(x.missing)partial++;
  }
  sample.textContent=valid?examples.slice(0,n).join(' · ')+(n>6?' …':''):'';
  const issue=!name.value.trim()?say('Укажи название.','Enter a name.'):
   decks.has(name.value.trim())?say('Это название занято. Выбери другое.','This name is in use. Choose another.'):
   !valid?say('Введи число от 1 до ','Enter a number from 1 to ')+max:
   translate.input.checked&&!translate.selection().length||define.input.checked&&!define.selection().length?
    say('Выбери словарь для каждого поля.','Select a dictionary for each option.'):
   !dicts.length&&!example.input.checked?say('Выбери содержимое оборота.','Choose what to put on the back.'):
   dicts.length>4?say('Выбери не более четырёх словарей.','Select at most four dictionaries.'):
   new Set(dicts.map(s=>s.id)).size!==dicts.length?say('Для перевода и определения нужны разные словари.','Choose different sources for the translation and definition.'):
   remote&&!consent.input.checked?say('Нужно согласие на передачу данных.','Permission to send data is required.'):'';
  status.textContent=issue||(!review.hidden?
   say('Выбрано · ','Selected · ')+checked+
    (partial?say(' · Не все статьи найдены · ',' · Missing some entries · ')+partial:'')+
    (skipped?say(' · Без ответа, пропустим · ',' · No answer, skipping · ')+skipped:''):'');
  submit.disabled=!!issue||!review.hidden&&!checked;
  preview.disabled=!!issue;preview.hidden=!review.hidden;back.hidden=review.hidden;
 }
 settings.oninput=review.oninput=update;
 function lock(active:boolean){
  busy=active;settings.disabled=review.disabled=submit.disabled=preview.disabled=back.disabled=active;
  progress.hidden=!active;cancel.disabled=false;
  if(!active)update();
 }
 function showReview(start=0){
  settings.hidden=true;review.hidden=false;review.replaceChildren(el('h3',name.value.trim()));
  const pageSize=100,end=Math.min(prepared.length,start+pageSize);
  function pager(){
   if(prepared.length<=pageSize)return;
   const controls=el('div','','book-actions');
   const previous=button(say('Назад','Back'),()=>showReview(start-pageSize),'chip');
   const next=button(say('Дальше','Next'),()=>showReview(end),'chip');
   previous.disabled=!start;next.disabled=end===prepared.length;
   controls.append(previous,el('small',`${start+1}–${end} / ${prepared.length}`),next);
   review.append(controls);
  }
  pager();
  for(const row of prepared.slice(start,end)){
   const item=el('section'),{input,label}=toggle(row.front,row.include);
   const area=el('textarea');area.rows=Math.min(9,Math.max(3,row.back.split('\n').length+1));area.maxLength=1200;area.value=row.back;
   area.setAttribute('aria-label',say('Оборот · ','Card back · ')+row.front);
   area.placeholder=say('Нет статьи. Впиши ответ или пропусти слово.','No entry. Add an answer or skip this word.');
   input.oninput=()=>{
    row.include=input.checked;
    edits.set(row.key,{...edits.get(row.key),include:row.include});
   };
   area.oninput=()=>{
    row.back=area.value;input.checked=row.include=!!area.value.trim();
    edits.set(row.key,{back:row.back,include:row.include});
   };
   item.append(label);
   if(row.missing)item.append(el('small',say('Не найдено статей · ','Missing entries · ')+row.missing));
   item.append(area);review.append(item);
  }
  pager();dialog.scrollTop=0;
 }
 async function prepare(previewOnly:boolean){
  if(busy||submit.disabled)return;
  lock(true);
  if(review.hidden){
   prepared=[];
   const dicts=selected(),ids=dicts.map(s=>s.id),n=count.valueAsNumber;
   progress.max=n;progress.value=0;
   try{
    // One word in flight. Drop the articles before requesting the next word.
    for(let i=0;i<n;i++){
     if(!dialog.open||!options.current())return;
     const row=candidate(rows[i]);
     status.textContent=say('Готовлю карточки · ','Preparing cards · ')+(prepared.length+1)+' / '+n;
     const edit=edits.get(row.key);
     if(edit?.back!==undefined){
      prepared.push({...row,back:edit.back,include:edit.include,missing:0});
     }else{
      const articles=ids.length?await options.lookup(ids,row.front):new Map<string,string[]>();
      const answer=bookAnswer(row.front,row.draft,example.input.checked,dicts,articles);
      prepared.push({...row,...answer,include:edit?.include??!!answer.back});
     }
     progress.value=prepared.length;
     if(prepared.length%20===0)await new Promise(r=>setTimeout(r,0));
    }
   }catch{
    lock(false);status.textContent=say('Не удалось прочитать словари. Проверь подключение или выбери только примеры. Ничего не сохранено.',
     'Could not read the dictionaries. Check your connection or use examples only. Nothing was saved.');return;
   }
   if(!dialog.open||!options.current())return;
   if(previewOnly||prepared.some(row=>row.missing||!row.back.trim())||!prepared.some(row=>row.include)){
    showReview();lock(false);return;
   }
  }
  if(!dialog.open||!options.current())return;
  const deck=name.value.trim(),now=Date.now();
  let applying=false;
  try{
   const current=readFlashcards(),saved=savedForms(language,current);
   const picked=prepared.filter(row=>row.include&&row.back.trim());
   if(current.some(c=>c.deck===deck)||picked.some(row=>saved.has(row.key)))throw new StudyConflict();
   const cards=picked.map(row=>bookCard(row.front,row.back.trim(),row.draft,deck,remote,now));
   const plan=planStudyImport(studyStorage(),JSON.stringify({format:'platinum-study',version:1,cards}));
   if(plan.skipped)throw new StudyConflict();
   status.textContent=say('Сохраняю набор…','Saving set…');progress.removeAttribute('value');
   cancel.disabled=true;dialog.oncancel=e=>e.preventDefault();
   applying=true;
   await applyStudyPlan(plan);
  }catch(error){
   dialog.oncancel=null;
   lock(false);
   status.textContent=error instanceof StudyConflict?say('Карточки изменились. Открой подборку заново.','Cards changed. Reopen the selection.'):
    applying&&remote?say('Сервер не подтвердил сохранение. Проверь синхронизацию профиля и состав набора.','The server did not confirm the save. Check profile sync and set contents.'):
    say('Не удалось сохранить набор. Проверь свободное место или уменьши число карточек.','Could not save this set. Check free space or reduce the card count.');
   return;
  }
  dialog.close();options.start(deck);
 }
 update();dialog.showModal();
}
