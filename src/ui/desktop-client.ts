import type {DesktopLookup} from './desktop-find';
import {desktopData} from './desktop-data';
import {folderEntries,readBook} from '../storage/desktop-files';
import type {Entry} from '../storage/folder';
import {installDesktopWelcome} from './desktop-welcome';
import {tr,uiEnglish} from './locale';

import type {Source} from '../core/protocol';
import type {attachReader} from './reader';
type Reader=Awaited<ReturnType<typeof attachReader>>;
interface Actions {
  reader:()=>Promise<Reader|undefined>;
  dictionaries:()=>Source[];
  lookup:DesktopLookup;
  reviewOne?:(id:string)=>void;
  language:(id:string)=>string;
  ingest:(entries:Entry[],label:string)=>Promise<void>;
  noFolder:()=>void;
  restore:()=>void;
  openFile:(file:File)=>Promise<void>;
  visit:(id:string,offset:number,quote:string)=>Promise<boolean>;
  startDeck?: (deck:string)=>void;
}
export function desktopClient(actions:Actions){
  const api=window.platinumDesktop!;
  const say=(ru:string,en:string)=>uiEnglish()?en:ru;
  window.addEventListener('error',()=>api.fault?.('ui'));
  window.addEventListener('unhandledrejection',()=>api.fault?.('ui'));
  const bookError=document.getElementById('reader-error');
  if(bookError)new MutationObserver(()=>{
    if(!bookError.hidden&&bookError.textContent)api.fault?.('book');
  }).observe(bookError,{attributes:true,attributeFilter:['hidden'],childList:true});
  function recovery(safe:boolean){
    const box=document.createElement('div');
    box.id='desktop-recovery';
    box.setAttribute('role','status');
    box.style.cssText='position:fixed;inset:auto 12px 12px auto;max-width:min(440px,90vw);border:1px solid #ca9756;border-radius:12px;padding:14px;background:#282331;color:#fff4db;z-index:99999;box-shadow:0 6px 25px #0005;font:15px/1.5 system-ui';
    box.textContent=safe?say('Прошлый запуск прервался. Словари можно подключить снова через «Файл → Обновить список словарей».',
      'Startup was interrupted. Use File → Refresh dictionaries to retry.'):
      say('Предыдущий сеанс прервался. В читалке доступны сохранённые вкладки.','The session was interrupted. Saved tabs are available in the reader.');
    const close=document.createElement('button');
    close.textContent=say('Понятно','Dismiss');close.className='chip';close.style.marginInlineStart='12px';
    close.onclick=()=>box.remove();box.append(close);
    document.getElementById('desktop-recovery')?.remove();
    document.body.append(box);
    if(!safe)setTimeout(()=>box.remove(),8500);
  }
  const launcher=document.querySelector<HTMLDialogElement>('#pd-launcher');
  const welcome=actions.startDeck?installDesktopWelcome({openFolder:()=>pick(),starter:()=>pick('starter'),startDeck:actions.startDeck}):undefined;
  const leave=()=>{
    welcome?.close();
    for(const id of ['settings','pd-card-workspace','library-dialog']){
      document.querySelector<HTMLDialogElement>('#'+id+'[open]')?.close();
    }
    launcher?.close();
  };
  const extras=import('./desktop-library').then(({libraryTools})=>libraryTools({...actions,leave}));
  const tools=import('./reading-desk').then(({readingDesk})=>readingDesk(async(id,offset,quote)=>{
    leave();
    return actions.visit(id,offset,quote);
  }));
  // Do not discard an unfinished note, card edit or archive operation when
  // Finder or Explorer sends an open-file event. Finish it before importing.
  async function finishEdits(){
    for(;;){
      const dialog=document.querySelector<HTMLDialogElement>(
        'dialog[open]:not(#desktop-welcome,#pd-launcher,#settings,#pd-card-workspace,#library-dialog)');
      if(!dialog)return;
      await new Promise<void>(resolve=>dialog.addEventListener('close',()=>resolve(),{once:true}));
    }
  }
  function failed(error:unknown){alert(error instanceof Error?tr(error.message):String(error));}
  const data=desktopData(()=>enqueue(()=>pick('refresh')),()=>enqueue(()=>pick('starter')));
  async function pick(mode:'open'|'resume'|'starter'|'refresh'='open'){
    const folder=await (mode==='starter'?api.starter():mode==='open'?api.openFolder():api.resumeFolder());
    if(!folder){if(mode==='resume')actions.noFolder();return;}
    if(mode==='open'||mode==='starter')leave();
    data.changed(false);data.connected(!!folder.starter);
    await actions.ingest(folderEntries(folder),folder.name);
    if((mode==='resume'||mode==='refresh')&&data.restore())actions.restore();
    if(folder.skipped)alert(say('Пропущено недоступных файлов или папок','Skipped inaccessible files or folders')+' — '+folder.skipped);
  }
  let pending=Promise.resolve();
  function enqueue(action:()=>Promise<void>){
    pending=pending.then(action).catch(failed);
    return pending;
  }
  function open(file:File){
    if(file.size>100*1024*1024)throw Error(say('Выберите книгу до 100 МиБ.','Choose a book up to 100 MiB.'));
    leave();
    return actions.openFile(file);
  }
  async function init(){
    await pick('resume').catch(error=>{actions.noFolder();failed(error);});
    const count=await api.listen(action=>enqueue(async()=>{
      if(action==='locked'||action==='discover'||action==='everywhere'||action==='customize'||action==='continueBook'||action==='obsidian'||action==='inspect'||action==='editions'||action==='shelves'||action==='readingStats'){
        await finishEdits();
        return (await extras)[action]();
      }
      if(action==='concordance'||action==='voice')return (await tools)[action]();
      if(action==='safe'||action==='recovered')return recovery(action==='safe');
      if(action==='updated')return data.status();
      if(action==='changed')return data.changed(true);
      if(action==='backup')return data.save();
      if(action==='backups')return data.open();
      await finishEdits();
      if(action==='starter'||action==='refresh')return pick(action);
      if(action==='welcome')return welcome?.open();
      if(action==='folder')return pick();
      if(action==='forget'){
        if(await api.forgetFolder())location.reload();
        return;
      }
      const book=await (action==='import'?api.nextBook():api.openBook());
      if(book)await open(await readBook(book));
    }));
    if(!count){
      welcome?.firstRun();
      if(launcher?.open&&!document.querySelector('#desktop-welcome[open],#desktop-recovery'))await (await extras).start();
    }
  }
  const openQuick=(open:()=>Promise<void>)=>enqueue(async()=>{await finishEdits();leave();await open();});
  return {init,openQuick,pick:()=>enqueue(()=>pick()),starter:()=>enqueue(()=>pick('starter')),drop:(file:File)=>enqueue(async()=>{await finishEdits();await open(file);}),leave};
}
