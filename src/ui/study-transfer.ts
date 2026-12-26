import {archiveLimit,exportStudy,planStudyImport,StudyConflict} from '../core/study-storage';
import {localDay} from '../core/flashcards';

export function studyTransfer(english:boolean,onRestore:()=>void,importOnly=false){
 const say=(ru:string,en:string)=>english?en:ru;
 const section=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent=say('Перенос карточек и прогресса','Move cards and progress');
 const help=document.createElement('p');
 help.textContent=say('Копия содержит слова, ответы, ссылки на словари и интервалы повторений. Храните её в безопасном месте. Книги и словари в неё не входят.',
  'The copy includes words, answers, dictionary references and review schedules. Keep this file private. Books and dictionaries are separate.');
 const status=document.createElement('p');status.setAttribute('role','status');
 const button=(ru:string,en:string)=>{
  const b=document.createElement('button');b.type='button';b.textContent=say(ru,en);return b;
 };
 const save=button('Скачать копию','Download a copy'),read=button('Открыть файл','Open a file');
 const confirm=button('Добавить новые','Add missing cards');
 const cancel=button('Отмена','Cancel');
 const choose=document.createElement('input');choose.type='file';choose.accept='.json,application/json';choose.hidden=true;
 const actions=document.createElement('div'),preview=document.createElement('div');
 if(importOnly){
  section.open=true;
  help.textContent=say('Выберите JSON с сайта. Добавятся только отсутствующие карточки. Текущие оценки сохранятся.',
   'Choose the website’s JSON backup. Only missing cards will be added. Existing reviews are preserved.');
  read.textContent=say('Выбрать JSON','Choose JSON');
 }else actions.append(save);
 actions.append(read,choose);preview.append(confirm,cancel);preview.hidden=true;
 section.append(summary,help,actions,status,preview);
 let revision=0;
 const reset=()=>{
  revision++;preview.hidden=true;confirm.onclick=null;status.textContent='';choose.value='';
 };
 cancel.onclick=()=>{reset();read.focus();};
 save.onclick=()=>{
  reset();
  try{
   const data=exportStudy(localStorage);
   const link=document.createElement('a');
   const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
   link.download='Platinum-study-'+localDay()+'.json';link.href=url;
   link.click();setTimeout(()=>URL.revokeObjectURL(url),30_000);
  }catch{status.textContent=say('Не удалось прочитать все карточки.','Could not read all cards.');}
 };
 read.onclick=()=>{reset();choose.click();};
 choose.onchange=async()=>{
  const file=choose.files?.[0],ticket=++revision;
  if(!file)return;
  if(file.size>archiveLimit){status.textContent=say('Размер файла превышает 16 МиБ.','File exceeds 16 MiB.');return;}
  try{
   const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
   if(ticket!==revision||!section.isConnected)return;
   const plan=planStudyImport(localStorage,raw);
   status.textContent=say('Новых карточек — ','New cards · ')+plan.added+
    say('. Уже есть — ','. Already here · ')+plan.skipped+
    say('. Текущие записи сохранятся.','. Existing records will be kept.');
   if(!plan.added)return;
   preview.hidden=false;
   confirm.onclick=()=>{
    if(ticket!==revision)return;
    reset();read.focus();
    try{plan.apply();}
    catch(error){
     status.textContent=error instanceof StudyConflict?
      say('Данные изменились. Откройте файл ещё раз.','Local data changed. Reopen the file.'):
      say('Не удалось добавить карточки. Проверьте свободное место.','Could not add cards. Check available storage.');
     return;
    }
    status.textContent=say('Добавлено карточек — ','Cards added · ')+plan.added;
    window.dispatchEvent(new Event('pd-study-restored'));
    onRestore();
   };
   confirm.focus();
  }catch{
   if(ticket===revision)status.textContent=say('Не удалось прочитать копию. Проверьте формат, версию и общий размер коллекции.',
    'Could not read the backup. Check the format, version and total collection size.');
  }
 };
 return section;
}
