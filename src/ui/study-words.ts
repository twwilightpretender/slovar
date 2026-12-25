import {coverageSpelling,type CoverageCorpus,type CoverageSection} from '../core/coverage';
import type {Flashcard,ReadingDraft} from '../core/flashcards';
import {rankReading,studyKey,type ReadingPick} from '../core/reading-picks';
import {savedForms,marks,selectionKey,excerpt} from './book-words';
import {attachStudyCoverage} from './study-coverage';
import {readerStorage} from './reader-storage';
import './study-words.css';
import {uiEnglish} from './locale';

const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});

const button=(text:string,action:()=>void,kind:string)=>
 Object.assign(el('button',text),{type:'button',className:'chip study-'+kind,onclick:action});

export function studyWords(corpus:CoverageCorpus,sections:CoverageSection[],title:string,language:string,
 create:(draft:ReadingDraft,added?:()=>void)=>void,createSet:(words:ReadingPick[],added:()=>void,preselectAll?:boolean)=>void){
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
 let candidates:ReadingPick[]=[];
 const makeSet=button(say('Создать набор','Create set'),()=>createSet(candidates,()=>{readCards();render();}),'create-set');
 makeSet.classList.add('coverage-primary');
 panel.append(filter,search,makeSet,status,list);
 let saved=new Map<string,Flashcard[]>(),cardsValid=true,marksValid=true;
 function readCards(){
  try{saved=savedForms(language);cardsValid=true;}catch{
   cardsValid=false;
   panel.append(el('p',say('Не удалось проверить сохранённые карточки. Возможны повторы.','Saved cards could not be read. You may see duplicates.')));
  }
 }
 readCards();
 let known=new Set<string>(),skipped=new Set<string>();
 const failure=say('Не удалось открыть или изменить отметки на этом устройстве.','Could not read or save choices on this device.');
 try{known=marks(knownKey);skipped=marks(skipKey);}catch{marksValid=false;status.textContent=failure;}
 let limit=20;
 const group=(word:string)=>known.has(word)?'known':skipped.has(word)?'skip':saved.has(word)?'saved':'new';
 const coverage=attachStudyCoverage(ranked,corpus.tokens,group,words=>createSet(words,()=>{
  readCards();render();
 },true));
 panel.firstElementChild!.after(coverage.root);
 function mark(word:string,key:string,undo=false){
  try{
   const next=marks(key);
   if(undo)next.delete(word);else next.add(word);
   if(next.size)readerStorage.setItem(key,JSON.stringify([...next]));else readerStorage.removeItem(key);
   if(key===knownKey){known=next;window.dispatchEvent(new Event('reader-known-changed'));}else skipped=next;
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
 function render(recalculate=true){
  if(recalculate)coverage.update(cardsValid&&marksValid);
  const view=filter.value||'new',needle=coverageSpelling(search.value);
  const labels={new:say('Подборка','Suggestions'),saved:say('В карточках','Saved cards'),known:say('Знаю','Known'),skip:say('Пропущены здесь','Skipped here')};
  const counts={new:0,saved:0,known:0,skip:0};
  const visible:ReadingPick[]=[];candidates=[];
  for(const pick of ranked){
   if(needle&&!pick.word.includes(needle)&&!pick.forms.some(f=>f.includes(needle)))continue;
   const key=group(pick.word);counts[key]++;
   if(key==='new')candidates.push(pick);
   if(key===view&&visible.length<limit)visible.push(pick);
  }
  filter.replaceChildren(...Object.entries(counts).map(([key,count])=>new Option(labels[key as keyof typeof labels]+' · '+count,key)));
  filter.value=view;
  makeSet.hidden=view!=='new';makeSet.disabled=!candidates.length;
  list.replaceChildren(...visible.map(entry));
  if(!visible.length)list.append(el('p',say('В этой группе нет слов.','No words in this group.')));
  if(visible.length<counts[view as keyof typeof counts])list.append(button(say('Показать ещё','Show more'),()=>{
   const offset=limit;limit+=20;render(false);list.children[offset]?.querySelector('summary')?.focus();
  },'more'));
 }
 filter.onchange=search.oninput=()=>{limit=20;render(false);};
 render();
 return panel;
}
