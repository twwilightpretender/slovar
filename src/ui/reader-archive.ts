import {tr,uiEnglish} from './locale';
import {readerStorage} from './reader-storage';
import {clockKey} from './reader-shelf-model';
import {allNotes} from './reader-research-store';
import {allBookRecords} from './reader-book-store';
import {libraryKey,parseReaderLibrary} from './reader-files';
import {withBookOperationLock} from './reader-book-journal';
import {encodeArchive,isArchiveStorageKey,isProfileViewKey,type ArchiveManifest} from './reader-archive-format';
import {readerIsEmpty,reviewReaderArchive} from './reader-archive-restore';

function localSnapshot(profile:boolean):Array<[string,string]>{
  return readerStorage.keys().filter(k=>isArchiveStorageKey(k)||profile&&isProfileViewKey(k)).sort().map(k=>[k,readerStorage.getItem(k)!]);
}
export async function createResearchArchive(profile=false){
  return withBookOperationLock(async()=>{
    const raw=readerStorage.getItem(libraryKey),storage=localSnapshot(profile);
    const library=parseReaderLibrary(raw);
    const records=await allBookRecords(),notes=await allNotes();
    const pdfRecords=records.filter(r=>r.blob!==undefined);
    if(records.some(r=>r.blob!==undefined?(r.id!=='pdf:'+r.bookId||r.text!==undefined):typeof r.text!=='string'))
      throw new Error(tr('В хранилище есть неизвестные записи. Архив не создан.'));
    const manifest:ArchiveManifest={format:'slovar-research',version:1,created:new Date().toISOString(),
      library,storage,sections:records.filter(r=>r.text!==undefined).map(r=>({id:r.id,bookId:r.bookId,text:r.text!})),
      notes:notes as unknown as Array<Record<string,unknown>>,
      pdfs:pdfRecords.map(r=>({bookId:r.bookId,size:r.blob!.size,type:r.blob!.type}))};
    const result=await encodeArchive(manifest,pdfRecords.map(r=>r.blob!));
    if(readerStorage.getItem(libraryKey)!==raw||JSON.stringify(storage)!==JSON.stringify(localSnapshot(profile))||
      JSON.stringify(notes)!==JSON.stringify(await allNotes()))
      throw new Error(tr('Данные изменились во время архивации. Остановите редактирование и повторите.'));
    return result;
  });
}

export function attachResearchArchive(settings:HTMLElement,flush:()=>boolean,report:(s:string)=>void){
  flushReader=flush;
  const heading=document.createElement('h3');heading.className='reader-menu-label';heading.textContent=tr('Личный исследовательский архив');
  const help=document.createElement('p');help.className='pd-ui-label';help.textContent=tr('Архив содержит тексты, оригиналы PDF и все заметки, включая заметки удалённых книг. Это личные данные без шифрования. Храните файл в безопасном месте. Закройте другие вкладки и сохраните правки перед выгрузкой. Словари, кэши и облачные ключи не включаются.');
  const limits=document.createElement('p');limits.className='pd-ui-label';limits.textContent=say(
    'В архив до 1 ГиБ входят позиции, отметки о прочтении и история времени чтения, если они сохранены. Восстановление возможно только в пустой читалке. Карточки и прогресс занятий перенесите отдельно.',
    'One file up to 1 GiB, including saved positions, finished marks and reading time where available. Restore requires an empty reader. Transfer flashcards and study progress separately.');
  const bar=document.createElement('div');bar.className='reader-tools';
  const button=(label:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:label});
  const save=button(tr('Скачать архив')),preview=button(say('Проверить и восстановить…','Check and restore…'));
  save.id='reader-archive-export';preview.id='reader-archive-preview';
  const status=document.createElement('p');status.setAttribute('role','status');
  save.onclick=async()=>{
    if(!flush())return;
    save.disabled=true;
    try{
      const blob=await createResearchArchive(),url=URL.createObjectURL(blob);
      const a=Object.assign(document.createElement('a'),{href:url,download:'slovar-research-'+new Date().toISOString().slice(0,10)+'.slovar-archive'});
      a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);status.textContent=tr('Архив подготовлен. Проверьте сохранённый файл кнопкой «Проверить архив».');
    }catch(e){report(tr('Не удалось создать архив: ')+String(e));}finally{save.disabled=false;}
  };
  preview.onclick=chooseReaderArchive;
  bar.append(save,preview);settings.append(heading,help,limits,bar,status);
}

const say=(ru:string,en:string)=>uiEnglish()?en:ru;
let flushReader:(()=>boolean)|undefined;
export function archiveCounts(m:ArchiveManifest){
  const marks=m.storage.filter(([k])=>/^reader-(?:known|skip)-v1:/.test(k))
    .reduce((n,[,raw])=>n+JSON.parse(raw).length,0);
  const books=new Set(m.library.documents.filter(d=>d.book).map(d=>d.book!.id)).size;
  const texts=m.library.documents.filter(d=>!d.book&&(d.id!=='legacy'||m.storage.some(([k,v])=>k==='reader-text-v1'&&!!v))).length;
  const history=m.storage.find(([k])=>k===clockKey);
  const days=history?new Set(JSON.parse(history[1]).map(([date]:[string])=>date)).size:0;
  return {books,texts,notes:m.notes.length,marks,days};
}
function summary(m:ArchiveManifest){
  const {books,texts,marks,days}=archiveCounts(m);
  return [
    [say('Книги','Books'),books],[say('Разделы','Sections'),m.sections.length],
    [say('Оригиналы PDF','Original PDFs'),m.pdfs.length],[say('Тексты','Texts'),texts],
    [say('Заметки','Notes'),m.notes.length],[say('Отметки слов','Word choices'),marks],
    [say('Дней чтения','Reading days'),days]
  ] as const;
}

// A separate top-layer dialog can also be opened above the desktop welcome
// screen, before the reader panel has ever been shown.
export function chooseReaderArchive(){
  if(document.getElementById('reader-archive-dialog'))return;
  const input=Object.assign(document.createElement('input'),{type:'file',accept:'.slovar-archive'});
  input.onchange=()=>{
    const file=input.files?.[0];
    if(file)void previewReaderArchive(file);
  };
  input.click();
}
async function previewReaderArchive(file:File){
  const dialog=document.createElement('dialog');
  dialog.className='reader-book-dialog';dialog.id='reader-archive-dialog';
  const heading=document.createElement('h3'),head=document.createElement('header');
  heading.id='reader-archive-title';heading.textContent=say('Перенос библиотеки','Library transfer');
  dialog.setAttribute('aria-labelledby',heading.id);head.append(heading);
  const name=document.createElement('p');name.textContent=file.name;name.style.overflowWrap='anywhere';
  const details=document.createElement('ul'),status=document.createElement('p');
  status.id='reader-archive-status';status.setAttribute('role','status');
  const bar=document.createElement('div');bar.className='reader-tools';
  const close=Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:tr('Закрыть')});
  const restore=Object.assign(document.createElement('button'),{type:'button',className:'btn',id:'reader-archive-restore',
    textContent:say('Восстановить и перезапустить','Restore and restart'),disabled:true});
  close.id='reader-archive-cancel';close.onclick=()=>dialog.close();
  bar.append(close,restore);dialog.append(head,name,details,status,bar);document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  dialog.oncancel=e=>{if(close.disabled)e.preventDefault();};
  dialog.showModal();
  status.textContent=say('Проверяем архив…','Checking archive…');
  try{
    const review=await reviewReaderArchive(file,(i,total)=>{
      status.textContent=say('Проверяем оригиналы PDF','Checking original PDFs')+' '+i+' / '+total;
    },()=>!dialog.open);
    if(!dialog.open)return;
    const counts=summary(review.manifest);
    for(const [label,count] of counts){
      const row=document.createElement('li');row.textContent=label+' — '+count;details.append(row);
    }
    if(!counts.some(([,n])=>n)){
      status.textContent=say('В архиве нет данных для переноса.','There is nothing to transfer.');return;
    }
    if(!await readerIsEmpty()){
      status.textContent=say('Архив проверен. В читалке уже есть данные. Для восстановления нужен пустой профиль. Ничего не изменено.',
        'Archive checked. This reader already contains data. Restore requires an empty profile. Nothing changed.');
      return;
    }
    status.textContent=say('Архив проверен. Откроем книги, заметки и позиции чтения в новом профиле. Карточки и прогресс переносятся отдельно.',
      'Archive checked. Books, notes and reading positions will open in a new profile. Transfer flashcards and progress separately.');
    restore.disabled=false;
    restore.onclick=async()=>{
      if(!flushReader?.()){
        status.textContent=say('Дождитесь загрузки читалки и сохранения правок.','Wait for the reader to load and save changes.');return;
      }
      close.disabled=restore.disabled=true;
      status.textContent=say('Восстанавливаем библиотеку…','Restoring library…');
      try{
        await review.restore();
        status.textContent=say('Готово. Перезапускаем…','Restored. Restarting…');
        location.reload();
      }catch(error){
        close.disabled=false;
        status.textContent=error instanceof DOMException&&error.name==='QuotaExceededError'
          ?say('Недостаточно места для архива. Текущая библиотека сохранена.','Not enough space. Your existing library is safe.')
          :say('Восстановление остановлено. ','Restore stopped. ')+String(error);
      }
    };
  }catch(error){
    status.textContent=say('Архив не принят. ','Archive rejected. ')+String(error);
  }
}
