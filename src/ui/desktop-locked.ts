import {label as t} from './reader-appearance';
import {inspectCopy,makeCopy} from './desktop-profile';
import {protect,unlock} from '../core/locked-backup';
import {type planStudyImport,StudyConflict} from '../core/study-storage';
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
  return Object.assign(document.createElement(tag),{textContent:text,className:cls});
}
function download(file:Blob,suffix:string){
  const a=el('a');
  a.href=URL.createObjectURL(file);
  a.download='Platinum-'+new Date().toISOString().replaceAll(':','-')+suffix;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
export function lockedCopies(box:HTMLDialogElement,flush:()=>Promise<boolean>){
  const body=el('form','','pt-body'),mode=el('select'),help=el('p','','pj-caption');
  mode.id='lock-mode';
  mode.setAttribute('aria-label',t('Действие','Action'));
  mode.add(new Option(t('Весь учебный профиль','Full learning profile'),'profile'));
  mode.add(new Option(t('Защитить карточки и прогресс','Protect cards and progress'),'study'));
  mode.add(new Option(t('Защитить книги и заметки','Protect books and notes'),'reader'));
  mode.add(new Option(t('Открыть или восстановить копию','Open or restore a backup'),'open'));
  const file=el('input');file.id='lock-file';file.type='file';file.accept='.pdbak';
  // The native file input and validation bubbles use the system language.
  body.noValidate=true;
  file.hidden=true;
  const chooser=el('div'),pick=el('button',t('Выбрать файл .pdbak','Choose .pdbak file')),filename=el('span');
  chooser.id='lock-chooser';pick.type='button';pick.id='lock-choose';
  filename.id='lock-filename';filename.setAttribute('role','status');
  pick.setAttribute('aria-describedby',filename.id);
  pick.onclick=()=>file.click();
  chooser.append(pick,filename,file);
  const pass=el('input'),repeat=el('input');
  pass.id='lock-password';repeat.id='lock-repeat';
  pass.placeholder=t('Пароль от 12 символов','Password, 12+ characters');
  repeat.placeholder=t('Повторите пароль','Confirm password');
  for(const field of [pass,repeat]){
    field.type='password';field.autocomplete='new-password';field.maxLength=512;field.minLength=12;
    field.setAttribute('aria-label',field.placeholder);
  }
  const go=el('button','','pt-primary'),status=el('p','','pt-feedback'),progress=el('progress');
  status.setAttribute('role','status');status.tabIndex=-1;
  function showResult(){
    // The form was inert during verification. Read the result before offering
    // any restore action, including when a short window needs to scroll.
    if(!box.open||!status.textContent)return;
    status.focus({preventScroll:true});
    status.scrollIntoView({block:'start'});
  }
  progress.hidden=true;progress.max=1;
  const clear=()=>{pass.value=repeat.value=file.value='';filename.textContent=status.textContent='';};
  go.id='lock-submit';
  const actions=el('div','','pt-buttons');
  function previewAction(id:string,title:string){
    const button=el('button',title);
    button.type='button';button.id=id;button.hidden=true;
    actions.append(button);
    return button;
  }
  const full=previewAction('profile-restore',t('Восстановить профиль','Restore profile'));
  const add=previewAction('profile-add-cards',t('Добавить только недостающие карточки','Add only missing cards'));
  const reader=previewAction('profile-restore-reader',t('Восстановить только книги и заметки','Restore only books and notes'));
  const save=previewAction('lock-download',t('Сохранить без пароля…','Save without a password…'));
  const resetPreview=()=>{
    help.hidden=false;
    for(const button of [full,add,reader,save]){button.hidden=true;button.onclick=null;}
  };
  const edited=()=>{resetPreview();status.textContent='';};
  pass.oninput=repeat.oninput=edited;
  file.onchange=()=>{edited();filename.textContent=file.files?.[0]?.name??'';};
  let busy=false;
  const update=()=>{
    clear();resetPreview();
    const open=mode.value==='open';
    chooser.hidden=!open;repeat.hidden=open;
    pass.autocomplete=open?'off':'new-password';
    go.textContent=open?t('Проверить копию','Check backup'):t('Создать защищённую копию','Create encrypted backup');
    progress.setAttribute('aria-label',go.textContent);
    help.textContent=open?t('После проверки выберите, что перенести. Для книг нужна пустая читалка. Существующие карточки и оценки сохранятся.',
      'After checking the backup, choose what to restore. Books require an empty reader. Existing cards and grades are kept.'):
      (mode.value==='profile'?t('Книги, заметки, позиции, карточки, прогресс и настройки в одном файле. Словари и ключи доступа остаются на устройстве. ',
        'Books, notes, positions, cards, progress and settings in one file. Dictionaries and access keys stay on this device. '):'')+
      t('Забытый пароль восстановить нельзя. Автоматические копии остаются без шифрования.',
        'Lost passwords cannot be recovered. Automatic backups remain unencrypted.');
  };
  mode.onchange=update;
  function offerCards(plan:ReturnType<typeof planStudyImport>){
    status.textContent+=t(` Новых карточек — ${plan.added}, уже есть — ${plan.skipped}.`,
      ` New cards · ${plan.added}. Already here · ${plan.skipped}.`);
    if(!plan.added)return;
    add.hidden=false;
    add.onclick=()=>{
      if(busy)return;
      resetPreview();
      try{plan.apply();}
      catch(error){
        status.textContent=error instanceof StudyConflict?
          t('Карточки изменились. Проверьте копию ещё раз.','Cards changed. Check the backup again.'):
          t('Не удалось добавить карточки. Проверьте свободное место.','Could not add cards. Check available storage.');
        showResult();return;
      }
      status.textContent=t(`Добавлено карточек — ${plan.added}. Пропущено совпадений — ${plan.skipped}.`,
        `Cards added · ${plan.added}. Existing cards kept · ${plan.skipped}.`);
      window.dispatchEvent(new Event('pd-study-restored'));
      showResult();
    };
  }
  function offerRestore(button:HTMLButtonElement,apply:()=>Promise<void>){
    button.hidden=false;
    button.onclick=async()=>{
      if(busy)return;
      busy=true;body.inert=true;resetPreview();
      status.textContent=t('Восстанавливаем данные…','Restoring data…');
      try{
        if(!await flush())throw Error();
        await apply();
      }catch{
        status.textContent=button===reader?
          t('Восстановление не завершено. Проверьте свободное место и убедитесь, что читалка пуста.',
            'Restore did not complete. Check available space and make sure the reader is empty.'):
          t('Восстановление не завершено. Проверьте свободное место и убедитесь, что профиль пуст.',
            'Restore did not complete. Check available space and make sure the profile is empty.');
      }finally{body.inert=false;busy=false;showResult();}
    };
  }
  function preview(copy:Awaited<ReturnType<typeof inspectCopy>>,kind:'profile'|'reader'|'study',bytes:Blob){
    const {counts,count,restore,restoreReader,merge}=copy;
    help.hidden=true;
    const info:string[]=[];
    if(counts){
      const {books,texts,notes,marks,days}=counts;
      info.push(t(`Книг — ${books}, текстов — ${texts}, заметок — ${notes}.`,`Books · ${books}. Texts · ${texts}. Notes · ${notes}.`));
      if(marks||days)info.push(t(`Отметок слов — ${marks}, дней чтения — ${days}.`,`Word choices · ${marks}. Reading days · ${days}.`));
    }
    if(count!==undefined)info.push(t(`Всего карточек — ${count}.`,`Total cards · ${count}.`));
    if(copy.studyIssue)info.push(t('Копия проверена. Перенос недоступен для карточек. Проверьте текущий профиль и размер коллекции.',
      'Backup verified. Cannot import cards. Check your current profile and collection size.'));
    if(copy.readerIssue)info.push(t('Не удалось проверить местную библиотеку. Перенос книг недоступен.',
      'Cannot check the local library. Book transfer is unavailable.'));
    if(restore){
      info.push(t('При восстановлении всего профиля настройки из копии заменят текущие.',
        'Restoring the full profile will replace current settings.'));
      offerRestore(full,restore);
    }else if(kind==='profile'&&!copy.studyIssue&&!copy.readerIssue){
      info.push(copy.tutorBusy?
        t('Полное восстановление перезапишет ваш прогресс занятий с преподавателем. Данные не изменены.',
          'A full restore would overwrite local tutor progress. Nothing changed.'):
        t('Для полного восстановления нужен пустой профиль без книг, заметок и карточек. Данные не изменены.',
          'Full restore requires an empty profile without books, notes or cards. Nothing changed.'));
    }
    if(restoreReader){
      offerRestore(reader,restoreReader);
      info.push(t('При переносе книг вернутся тексты, заметки, позиции чтения и отметки слов.',
        'Restoring books includes texts, notes, reading positions and word choices.'));
    }else if(kind==='reader'&&!copy.readerIssue){
      info.push(counts&&Object.values(counts).some(Boolean)?
        t('В читалке уже есть данные. Ничего не изменено.','The reader already contains data. Nothing changed.'):
        t('В копии нет данных для переноса.','There is nothing to transfer.'));
    }
    if(restore||restoreReader)info.push(t('После восстановления профиля или книг приложение перезапустится.',
      'The app will restart after restoring a profile or books.'));
    status.textContent=info.join(' ');
    if(merge)offerCards(merge);
    if(kind!=='profile'){
      save.hidden=false;
      save.onclick=()=>download(bytes,kind==='reader'?'.slovar-archive':'.json');
    }
    const primary=[full,add,reader].find(button=>!button.hidden);
    for(const button of [full,add,reader])button.classList.toggle('pt-primary',button===primary);
  }
  body.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    resetPreview();
    const secret=pass.value,open=mode.value==='open',input=file.files?.[0];
    if(open&&!input){status.textContent=t('Выберите файл .pdbak.','Choose a .pdbak file.');pick.focus();return;}
    if(secret.length<12){
      status.textContent=t('Введите пароль от 12 символов.','Enter a password of at least 12 characters.');pass.focus();return;
    }
    if(!open&&secret!==repeat.value){
      status.textContent=t('Пароли не совпадают. Повторите пароль.','Passwords do not match. Confirm your password.');repeat.focus();return;
    }
    busy=true;progress.value=0;progress.hidden=false;
    const step=(v:number)=>{progress.value=v;};
    clear();body.inert=true;
    try{
      if(open&&input){
        const {bytes,kind}=await unlock(input,secret,step);
        preview(await inspectCopy(bytes,kind,step),kind,bytes);
        return;
      }
      const kind=mode.value==='profile'?'profile':mode.value==='reader'?'reader':'study';
      if(kind!=='study'&&!(await flush()))throw Error();
      download(await protect(await makeCopy(kind),kind,secret,step),'.pdbak');
      status.textContent=t('Файл готов. Подтвердите сохранение в системном окне.','File prepared. Confirm saving in the system dialog.');
    }catch{
      status.textContent=open?t('Не удалось открыть копию. Проверьте пароль и целостность файла.','Could not open the backup. Check your password and the file.'):
        t('Копия не создана. Проверьте данные и завершите редактирование.','Backup failed. Finish editing and check your data.');
    }finally{body.inert=false;progress.hidden=true;busy=false;showResult();}
  };
  body.append(mode,help,chooser,pass,repeat,go,progress,status,actions);
  box.append(body);
  box.oncancel=e=>{if(busy)e.preventDefault();};
  box.querySelector<HTMLButtonElement>('.pt-close')!.onclick=()=>{if(!busy)box.close();};
  box.addEventListener('close',()=>{clear();resetPreview();});
  const open=()=>{if(!box.open){mode.value='profile';update();box.showModal();}};
  const entry=el('div','','srow'),action=el('button',t('Открыть','Open'),'chip');
  action.type='button';action.id='desktop-locked';action.onclick=open;
  action.setAttribute('aria-label',t('Открыть копию с паролем','Open password-protected backup'));
  action.setAttribute('aria-haspopup','dialog');
  const caption=el('span',t('Копия с паролем','Password-protected backup'));
  caption.append(el('small',t('«Весь учебный профиль» сохраняет книги, заметки, карточки, прогресс и настройки в .pdbak. Словари подключаются отдельно. Сохраните пароль.',
    'Full learning profile saves books, notes, cards, progress and settings in a .pdbak file. Reconnect dictionaries separately. Keep the password safe.')));
  entry.append(caption,action);
  document.getElementById('desktop-data')?.querySelector('#desktop-auto-backup')?.closest('.srow')?.before(entry);
  return open;
}
