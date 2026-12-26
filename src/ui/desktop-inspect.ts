import {grouped,normalized,repeatedCards,repeatedDictionaries,textKey as digest} from '../core/content-duplicates';
import {manualLanguage} from '../core/flashcards';
import {readStudy,planStudyImport} from '../core/study-storage';
import type {Source} from '../core/protocol';
import {label as t} from './reader-appearance';
import {allNotes,anchorMatches,type ReaderNote} from './reader-research-store';
import {readBookSection,readPdfOriginal} from './reader-book-store';
import {libraryKey,parseReaderLibrary,textKey,type ReaderDocument} from './reader-files';
import {readerStorage} from './reader-storage';

type Findings={title:string;items:string[];kind:'books'|'cards'|'dictionaries'|'warning'};
type Report={books:number;cards:number;dictionaries:number;notes:number;backups:number|null;findings:Findings[];full:boolean};
interface Actions{
  reader:()=>Promise<unknown>;
  dictionaries:()=>Source[];
  language:(id:string)=>string;
}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
  return Object.assign(document.createElement(tag),{textContent:text,className:cls});
}
function pause(){return new Promise<void>(r=>setTimeout(r,0));}
function bucket<T>(entries:T[],key:(item:T)=>string){
  const groups=new Map<string,T[]>();
  for(const entry of entries){
    const id=key(entry);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(entry);
  }
  return groups;
}
type Cache={
  sections:Map<string,{hash:string;hasText:boolean}>;
  dictionaries?:Awaited<ReturnType<typeof repeatedDictionaries>>;
};
async function inspect(actions:Actions,cache:Cache,full:boolean,check:()=>void,progress:(text:string)=>void){
  const report:Report={books:0,notes:0,cards:0,dictionaries:0,backups:null,findings:[],full};
  const add=(kind:Findings['kind'],title:string,items:string[])=>report.findings.push({kind,title,items});
  const warn=(message:string,...items:string[])=>add('warning',message,items);
  const reader=await actions.reader();
  check();
  progress(t('Карточки и история повторений','Cards and review history'));
  try{
    const cards=readStudy(localStorage);
    report.cards=cards.length;
    if(full){
      // Validate the same schema the restore flow uses, without applying it.
      const raw=JSON.stringify({format:'platinum-study',version:1,createdAt:Date.now(),cards});
      planStudyImport(localStorage,raw);
    }
    const codes=new Map<string,string>();
    const sets=repeatedCards(cards,card=>{
      const id=card.sourceId;
      if(!codes.has(id))codes.set(id,manualLanguage(id)??actions.language(id)??'other');
      return codes.get(id)!;
    });
    for(const cards of sets){
      const first=cards[0];
      add('cards',first.front+' · '+first.back.slice(0,90),cards.map(c=>c.deck+' · '+t('Повторений ','Reviews ')+c.reviews));
    }
  }catch{warn(t('Не удалось проверить сохранённые карточки.','Saved cards could not be verified.'));}
  if(full)try{
    const copies=await window.platinumDesktop!.checkBackups();
    if(!copies)throw Error();
    report.backups=copies.valid;
    if(copies.invalid)warn(t('Копий с ошибкой чтения или контрольной суммы','Backup read or checksum errors')+' · '+copies.invalid,
      t('Файлы сохранены. Создайте свежую копию в меню «Данные».','Files retained. Make a new backup from the Data menu.'));
  }catch{warn(t('Папка резервных копий недоступна.','Backup folder unavailable.'));}
  await pause();check();
  const books:{name:string;digest:string}[]=[];
  try{
    if(!reader)throw Error('Reader unavailable');
    const before=readerStorage.getItem(libraryKey);
    const library=parseReaderLibrary(before);
    const titles=bucket(library.documents,d=>d.book?.id??d.id);
    const index=new Set(library.documents.map(d=>d.id));
    for(const key of cache.sections.keys())if(!index.has(key))cache.sections.delete(key);
    const notes=full?await allNotes():[];
    report.notes=notes.length;
    const unlinked=notes.filter(n=>!index.has(n.documentId));
    if(unlinked.length)warn(t('Заметки без книги в библиотеке','Notes without a book in the library')+' · '+unlinked.length,
      t('Возможно, исходная книга была удалена. Заметки можно экспортировать.','The source may have been removed. Notes can still be exported.'));
    const perDoc=bucket(notes,n=>n.documentId);
    let at=0,stamp=performance.now();
    for(const [id,docs] of titles){
      check();
      progress(t('Книги','Books')+' · '+(++at)+' / '+titles.size);
      const doc=docs[0],book=doc.book,title=book?.title??doc.title;
      docs.sort((a,b)=>(a.book?.number??0)-(b.book?.number??0));
      if(book&&(docs.length!==book.total||docs.some((d,i)=>d.book?.number!==i+1||d.book?.total!==book.total))){
        warn(t('Нарушена нумерация разделов','Missing or out-of-order sections'),title);continue;
      }
      if(full&&book?.format==='pdf'){
        try{
          const pdf=await readPdfOriginal(id);
          if(!pdf||!pdf.size)warn(t('Оригинал PDF не найден','Missing original PDF'),title);
        }catch{warn(t('Оригинал PDF недоступен','PDF unavailable'),title);}
      }
      let failed=false,hasText=false,orphaned=0;
      const parts:string[]=[];
      for(const d of docs){
        check();
        try{
          // Section UUIDs identify immutable imports. Re-read editable TXT
          // and always bypass the session cache on an explicit full check.
          let entry=d.book&&!full?cache.sections.get(d.id):undefined;
          if(!entry){
            const text=await readText(d);
            const fragment=normalized(text);
            entry={hash:await digest(fragment),hasText:!!fragment};
            if(d.book)cache.sections.set(d.id,entry);
            if(full)orphaned+=mismatched(text,perDoc.get(d.id)??[]);
          }
          if(entry.hasText)hasText=true;
          parts.push(entry.hash);
          if(performance.now()-stamp>26){await pause();stamp=performance.now();}
        }catch{
          failed=true;
          warn(t('Раздел недоступен','Section unavailable'),title,d.book?.chapter??d.title);
        }
      }
      if(orphaned)warn(t('Положение цитат изменилось','Quotation positions have changed')+' · '+orphaned,title);
      if(!book&&!hasText&&id==='legacy'&&!failed)continue;
      report.books++;
      if(!failed&&hasText)books.push({name:title,digest:await digest(parts.join('/'))});
    }
    if(readerStorage.getItem(libraryKey)!==before)throw Error('Library changed');
    for(const members of grouped(books,b=>b.digest))
      add('books',t('Совпадает текст разделов','Identical section text'),members.map(m=>m.name));
  }catch{
    check();
    warn(t('Библиотека изменилась или недоступна. Повторите проверку.','Library changed or unavailable. Please try again.'));
  }
  check();
  progress(t('Сравнение файлов словарей','Comparing dictionary files'));
  const dictionaries=actions.dictionaries();
  report.dictionaries=dictionaries.length;
  const {results,unreadable}=(!full&&cache.dictionaries)||await repeatedDictionaries(dictionaries,full,check);
  check();
  cache.dictionaries=unreadable.length?undefined:{results,unreadable};
  if(unreadable.length)warn(t('Файлы изменились или недоступны','Changed or unavailable files'),...unreadable);
  for(const {sampled,paths} of results){
    add('dictionaries',sampled?t('Совпали фрагменты. Запустите полную проверку.','Matching samples. Run a full check.'):
      t('Совпадают основные файлы и тома','Matching dictionary files and volumes'),paths);
  }
  check();
  return report;
}
function readText(doc:ReaderDocument){
  if(doc.book)return readBookSection(doc.id,doc.book.id);
  return readerStorage.getItem(textKey(doc.id))??'';
}
function mismatched(text:string,notes:ReaderNote[]){
  return notes.filter(n=>n.quote&&!anchorMatches(text,n)).length;
}

export function inspector(dialog:HTMLDialogElement,actions:Actions){
  const entry=el('button',t('Проверить','Check'),'chip');entry.type='button';entry.id='desktop-check-data';
  const group=el('div','','srow'),hint=el('small',t('Фоновая проверка после изменений','Scans after changes'));
  const title=el('span',t('Повторы и целостность данных','Duplicates and data integrity'));
  entry.setAttribute('aria-label',t('Проверить повторы и целостность данных','Check for duplicates and data integrity'));
  entry.setAttribute('aria-describedby',hint.id='desktop-check-data-hint');
  entry.setAttribute('aria-haspopup','dialog');
  title.append(hint);group.append(title,entry);
  document.getElementById('desktop-data')?.append(group);
  const body=el('div','','pt-body'),status=el('p','','pt-feedback'),list=el('div','','pt-findings');
  const controls=el('div','','pt-buttons');
  const full=el('button',t('Полная проверка','Full check'),'pt-primary'),cancel=el('button',t('Остановить','Stop'));
  full.id='audit-full';cancel.id='audit-cancel';cancel.hidden=true;
  const tip=el('p',t('Данные остаются на устройстве. Проверка ничего не удаляет. Для карточек сравниваем язык и обе стороны, для книг — текст разделов без различий в пробелах. Сравниваем только подключённые словари. Оформление и изображения PDF могут различаться.',
    'Your data stays on this device. Nothing is deleted. Cards match by language and both sides. Books match by section text with spaces normalized. Only loaded dictionaries are compared. Styling and PDF images may differ.'));
  const explain=el('p',t('Полная проверка сравнит целиком словари с совпавшими размерами, проверит связи цитат, наличие оригиналов PDF и контрольные суммы копий. Для больших файлов понадобится время.',
    'A full check reads same-sized dictionary files, verifies quotation positions, checks for original PDFs and validates backup checksums. Large files can take a while.'));
  status.setAttribute('role','status');
  const metrics=el('div','','pt-metrics');
  controls.append(full,cancel);body.append(tip,metrics,controls,status,list,explain);dialog.append(body);
  const cache:Cache={sections:new Map()};
  let generation=0,timer=0,scanning=false,last:Report|undefined,dirty=true;
  function show(report:Report){
    const {books,cards,dictionaries,backups,notes,findings}=report;
    metrics.replaceChildren();
    const counts:[string,number][]=[[t('Книги','Books'),books],[t('Карточки','Cards'),cards],[t('Словари','Dictionaries'),dictionaries]];
    if(report.full){
      counts.push([t('Заметки','Notes'),notes]);
      if(backups!==null)counts.push([t('Целые копии','Intact backups'),backups]);
    }
    for(const [label,n] of counts){
      const stat=el('div');stat.append(el('strong',n.toLocaleString()),el('small',label));metrics.append(stat);
    }
    const warnings=findings.filter(f=>f.kind==='warning').length;
    const message=findings.length?t('Групп совпадений','Match groups')+' · '+(findings.length-warnings)+
      (warnings?'   /   '+t('Предупреждений','Warnings')+' · '+warnings:''):
      t('Совпадений и ошибок не обнаружено','No matches or errors found');
    hint.textContent=message;
    status.textContent=(report.full?t('Полная проверка','Full check'):t('Быстрая проверка','Quick check'))+' · '+message;
    list.replaceChildren();
    for(const [kind,name] of [['warning',t('Нужна проверка','Check these items')],['books',t('Книги','Books')],
      ['cards',t('Карточки','Cards')],['dictionaries',t('Словари','Dictionaries')]]){
      const found=findings.filter(f=>f.kind===kind);
      if(!found.length)continue;
      const details=el('details');details.dataset.kind=kind;details.open=kind==='warning'||found.length<4;
      details.append(el('summary',name+' · '+found.length));
      let at=0;
      const more=el('button',t('Ещё','Show more'));
      function render(){
        more.remove();
        for(const row of found.slice(at,at+50)){
          const div=el('div','','pt-match');
          div.append(el('strong',row.title),el('p',row.items.join('   /   ')));details.append(div);
        }
        at+=50;if(at<found.length)details.append(more);
      }
      more.onclick=render;render();list.append(details);
    }
  }
  function stop(){
    ++generation;scanning=false;cancel.hidden=true;full.disabled=false;
  }
  async function run(deep:boolean){
    clearTimeout(timer);
    const current=++generation;
    const check=()=>{if(current!==generation)throw Error('Cancelled');};
    full.disabled=true;cancel.hidden=false;scanning=true;dirty=false;
    list.replaceChildren();
    try{
      const data=await inspect(actions,cache,deep,check,text=>{if(generation===current)status.textContent=text;});
      check();last=data;show(data);
    }catch{
      if(current===generation){last=undefined;status.textContent=t('Проверка прервалась. Попробуйте ещё раз.','Check interrupted. Try again.');}
    }finally{
      if(generation===current){stop();if(dirty&&!(deep&&dialog.open))schedule();}
    }
  }
  function schedule(){
    dirty=true;clearTimeout(timer);
    if(scanning)return;
    timer=window.setTimeout(()=>void run(false),2000);
  }
  function open(){
    if(!dialog.open)dialog.showModal();
    if(scanning)return;
    if(!last||dirty)void run(false);else show(last);
  }
  cancel.onclick=()=>{stop();dirty=true;status.textContent=t('Проверка остановлена.','Check stopped.');};
  full.onclick=()=>void run(true);
  entry.onclick=open;
  dialog.addEventListener('close',()=>{if(dirty)schedule();});
  window.addEventListener('library-source-changed',()=>{
    cache.dictionaries=undefined;
    if(scanning)stop();
    schedule();
  });
  for(const name of ['reader-home-changed','platinum-study-saved'])window.addEventListener(name,schedule);
  schedule();
  return {open};
}
