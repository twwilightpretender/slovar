import {tr} from './locale';
import {readerStorage} from './reader-storage';
import {libraryKey,parseReaderLibrary,textKey,type ReaderDocument} from './reader-files';
const recentKey='reader-recent-docs-v1';
function read(key:string):unknown{try{return JSON.parse(readerStorage.getItem(key)??'null');}catch{return null;}}
function recentIds():string[]{const v=read(recentKey);return Array.isArray(v)?v.filter((x):x is string=>typeof x==='string').slice(0,12):[];}
const identity=(d:ReaderDocument)=>d.book?.id??d.id;
/** Cosmetic MRU only. Never rewrites the catalog, book sections, notes or positions. */
export function rememberHomeDocument(doc:ReaderDocument,documents:ReaderDocument[]){
 try{
   const byId=new Map(documents.map(d=>[d.id,d]));
   const next=[doc.id,...recentIds().filter(id=>{const d=byId.get(id);return d&&identity(d)!==identity(doc);})].slice(0,12);
   readerStorage.setItem(recentKey,JSON.stringify(next));
 }catch{/* reading does not depend on MRU storage */}
}
function homeDocuments(){
 try{
  const catalog=parseReaderLibrary(readerStorage.getItem(libraryKey));
  const byId=new Map(catalog.documents.map(d=>[d.id,d]));
  const result:ReaderDocument[]=[],seen=new Set<string>();
  const add=(doc:ReaderDocument|undefined)=>{
   if(!doc||seen.has(identity(doc))||(!doc.book&&!readerStorage.getItem(textKey(doc.id))?.trim()))return;
   seen.add(identity(doc));result.push(doc);
  };
  add(byId.get(catalog.active));
  for(const id of recentIds())add(byId.get(id));
  // Older versions have book positions but no MRU. Include saved positions without
  // pretending their order reflects a timestamp.
  for(const d of catalog.documents)if(d.book&&!seen.has(d.book.id)){
    const pos=read('reader-book-position-v1:'+d.book.id) as {documentId?:unknown}|null;
    const target=typeof pos?.documentId==='string'?byId.get(pos.documentId):undefined;
    if(target?.book?.id===d.book.id)add(target);
  }
  return result.slice(0,4);
 }catch{return [];}
}
export interface HomeFavorite{id:string;title:string;language:string;kind:string;ready:boolean}
interface HomeOptions{connected:boolean;count:number;enabled:number;recent:string[];favorites:HomeFavorite[];readerReady:boolean;hideReader?:boolean;read:(id?:string)=>void;dictionary:(id?:string)=>void;search:(word:string)=>void;focusSearch:()=>void}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
function button(label:string,icon:string,fn:()=>void,cls='chip'){
 const b=el('button',cls,label);b.type='button';b.dataset.uiIcon=icon;b.onclick=fn;return b;
}
function item(title:string,detail:string,icon:string,fn:()=>void,cls=''){
 const b=button('',icon,fn,'home-item '+cls);
 const copy=el('span','home-item-copy');copy.append(el('strong','',title),el('small','',detail));b.append(copy,el('span','home-arrow','›'));return b;
}
function section(title:string,action:HTMLButtonElement){
 const s=el('section','home-section'),head=el('header','home-section-head');head.append(el('h3','',title),action);s.append(head);return s;
}
export function renderHome(target:HTMLElement,o:HomeOptions){
 target.replaceChildren();
 if(o.connected){
   const head=el('header','home-intro');head.append(el('span','home-kicker',tr('Личная библиотека')),el('h2','',tr('Слова, тексты, смыслы')),el('p','',tr('Ищи слова, возвращайся к книгам и исследуй связи между понятиями.')));
   const stats=el('div','home-stats');
   for(const [label,value] of [[tr('Источники: '),o.count],[tr('Включено: '),o.enabled]] as const){
     const metric=el('span','pd-ui-label',label);metric.append(el('span','pd-value',value.toLocaleString('ru')));stats.append(metric);
   }
   head.append(stats);target.append(head);
 }
 const books=o.hideReader ? [] : homeDocuments();
 const grid=el('div','home-grid');
 const readAction=button(tr('К чтению'),'book',()=>o.read());readAction.disabled=!o.readerReady;
 const reading=section(tr('Продолжить чтение'),readAction);
 for(const d of books){
   const format=d.book?(d.book.format==='pdf'?'PDF':'EPUB'):'TXT';
   const position=d.book?(d.book.format==='pdf'?tr('Стр. ')+(d.book.pageLabel||d.book.page||d.book.number):d.book.chapter):tr('Сохранённый текст');
   const detail=[d.author,format,position].filter(Boolean).join(' · ');
   const row=item(d.book?.title??d.title,detail,'book',()=>o.read(d.id),'home-book');
   row.dataset.homeDoc=d.id;row.disabled=!o.readerReady;reading.append(row);
 }
 if(!books.length)reading.append(el('p','home-empty',tr('Открой TXT, EPUB или PDF — здесь появится продолжение чтения.')));
 if (!o.hideReader) grid.append(reading);
 if(o.connected){
   const favorites=section(tr('Избранные словари'),button(tr('Библиотека'),'library',()=>o.dictionary()));
   for(const f of o.favorites.slice(0,4)){
     const row=item(f.title,[f.language,f.kind].filter(Boolean).join(' · '),'library',()=>o.dictionary(f.id),'home-dictionary');
     row.dataset.homeSource=f.id;row.disabled=!f.ready;favorites.append(row);
   }
   if(!o.favorites.length)favorites.append(el('p','home-empty',tr('Отметь нужные источники звёздочкой в библиотеке или боковой панели.')));
   grid.append(favorites);
 }
 target.append(grid);
 if(o.connected){
   const history=section(tr('Недавний поиск'),button(tr('Найти слово'),'search',o.focusSearch));
   if(o.recent.length){
     const words=el('div','home-words');
     for(const w of o.recent.slice(0,12)){const b=button(w,'',()=>o.search(w));b.dataset.homeWord=w;words.append(b);}
     history.append(words);
   }else history.append(el('p','home-empty',tr('Введи слово в строке поиска. Диакритика и небольшие опечатки не помешают.')));
   target.append(history);
 }
}
