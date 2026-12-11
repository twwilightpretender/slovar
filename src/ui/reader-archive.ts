import {tr} from './locale';
import {readerStorage} from './reader-storage';
import {allNotes} from './reader-research-store';
import {allBookRecords} from './reader-book-store';
import {libraryKey,parseReaderLibrary} from './reader-files';
import {withBookOperationLock} from './reader-book-journal';
import {decodeArchive,encodeArchive,isArchiveStorageKey,type ArchiveManifest} from './reader-archive-format';

function localSnapshot():Array<[string,string]>{
  return readerStorage.keys().filter(isArchiveStorageKey).sort().map(k=>[k,readerStorage.getItem(k)!]);
}
export async function createResearchArchive(){
  return withBookOperationLock(async()=>{
    const raw=readerStorage.getItem(libraryKey),storage=localSnapshot();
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
    if(readerStorage.getItem(libraryKey)!==raw||JSON.stringify(storage)!==JSON.stringify(localSnapshot())||
      JSON.stringify(notes)!==JSON.stringify(await allNotes()))
      throw new Error(tr('Данные изменились во время архивации. Остановите редактирование и повторите.'));
    return result;
  });
}

export function attachResearchArchive(settings:HTMLElement,flush:()=>boolean,report:(s:string)=>void){
  const heading=document.createElement('h3');heading.className='reader-menu-label';heading.textContent=tr('Личный исследовательский архив');
  const help=document.createElement('p');help.className='pd-ui-label';help.textContent=tr('Архив содержит тексты, оригиналы PDF и все заметки, включая заметки удалённых книг. Это личные данные без шифрования. Храните файл в безопасном месте. Закройте другие вкладки и сохраните правки перед выгрузкой. Словари, кэши и облачные ключи не включаются.');
  const limits=document.createElement('p');limits.className='pd-ui-label';limits.textContent=tr('Версия 1: до 1 ГиБ, манифест до 64 МиБ, до 20 000 записей каждого типа, текст записи до 16 Ми символов. Пока доступны выгрузка и структурная проверка архива; восстановление ещё не реализовано. Проверка файла ничего не меняет.');
  const bar=document.createElement('div');bar.className='reader-tools';
  const button=(label:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:label});
  const save=button(tr('Скачать архив')),preview=button(tr('Проверить архив'));
  save.id='reader-archive-export';preview.id='reader-archive-preview';
  const input=Object.assign(document.createElement('input'),{type:'file',accept:'.slovar-archive',hidden:true});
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
  preview.onclick=()=>input.click();
  input.onchange=async()=>{
    const file=input.files?.[0];input.value='';if(!file)return;
    preview.disabled=true;
    try{
      const {manifest:m}=await decodeArchive(file);
      status.textContent=tr('Архив v1 проверен: документов — ')+m.library.documents.length+tr(', разделов — ')+m.sections.length+tr(', оригиналов PDF — ')+m.pdfs.length+tr(', заметок — ')+m.notes.length+tr('. Исходные ID и привязки сохранены. Текущие данные не изменены. Это проверка структуры, не восстановление.');
    }catch(e){status.textContent=tr('Архив отклонён: ')+String(e);}finally{preview.disabled=false;}
  };
  bar.append(save,preview,input);settings.append(heading,help,limits,bar,status);
}
