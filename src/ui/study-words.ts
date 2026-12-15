import {coverageSpelling,type CoverageCorpus,type CoverageSection} from '../core/coverage';
import {manualLanguage,type ReadingDraft} from '../core/flashcards';
import {readingPicks} from '../core/reading-picks';
import {readingContext} from '../core/reading-card';
import {readFlashcards} from '../private/profile-storage';
import {uiEnglish} from './locale';

const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});

function savedForms(language:string){
 const result=new Set<string>();
 const prefix=language==='fr'?/^(?:un|une|le|la) /:language==='de'?/^(?:der|die|das) /:/^(?:to|a|an|the) /;
 for(const card of readFlashcards()){
  const lang=manualLanguage(card.sourceId);
  if(lang&&lang!=='other'&&lang!==language)continue;
  for(const entry of [card.front,card.heading]){
   const word=coverageSpelling(entry.trim()).replace(prefix,'');
   if(!/\s/.test(word))result.add(word);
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

export function studyWords(corpus:CoverageCorpus,sections:CoverageSection[],title:string,language:string,
 create:(draft:ReadingDraft,added?:()=>void)=>void){
 const panel=el('section');panel.id='study-words';panel.tabIndex=-1;
 const heading=el('h3',say('Слова из книги','Words from your book'));
 const explanation=el('p',say(
  'Выше стоят слова, которые повторяются в разных местах текста. Пропущены частые служебные слова и формы, уже попавшие в карточки. Открой слово, чтобы выбрать пример.',
  'Words recurring throughout the text rank higher. Common function words and forms already in your cards are filtered out. Open a word to choose an example.'));
 panel.append(heading,explanation);
 let known:Set<string>;
 try{known=savedForms(language);}catch{
  known=new Set();
  panel.append(el('p',say('Не удалось проверить сохранённые карточки. Возможны повторы.','Saved cards could not be read. You may see duplicates.')));
 }
 const choices=readingPicks(corpus,language,known,20);
 if(!choices.length)panel.append(el('p',say('Новых слов для этого фрагмента не нашлось. Попробуй всю книгу.','No new suggestions here. Try the entire book.')));
 for(const index of choices){
  const word=corpus.words[index],row=el('details'),head=el('summary');
  const first=word.contexts[0],spelling=sections[first.section].text.slice(first.start,first.end);
  const count=el('small','× '+word.count.toLocaleString());
  count.title=say('Число вхождений этой формы','Occurrences of this form');
  head.append(el('span',spelling),count);row.append(head);
  row.ontoggle=()=>{
   if(!row.open||row.children.length>1)return;
   for(const hit of word.contexts){
    const section=sections[hit.section],item=el('div'),excerptText=el('p');
    const draft=excerpt(section,hit.start,hit.end,title,language);
    excerptText.append(draft.before??'',el('mark',draft.quote),draft.after??'');
    const add=el('button',say('В карточку','Make card'));add.className='chip';add.type='button';
    add.onclick=()=>create(draft,()=>{
     count.textContent='✓ '+say('В карточках','Saved');
     row.querySelectorAll('button').forEach(button=>button.disabled=true);
     row.open=false;head.focus();
    });
    item.append(el('small',section.title),excerptText,add);row.append(item);
   }
  };
  panel.append(row);
 }
 return panel;
}
