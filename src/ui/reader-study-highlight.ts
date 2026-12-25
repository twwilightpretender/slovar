import {studyKey} from '../core/reading-picks';
import {isStudyStorageKey} from '../core/study-storage';
import {savedForms, marks} from './book-words';
import {readerStorage} from './reader-storage';
import {label} from './reader-appearance';
import './reader-study-highlight.css';

interface ReadingView {
  page: HTMLElement;
  pdfHost: HTMLElement;
  language(): string;
  pdfRange(start: number, end: number): Range | undefined;
}

const name='reader-review-words';
const preference='reader-highlight-study-v1';

// Static ranges leave the reader DOM, PDF text mapping, selection and bookmarks
// untouched. Rebuild only for the current chapter, after its content changes.
export function attachStudyHighlight({page,pdfHost,language,pdfRange}:ReadingView){
  const preferences=document.querySelector('#reader-settings .reader-preferences');
  if(!preferences||!CSS.highlights||typeof Highlight==='undefined')return;
  const box=document.createElement('label'),check=document.createElement('input');
  box.className='reader-language reader-review-words';
  check.id='reader-highlight-study';
  check.type='checkbox';
  const info=document.createElement('small');
  info.id='reader-highlight-status';
  info.setAttribute('role','status');
  check.setAttribute('aria-describedby',info.id);
  box.append(check,label('Подсвечивать слова из карточек','Highlight words from cards'),info);
  preferences.after(box);
  try{check.checked=readerStorage.getItem(preference)==='1';}catch{/* optional setting */}

  let keys:Set<string>|undefined, lang='', frame=0, revision=0;
  function refresh(){
    ++revision;
    cancelAnimationFrame(frame);
    CSS.highlights.delete(name);
    info.textContent='';
    if(!check.checked||(page.hidden&&pdfHost.hidden))return;
    frame=requestAnimationFrame(scan);
  }
  function invalidate(){
    keys=undefined;
    refresh();
  }
  function scan(){
    const code=language();
    if(code==='none'){
      info.textContent=label('Выберите язык текста','Choose a text language');
      return;
    }
    if(!keys||lang!==code){
      try{
        const known=marks('reader-known-v1:'+code);
        keys=new Set(savedForms(code).keys());
        for(const word of known)keys.delete(word);
        lang=code;
      }catch{
        info.textContent=label('Не удалось прочитать карточки или отметки','Could not read cards or marks');
        return;
      }
    }
    if(!keys.size){
      info.textContent=label('Нет слов для повторения на этом языке','No words to review in this language');
      return;
    }
    const selected=keys, mine=revision, pdf=!pdfHost.hidden;
    const words=page.querySelectorAll<HTMLElement>('.reader-word');
    const highlight=new Highlight();
    const seen=new Map<string,boolean>();
    let index=0;
    function step(){
      if(mine!==revision)return;
      const end=Math.min(words.length,index+3000);
      for(;index<end;index++){
        const span=words[index], node=span.firstChild, text=node?.textContent;
        if(!node||!text)continue;
        if(!seen.has(text))seen.set(text,selected.has(studyKey(text,code)));
        if(!seen.get(text))continue;
        const offset=Number(span.dataset.offset);
        const range=pdf?pdfRange(offset,offset+text.length):
          {startContainer:node,startOffset:0,endContainer:node,endOffset:text.length};
        if(range)highlight.add(new StaticRange(range));
      }
      if(index<words.length){frame=requestAnimationFrame(step);return;}
      if(highlight.size)CSS.highlights.set(name,highlight);
      info.textContent=highlight.size
        ?label('Совпадений в разделе · ','Matches in section · ')+highlight.size
        :label('Совпадений нет. Проверьте язык текста.','No matches. Check the text language.');
    }
    step();
  }

  const observer=new MutationObserver(refresh);
  function listen(){
    observer.disconnect();
    if(check.checked){
      observer.observe(page,{childList:true,attributeFilter:['hidden','lang']});
      observer.observe(pdfHost,{childList:true,subtree:true,attributeFilter:['hidden']});
    }
    invalidate();
  }
  check.onchange=()=>{
    try{readerStorage.setItem(preference,check.checked?'1':'0');}catch{/* current session only */}
    listen();
  };
  window.addEventListener('platinum-study-saved',invalidate);
  window.addEventListener('reader-known-changed',invalidate);
  window.addEventListener('storage',e=>{
    if(isStudyStorageKey(e.key)||e.key?.includes('reader-known-v1:'))invalidate();
  });
  listen();
}
