import {requestText} from './request-text';
import {tr,uiEnglish} from './locale';
import {readerStorage} from './reader-storage';
import type {ReaderDocument} from './reader-files';
import {readBookSection} from './reader-book-store';

const positionsKey='reader-book-position-v1:',marksKey='reader-bookmarks-v1:';
type Mark={id:string;documentId:string;offset:number;title:string;created:string};
type Position={documentId:string;fraction:number};
const button=(text:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:text});
function read<T>(key:string,fallback:T):T{try{return JSON.parse(readerStorage.getItem(key)??'null')??fallback;}catch{return fallback;}}
// A missing key is a new list. An unreadable or newer record must survive an edit.
export function readBookMarks(id:string):Mark[]{
  const raw=readerStorage.getItem(marksKey+id);
  if(raw===null)return [];
  const value=JSON.parse(raw);
  if(!Array.isArray(value)||!value.every(m=>m&&typeof m.id==='string'&&typeof m.documentId==='string'
    &&Number.isInteger(m.offset)&&m.offset>=0&&typeof m.title==='string'&&typeof m.created==='string')){
    throw Error(tr('Не удалось прочитать закладки.'));
  }
  return value;
}
export function attachBookTools(panel:HTMLElement,nav:HTMLElement,page:HTMLElement,current:()=>ReaderDocument,
  documents:()=>ReaderDocument[],navigate:(id:string)=>Promise<boolean>,jump:(offset:number,length?:number)=>boolean|Promise<boolean>,report:(s:string)=>void,originalOffset?:()=>number|undefined){
  const open=button(uiEnglish()?'Book':'Книга');open.id='reader-book-tools';nav.insertBefore(open,nav.lastElementChild);
  const marks=button(tr('Закладки'));marks.id='reader-bookmarks';open.after(marks);
  const allBooks=button(tr('Книги'));allBooks.id='reader-all-books';
  panel.querySelector('.reader-library')?.append(allBooks);
  const dialog=document.createElement('dialog');dialog.id='reader-book-dialog';dialog.className='reader-book-dialog';
  const heading=document.createElement('h3'),close=button(tr('Закрыть')),head=document.createElement('header');
  heading.id='reader-book-dialog-title';dialog.setAttribute('aria-labelledby',heading.id);
  head.append(heading,close);dialog.append(head);
  const tabs=document.createElement('div');tabs.className='reader-tools reader-book-tabs';
  const contents=button(tr('Оглавление')),search=button(tr('Поиск')),bookmarks=button(tr('Закладки')),library=button(tr('Книги'));
  tabs.append(contents,search,bookmarks,library);dialog.append(tabs);
  const body=document.createElement('div');body.className='reader-book-dialog-body';dialog.append(body);
  panel.append(dialog);
  let generation=0,mode='contents';
  // Keep the last query only in this reader instance. Never reuse results
  // from a different book or from a search that was cancelled partway.
  let previousSearch:{bookId:string;query:string}|undefined;
  const book=()=>current().book;
  const sections=()=>book()?documents().filter(d=>d.book?.id===book()!.id).sort((a,b)=>a.book!.number-b.book!.number):[];
  const sectionName=(d:ReaderDocument)=>d.book?d.book.chapter+(d.book.totalParts>1?' · '+d.book.part+'/'+d.book.totalParts:''):d.title;
  const row=(title:string,detail:string,action:()=>void)=>{
    const item=document.createElement('button');item.type='button';item.className='reader-book-result';
    const name=document.createElement('strong');name.textContent=title;
    const sub=document.createElement('small');sub.textContent=detail;
    item.append(name,sub);item.onclick=action;return item;
  };
  function reset(next:string){
    generation++;mode=next;body.replaceChildren();
    for(const [tab,id] of [[contents,'contents'],[search,'search'],[bookmarks,'bookmarks'],[library,'library']] as const)
      tab.setAttribute('aria-pressed',String(mode===id));
    heading.classList.toggle('pd-ui-label',!book()?.title); heading.textContent=book()?.title||tr('Книги');
    for(const tab of [contents,search,bookmarks])tab.disabled=!book();
  }
  async function go(id:string,offset?:number,length?:number){
    generation++;dialog.close();
    if(await navigate(id)){if(offset!==undefined&&!await jump(offset,length))report(tr('Не удалось перейти к выбранному фрагменту.'));}
    else report(tr('Не удалось открыть выбранный раздел.'));
  }
  function showContents(){
    reset('contents');const list=sections();
    const filter=document.createElement('input');filter.type='search';filter.placeholder=tr('Название главы или номер страницы');filter.setAttribute('aria-label',tr('Фильтр оглавления'));
    const results=document.createElement('div');body.append(filter,results);
    const render=()=>{
      const q=filter.value.trim().toLocaleLowerCase();results.replaceChildren();
      for(const d of list){
        const name=sectionName(d),b=d.book!;
        if(q&&!(name+' '+b.number+' '+(b.page??'')+' '+(b.pageLabel??'')).toLocaleLowerCase().includes(q))continue;
        const el=row(name,tr('Раздел ')+b.number+' / '+b.total,()=>void go(d.id));
        if(d.id===current().id)el.setAttribute('aria-current','location');
        results.append(el);
      }
      if(!results.childElementCount)results.textContent=tr('Ничего не найдено.');
    };
    filter.oninput=render;
    filter.onkeydown=event=>{
      if(event.key!=='Enter'||event.isComposing)return;
      const number=Number(filter.value);
      const exact=list.find(d=>(d.book?.page??d.book?.number)===number);
      if(exact)void go(exact.id);
      else if(results.childElementCount===1)results.querySelector('button')?.click();
    };
    render();
  }
  function showSearch(){
    reset('search');
    const form=document.createElement('form');form.className='reader-tools reader-book-search';
    const input=document.createElement('input');input.type='search';input.maxLength=160;input.required=true;
    input.placeholder=tr('Слово или фраза во всей книге');input.setAttribute('aria-label',tr('Поиск по книге'));
    const submit=Object.assign(button(tr('Найти')),{type:'submit'}),status=document.createElement('p'),results=document.createElement('div');
    status.setAttribute('role','status');form.append(input,submit);body.append(form,status,results);
    const bookId=book()!.id;
    const invalidate=()=>{
      generation++;previousSearch=undefined;results.replaceChildren();status.textContent='';
    };
    input.oninput=invalidate;
    form.onsubmit=async e=>{
      e.preventDefault();const q=input.value.trim();if(!q){invalidate();return;}
      previousSearch={bookId,query:q};
      const id=++generation,list=sections();results.replaceChildren();let matches=0,visited=0;
      const pattern=q.split(/\s+/u).map(s=>s.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,'\\$&')).join('\\s+');
      const re=new RegExp(pattern,'giu');
      status.textContent=tr('Поиск…');
      try{
        for(const d of list){
          if(id!==generation||!dialog.open)return;
          const text=await readBookSection(d.id,d.book!.id);
          if(id!==generation||!dialog.open)return;
          re.lastIndex=0;
          for(const match of text.matchAll(re)){
            const at=match.index,excerpt=text.slice(Math.max(0,at-45),at+match[0].length+65).replace(/\s+/g,' ');
            results.append(row(sectionName(d),(at>45?'…':'')+excerpt+'…',()=>void go(d.id,at,match[0].length)));
            if(++matches===200)break;
          }
          visited++;status.textContent=tr('Найдено: ')+matches+tr(' · просмотрено ')+visited+' / '+list.length;
          if(matches>=200){status.textContent=tr('Первые 200 совпадений; уточните запрос.');return;}
        }
        status.textContent=matches?tr('Найдено совпадений: ')+matches:tr('Ничего не найдено.');
      }catch{if(id===generation)status.textContent=tr('Не удалось прочитать один из разделов; поиск неполный.');}
    };
    if(previousSearch?.bookId===bookId){
      input.value=previousSearch.query;form.requestSubmit();
    }
    input.focus();
  }
  function changeMarks(id:string,edit:(list:Mark[])=>Mark[]){
    try{
      const list=readBookMarks(id);
      readerStorage.setItem(marksKey+id,JSON.stringify(edit(list)));
      showMarks();
    }catch{report(tr('Не удалось сохранить закладки.'));}
  }
  function visibleOffset(){
    const original=originalOffset?.();if(original!==undefined)return original;
    const bounds=page.getBoundingClientRect();
    for(const w of page.querySelectorAll<HTMLElement>('.reader-word')){
      const r=w.getBoundingClientRect();if(r.bottom>bounds.top+5&&r.top<bounds.bottom)return Number(w.dataset.offset)||0;
    }
    return 0;
  }
  function showMarks(){
    reset('bookmarks');const b=book();if(!b)return;
    let list:Mark[];
    try{list=readBookMarks(b.id);}catch{
      const message=document.createElement('p');message.setAttribute('role','status');
      message.textContent=tr('Не удалось прочитать закладки.');body.append(message);return;
    }
    const add=button(tr('Добавить закладку в текущем месте'));body.append(add);
    add.onclick=async()=>{
      const documentId=current().id,offset=visibleOffset(),title=sectionName(current());
      const name=await requestText(tr('Название закладки'),title);
      if(name===null||documentId!==current().id)return;
      changeMarks(b.id,latest=>[...latest,{id:crypto.randomUUID(),documentId,offset,title:name.trim().slice(0,160)||title,created:new Date().toISOString()}]);
    };
    if(!list.length){const p=document.createElement('p');p.textContent=tr('Нет закладок в этой книге.');body.append(p);}
    for(const m of list){
      const d=documents().find(x=>x.id===m.documentId&&x.book?.id===b.id);if(!d)continue;
      const wrapper=document.createElement('div');wrapper.className='reader-book-mark';
      const link=row(m.title,sectionName(d),()=>void go(d.id,m.offset));
      const remove=button(tr('Удалить'));remove.onclick=()=>changeMarks(b.id,latest=>latest.filter(x=>x.id!==m.id));
      wrapper.append(link,remove);body.append(wrapper);
    }
  }
  function showLibrary(){
    reset('library');heading.classList.add('pd-ui-label');heading.textContent=tr('Мои книги');
    const groups=new Map<string,ReaderDocument[]>();
    for(const d of documents())if(d.book){const a=groups.get(d.book.id)||[];a.push(d);groups.set(d.book.id,a);}
    if(!groups.size){const p=document.createElement('p');p.textContent=tr('Импортируйте EPUB или PDF через кнопку «Открыть TXT / EPUB / PDF».');body.append(p);}
    for(const [id,list] of groups){
      const pos=read<Position|null>(positionsKey+id,null);
      const target=list.find(d=>d.id===pos?.documentId)||list.find(d=>d.book!.number===1)||list[0];
      const detail=[target.author,target.book?.format==='pdf'?'PDF':'EPUB',tr('Продолжить: ')+sectionName(target)+(pos?.documentId===target.id?' · '+Math.round((target.book!.number-1+Math.max(0,Math.min(1,Number(pos.fraction)||0)))/target.book!.total*100)+tr('% по разделам'):'')].filter(Boolean).join(' · ');
      body.append(row(target.book!.title,detail,()=>void go(target.id)));
    }
  }
  contents.onclick=showContents;search.onclick=showSearch;bookmarks.onclick=showMarks;library.onclick=showLibrary;
  close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>{generation++;});
  open.onclick=()=>{if(!book())return;showContents();if(!dialog.open)dialog.showModal();};
  marks.onclick=()=>{if(!book())return;showMarks();if(!dialog.open)dialog.showModal();};
  allBooks.onclick=()=>{showLibrary();if(!dialog.open)dialog.showModal();};
  function remember(doc:ReaderDocument,fraction:number){
    if(!doc.book)return;
    try{readerStorage.setItem(positionsKey+doc.book.id,JSON.stringify({documentId:doc.id,fraction:Math.max(0,Math.min(1,fraction))}));}catch{/* view remains saved separately */}
  }
  function forget(id:string){if(previousSearch?.bookId===id)previousSearch=undefined;try{readerStorage.removeItem(positionsKey+id);readerStorage.removeItem(marksKey+id);}catch{/* local storage unavailable */}}
  return {remember,forget,close:()=>{if(dialog.open)dialog.close();}};
}
