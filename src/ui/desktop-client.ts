import {folderEntries,readBook} from '../storage/desktop-files';
import type {Entry} from '../storage/folder';
import {installDesktopWelcome} from './desktop-welcome';
import {uiEnglish} from './locale';

interface Actions {
  ingest:(entries:Entry[],label:string)=>Promise<void>;
  noFolder:()=>void;
  openFile:(file:File)=>Promise<void>;
  startDeck?: (deck:string)=>void;
}
export function desktopClient(actions:Actions){
  const api=window.platinumDesktop!;
  const say=(ru:string,en:string)=>uiEnglish()?en:ru;
  const launcher=document.querySelector<HTMLDialogElement>('#pd-launcher');
  const welcome=actions.startDeck?installDesktopWelcome({openFolder:pick,startDeck:actions.startDeck}):undefined;
  const leave=()=>{
    welcome?.close();
    for(const id of ['settings','pd-card-workspace','library-dialog']){
      document.querySelector<HTMLDialogElement>('#'+id+'[open]')?.close();
    }
    launcher?.close();
  };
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
  function failed(error:unknown){alert(error instanceof Error?error.message:String(error));}
  async function pick(resume=false){
    const folder=await (resume?api.resumeFolder():api.openFolder());
    if(!folder){if(resume)actions.noFolder();return;}
    if(!resume)leave();
    await actions.ingest(folderEntries(folder),folder.name);
    if(folder.skipped)alert(say('Пропущено недоступных файлов или папок','Skipped inaccessible files or folders')+' — '+folder.skipped);
  }
  let pending=Promise.resolve();
  function enqueue(action:()=>Promise<void>){pending=pending.then(action).catch(failed);}
  function open(file:File){
    if(file.size>100*1024*1024)throw Error(say('Выберите книгу до 100 МиБ.','Choose a book up to 100 MiB.'));
    leave();
    return actions.openFile(file);
  }
  async function init(){
    await pick(true).catch(error=>{actions.noFolder();failed(error);});
    const count=await api.listen(action=>enqueue(async()=>{
      await finishEdits();
      if(action==='welcome')return welcome?.open();
      if(action==='folder')return pick();
      if(action==='forget'){
        if(await api.forgetFolder())location.reload();
        return;
      }
      const book=await (action==='import'?api.nextBook():api.openBook());
      if(book)await open(await readBook(book));
    }));
    if(!count)welcome?.firstRun();
  }
  return {init,pick:()=>enqueue(()=>pick()),drop:(file:File)=>enqueue(async()=>{await finishEdits();await open(file);}),leave};
}
