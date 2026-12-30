import {label as t} from './reader-appearance';
import {allNotes} from './reader-research-store';
import {readStudy} from '../core/study-storage';
import {readBookSection} from './reader-book-store';
import {textKey,libraryKey} from './reader-files';
import {readerStorage} from './reader-storage';
import type {attachReader} from './reader';

type Reader=Awaited<ReturnType<typeof attachReader>>;
export type DesktopLookup=(word:string)=>Promise<{heading:string;source:string;text:string;open:()=>Promise<void>}[]|null>;
interface Actions {
  panel:(id:string,title:string)=>HTMLDialogElement;
  getReader:()=>Promise<Reader>;
  leave:()=>void;
  lookup:DesktopLookup;
  reviewOne?:(id:string)=>void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
  return Object.assign(document.createElement(tag),{textContent:text,className:cls});
}
function snippet(text:string,at:number){
  const pos=Math.max(0,at);
  // Copy the bounded fragment before retaining it in a result row.
  return (pos>54?'…':'')+(' '+text.slice(Math.max(0,pos-54),pos+150)).slice(1)+(text.length>pos+150?'…':'');
}
export function globalFind(a:Actions){
  const dialog=a.panel('pd-global',t('Найти везде','Find everywhere'));
  const form=el('form'),query=el('input'),submit=el('button',t('Найти','Find'),'pt-primary');
  const help=el('p',t('Статьи по заголовку, отрывки из книг на полке, обе стороны карточек и заметки.','Dictionary headwords, passages on your shelf, both sides of cards, and notes.'),'pj-caption');
  const status=el('div','','pj-caption'),results=el('div','','pj-results');
  status.setAttribute('role','status');
  const body=el('div','','pt-body');
  query.type='search';query.id='global-query';query.autofocus=true;query.maxLength=128;
  query.placeholder=t('Слово или фраза','Word or phrase');query.setAttribute('aria-label',query.placeholder);
  const stop=el('button',t('Стоп','Stop'));stop.type='button';stop.hidden=true;
  form.append(query,submit,stop);body.append(form,help,status,results);dialog.append(body);
  let generation=0,refreshTimer=0;
  function cancel(){clearTimeout(refreshTimer);refreshTimer=0;generation++;stop.hidden=true;}
  function clear(){cancel();results.replaceChildren();status.textContent='';}
  dialog.onclose=clear;query.oninput=clear;
  let stopped=false;
  stop.onclick=()=>{stopped=true;cancel();status.textContent=t('Поиск остановлен.','Stopped.');};
  async function search(){
    clear();stopped=false;
    const token=generation,live=()=>dialog.open&&token===generation;
    const value=query.value.trim();
    if(!value)return;
    const pattern=new RegExp(value.split(/\s+/u).map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+'),'iu');
    stop.hidden=false;
    const group=(id:string,label:string)=>{
      const root=el('details'),head=el('summary'),box=el('div');root.dataset.group=id;root.open=true;
      head.textContent=label+' …';root.append(head,box);results.append(root);
      let count=0;
      function row(title:string,text:string,run?:()=>unknown){
        if(!live()||++count>24)return;
        const item=el('button','','pj-hit');item.type='button';
        item.append(el('strong',title),el('span',text));item.disabled=!run;
        if(run)item.onclick=()=>{dialog.close();a.leave();void Promise.resolve(run()).catch(e=>alert(String(e)));};
        box.append(item);
      }
      function done(message=''){
        if(!live())return;
        head.textContent=label+' · '+(count>24?'24+':count)+(message?' · '+message:'');
        if(!count)root.open=false;
      }
      return {row,done,full:()=>count>24};
    };
    const dictionaries=group('dictionaries',t('Словари','Dictionaries')),books=group('books',t('Книги','Books'));
    const cards=group('cards',t('Карточки','Cards')),notes=group('notes',t('Заметки','Notes'));
    const error=t('Не удалось проверить','Unavailable');
    const jobs=[
      (async()=>{
        const rows=await a.lookup(value);
        for(const entry of rows??[])dictionaries.row(entry.heading+' · '+entry.source,snippet(entry.text,0),entry.open);
        dictionaries.done(rows?'':t('Словари не подключены','No dictionaries connected'));
      })().catch(()=>dictionaries.done(error)),
      (async()=>{
        for(const card of readStudy(localStorage)){
          if(cards.full()||!live())break;
          const text=card.front+' · '+card.back;
          const at=text.search(pattern),id=card.id;
          if(at>=0||pattern.test(card.deck))cards.row(card.deck,snippet(text,at),()=>a.reviewOne?.(id));
        }
        cards.done();
      })().catch(()=>cards.done(error)),
      (async()=>{
        const reader=await a.getReader(),items=await allNotes();
        for(const n of items){
          if(notes.full()||!live())break;
          const text=n.quote+' '+n.comment;
          const at=text.search(pattern);
          if(at>=0||pattern.test(n.title)){
            const {documentId,start,quote}=n;
            notes.row(n.title,snippet(text,at),async()=>{
              if(!await reader.openDocument(documentId,start,quote||undefined))
                alert(t('Место цитаты изменилось. Проверьте заметки книги.','Quotation moved. Check the notes.'));
            });
          }
        }
        notes.done();
      })().catch(()=>notes.done(error)),
      (async()=>{
        const reader=await a.getReader(),data=reader.snapshot();
        if(!data)throw Error();
        const raw=readerStorage.getItem(libraryKey);
        let skipped=0,stamp=performance.now();
        for(const doc of data.documents){
          if(!live())return;
          if(books.full())break;
          const id=doc.id,title=doc.book?.title??doc.title;
          let text='';
          try{text=doc.book?await readBookSection(id,doc.book.id):readerStorage.getItem(textKey(id))??'';}
          catch{skipped++;continue;}
          const match=pattern.exec(text);
          if(match){
            const quote=(' '+match[0].slice(0,240)).slice(1),pos=match.index;
            const section=doc.book?.page?' · '+doc.book.page:doc.book?.chapter?' · '+doc.book.chapter:'';
            books.row(title+section,snippet(text,pos),async()=>{
              if(!await reader.openDocument(id,pos,quote))alert(t('Текст изменился. Повторите поиск.','Text changed. Repeat your search.'));
            });
          }else if(!doc.book||doc.book.number===1){
            if(pattern.test(title)||pattern.test(doc.author??''))books.row(title,doc.author??'',()=>reader.openDocument(id));
          }
          if(performance.now()-stamp>18){await new Promise(r=>setTimeout(r,0));stamp=performance.now();}
        }
        if(raw!==readerStorage.getItem(libraryKey))throw Error();
        books.done(skipped?t('Пропущено ','Skipped ')+skipped:'');
      })().catch(()=>books.done(error))
    ];
    status.textContent=t('Идёт поиск…','Searching…');
    await Promise.all(jobs);
    if(!live())return;
    stop.hidden=true;
    status.textContent=t('До 24 результатов на раздел. В книгах показано первое совпадение каждой главы или страницы.',
      'Up to 24 results per category. Books show the first match per chapter or page.');
  }
  // A dictionary can be individually ready while the merged headword
  // index is still building. Refresh only an already submitted search.
  window.addEventListener('library-source-changed',()=>{
    if(stopped||!dialog.open||!results.childElementCount||refreshTimer)return;
    // Many dictionaries may finish in a burst. Coalesce those updates and
    // release all in-flight result sets on Stop, edit or closing the dialog.
    refreshTimer=window.setTimeout(()=>{refreshTimer=0;if(dialog.open)void search();},250);
  });
  form.onsubmit=e=>{e.preventDefault();void search();};
  return ()=>{if(!dialog.open)dialog.showModal();query.focus();query.select();};
}
