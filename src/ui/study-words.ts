import {coverageSpelling,type CoverageCorpus,type CoverageSection} from '../core/coverage';
import {manualLanguage,type Flashcard,type ReadingDraft} from '../core/flashcards';
import {rankReading,studyKey,type ReadingPick} from '../core/reading-picks';
import {readingContext} from '../core/reading-card';
import {readFlashcards} from '../private/profile-storage';
import {readerStorage} from './reader-storage';
import './study-words.css';
import {uiEnglish} from './locale';

const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});

function savedForms(language:string){
 const result=new Map<string,Flashcard[]>();
 const prefix=language==='fr'?/^(?:un|une|le|la|les) /:language==='de'?/^(?:der|die|das) /:/^(?:to|a|an|the) /;
 for(const card of readFlashcards()){
  const lang=manualLanguage(card.sourceId);
  if(lang&&lang!=='other'&&lang!==language)continue;
  for(const entry of new Set([card.front,card.heading])){
   const word=coverageSpelling(entry.trim()).replace(prefix,'');
   if(!word||/\s/.test(word))continue;
   const key=studyKey(word,language),cards=result.get(key)??[];
   if(cards.at(-1)!==card)cards.push(card);
   result.set(key,cards);
  }
 }
 return result;
}

// Keep the occurrence and its document offset even when a chapter was split
// into multiple stored sections. A draft can be opened without saving the book.
function excerpt(section:CoverageSection,start:number,end:number,title:string,language:string):ReadingDraft{
 const parts=section.parts??[];
 let part=parts.length-1;
 while(part>=0&&parts[part].start>start)part--;
 const id=parts[part]?.id??section.id;
 const split=parts[part+1];
 return {
  title,language,documentId:split&&end>split.start?undefined:id,
  start:start-(parts[part]?.start??0),quote:section.text.slice(start,end),
  ...readingContext(section.text,start,end),
 };
}

// Local scope for “skip here”. Include the entire selected text so two
// unsaved files or extracts with the same title don't share preferences.
function selectionKey(title:string,sections:CoverageSection[]){
 let hash=2166136261;
 const feed=(value:string)=>{
  for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
  hash=Math.imul(hash^value.length,16777619);
 };
 feed(title);
 for(const section of sections){feed(section.title);feed(section.text);}
 return (hash>>>0).toString(36);
}

function marks(key:string){
 const rows:unknown=JSON.parse(readerStorage.getItem(key)??'[]');
 if(!Array.isArray(rows)||rows.some(word=>typeof word!=='string'))throw Error('Invalid reading choices');
 return new Set<string>(rows);
}

const button=(text:string,action:()=>void,kind:string)=>
 Object.assign(el('button',text),{type:'button',className:'chip study-'+kind,onclick:action});

export function studyWords(corpus:CoverageCorpus,sections:CoverageSection[],title:string,language:string,
 create:(draft:ReadingDraft,added?:()=>void)=>void){
 const panel=el('section');panel.id='study-words';panel.tabIndex=-1;
 panel.append(el('h3',say('Слова из книги','Words from your book')),el('p',say(
  'Выше стоят слова, которые повторяются в разных разделах. Близкие формы объединены по проверенному списку. «Знаю» действует для всего языка, «Пропустить здесь» — только для выбранного текста. Обе отметки остаются на этом устройстве и не меняют расписание.',
  'Words recurring across sections rank higher. We group forms using a checked list. “I know this” applies across this language, “Skip here” only to the selected text. Both stay on this device and leave review dates unchanged.')));
 const ranked=rankReading(corpus,language);
 const knownKey='reader-known-v1:'+language,skipKey='reader-skip-v1:'+language+':'+selectionKey(title,sections);
 const filter=el('select'),search=el('input'),list=el('div'),status=el('p');
 search.type='search';search.placeholder=say('Найти слово или форму','Find a word or form');
 search.setAttribute('aria-label',search.placeholder);
 status.setAttribute('role','status');
 filter.setAttribute('aria-label',say('Показать слова','Show words'));
 panel.append(filter,search,status,list);
 let saved=new Map<string,Flashcard[]>();
 function readCards(){
  try{saved=savedForms(language);}catch{
   panel.append(el('p',say('Не удалось проверить сохранённые карточки. Возможны повторы.','Saved cards could not be read. You may see duplicates.')));
  }
 }
 readCards();
 let known=new Set<string>(),skipped=new Set<string>();
 const failure=say('Не удалось открыть или изменить отметки на этом устройстве.','Could not read or save choices on this device.');
 try{known=marks(knownKey);skipped=marks(skipKey);}catch{status.textContent=failure;}
 let limit=20;
 const group=(word:string)=>known.has(word)?'known':skipped.has(word)?'skip':saved.has(word)?'saved':'new';
 function mark(word:string,key:string,undo=false){
  try{
   const next=marks(key);
   if(undo)next.delete(word);else next.add(word);
   if(next.size)readerStorage.setItem(key,JSON.stringify([...next]));else readerStorage.removeItem(key);
   if(key===knownKey)known=next;else skipped=next;
  }catch{status.textContent=failure;return;}
  status.textContent=word+' · '+(undo?say('Возвращено','Restored'):key===knownKey?say('Знаю','Known'):say('Пропущено здесь','Skipped here'));
  render();filter.focus({preventScroll:true});
 }
 function entry(pick:ReadingPick){
  const {word,contexts,forms}=pick,row=el('details'),head=el('summary');
  const first=corpus.words[pick.index].contexts[0],spelling=sections[first.section].text.slice(first.start,first.end);
  const lemma=language==='de'&&/^\p{Lu}/u.test(spelling)?word[0].toUpperCase()+word.slice(1):word;
  const label=el('span',spelling);label.lang=language;
  head.append(label,el('small','× '+pick.count.toLocaleString()+' · '+say('разделов','sections')+' '+pick.sections.size));
  row.append(head);
  row.ontoggle=()=>{
   if(!row.open||row.children.length>1)return;
   const controls=el('div');controls.className='study-actions';
   if(forms.length>1||studyKey(spelling,language)!==coverageSpelling(spelling)){
    controls.append(el('small',say('Лемма','Lemma')+' · '+lemma+' ← '+forms.join(', ')));
   }
   if(pick.sections.size>1){
    const places=Array.from(pick.sections).slice(0,6).map(([id,count])=>sections[id].title+' × '+count);
    controls.append(el('small',places.join(' · ')+(pick.sections.size>6?' …':'')));
   }
   const state=group(word);
   if(state==='known'||state==='skip'){
    controls.append(button(say('Вернуть','Restore'),()=>mark(word,state==='known'?knownKey:skipKey,true),'restore'));
   }else{
    controls.append(button(say('Знаю','I know this'),()=>mark(word,knownKey),'known'),
     button(say('Пропустить здесь','Skip here'),()=>mark(word,skipKey),'skip'));
   }
   row.append(controls);
   const cards=saved.get(word);
   for(const card of cards??[]){
    const preview=el('div');
    preview.append(el('small',say('В повторении','In review')+' · '+card.deck+' · '+say('повторений','reviews')+' '+card.reviews),
     el('p',card.front),el('p',card.back));
    preview.className='study-saved';row.append(preview);
   }
   for(const hit of contexts){
    const section=sections[hit.section],item=el('div'),excerptText=el('p');
    const draft=excerpt(section,hit.start,hit.end,title,language);
    excerptText.append(draft.before??'',el('mark',draft.quote),draft.after??'');
    item.append(el('small',section.title),excerptText);
    if(state==='new'||state==='saved'){
     item.append(button(cards?say('Другое значение','Another meaning'):say('В повторение','Add to review'),()=>create(draft,()=>{
      readCards();render();
      status.textContent=word+' · '+say('Карточка сохранена','Card saved');
      filter.focus({preventScroll:true});
     }),'review'));
    }
    row.append(item);
   }
  };
  return row;
 }
 function render(){
  const view=filter.value||'new',needle=coverageSpelling(search.value);
  const labels={new:say('Подборка','Suggestions'),saved:say('В карточках','Saved cards'),known:say('Знаю','Known'),skip:say('Пропущены здесь','Skipped here')};
  const counts={new:0,saved:0,known:0,skip:0};
  const visible:ReadingPick[]=[];
  for(const pick of ranked){
   if(needle&&!pick.word.includes(needle)&&!pick.forms.some(f=>f.includes(needle)))continue;
   const key=group(pick.word);counts[key]++;
   if(key===view&&visible.length<limit)visible.push(pick);
  }
  filter.replaceChildren(...Object.entries(counts).map(([key,count])=>new Option(labels[key as keyof typeof labels]+' · '+count,key)));
  filter.value=view;
  list.replaceChildren(...visible.map(entry));
  if(!visible.length)list.append(el('p',say('В этой группе нет слов.','No words in this group.')));
  if(visible.length<counts[view as keyof typeof counts])list.append(button(say('Показать ещё','Show more'),()=>{
   const offset=limit;limit+=20;render();list.children[offset]?.querySelector('summary')?.focus();
  },'more'));
 }
 filter.onchange=search.oninput=()=>{limit=20;render();};
 render();
 return panel;
}
