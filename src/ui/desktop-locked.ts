import {label as t} from './reader-appearance';
import {inspectProfile,makeProfile} from './desktop-profile';
import {protect,unlock} from '../core/locked-backup';
import {decodeArchive} from './reader-archive-format';
import {createResearchArchive} from './reader-archive';
import {exportStudy,planStudyImport,StudyConflict} from '../core/study-storage';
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
  const pass=el('input'),repeat=el('input');
  pass.id='lock-password';repeat.id='lock-repeat';
  pass.placeholder=t('Пароль от 12 символов','Password, 12+ characters');
  repeat.placeholder=t('Повторите пароль','Confirm password');
  for(const field of [pass,repeat]){
    field.type='password';field.autocomplete='new-password';field.maxLength=512;field.minLength=12;
    field.setAttribute('aria-label',field.placeholder);
  }
  const go=el('button','','pt-primary'),status=el('p','','pt-feedback'),progress=el('progress');
  status.setAttribute('role','status');
  progress.hidden=true;progress.max=1;
  const clear=()=>{pass.value=repeat.value=file.value='';status.textContent='';};
  const restore=el('button',t('Восстановить профиль','Restore profile'),'pt-primary');
  const add=el('button',t('Добавить только недостающие карточки','Add only missing cards'),'pt-primary');
  go.id='lock-submit';restore.type='button';restore.id='profile-restore';restore.hidden=true;
  add.type='button';add.id='profile-add-cards';add.hidden=true;
  const resetPreview=()=>{restore.hidden=add.hidden=true;restore.onclick=add.onclick=null;};
  file.onchange=pass.oninput=()=>{resetPreview();status.textContent='';};
  let busy=false;
  const update=()=>{
    clear();resetPreview();
    const open=mode.value==='open';
    file.hidden=!open;repeat.hidden=open;
    pass.autocomplete=open?'off':'new-password';
    go.textContent=open?t('Проверить копию','Check backup'):t('Создать защищённую копию','Create encrypted backup');
    help.textContent=open?t('В пустой профиль можно вернуть всю копию. Если уже есть данные, из полной копии можно добавить недостающие карточки. Для отдельных копий программа предложит сохранить расшифрованный файл.',
      'Restore a full backup into an empty profile or add missing cards to an existing one. Separate backups open as decrypted files.'):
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
    status.textContent+=t(' Существующие карточки, оценки, книги и настройки сохранятся.',
      ' Existing cards, grades, books and settings will be kept.');
    add.hidden=false;
    add.onclick=()=>{
      if(busy)return;
      resetPreview();
      try{plan.apply();}
      catch(error){
        status.textContent=error instanceof StudyConflict?
          t('Карточки изменились. Проверьте копию ещё раз.','Cards changed. Check the backup again.'):
          t('Не удалось добавить карточки. Проверьте свободное место.','Could not add cards. Check available storage.');
        return;
      }
      status.textContent=t(`Добавлено карточек — ${plan.added}. Пропущено совпадений — ${plan.skipped}.`,
        `Cards added · ${plan.added}. Existing cards kept · ${plan.skipped}.`);
      window.dispatchEvent(new Event('pd-study-restored'));
    };
  }
  body.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    resetPreview();
    const secret=pass.value,open=mode.value==='open',input=file.files?.[0];
    if(secret.length<12||(!open&&secret!==repeat.value)){
      status.textContent=t('Введите пароль от 12 символов. При создании копии оба поля должны совпадать.','Enter 12 or more characters and confirm the same password when creating a backup.');return;
    }
    if(open&&!input){status.textContent=t('Выберите файл .pdbak.','Choose a .pdbak file.');return;}
    busy=true;progress.value=0;progress.hidden=false;
    const step=(v:number)=>{progress.value=v;};
    clear();body.inert=true;
    try{
      if(open&&input){
        const {bytes,kind}=await unlock(input,secret,step);
        if(kind==='profile'){
          const preview=await inspectProfile(bytes,step);
          const {count,books,notes}=preview;
          status.textContent=t(`Книг — ${books}, заметок — ${notes}, карточек — ${count}. `,
            `${books} books, ${notes} notes, ${count} cards. `);
          if(preview.localIssue){
            status.textContent+=t('Копия проверена. Перенос недоступен. Проверьте текущий профиль и размер коллекции. Данные не изменены.',
              'Backup verified. Cannot import. Check your current profile and collection size. Nothing changed.');
            return;
          }
          if(!preview.available){
            status.textContent+=preview.tutorBusy?
              t('Полное восстановление перезапишет ваш прогресс занятий с преподавателем. Данные не изменены.',
                'A full restore would overwrite local tutor progress. Nothing changed.'):
              t('Для полного восстановления нужен пустой профиль без книг, заметок и карточек. Данные не изменены.',
                'Full restore requires an empty profile without books, notes or cards. Nothing changed.');
            if(preview.merge)offerCards(preview.merge);
            return;
          }
          status.textContent+=t('Настройки из копии заменят текущие. Приложение перезапустится.',
            'Backup settings will replace current choices. The app will reload.');
          restore.hidden=false;
          restore.onclick=async()=>{
            if(busy)return;
            busy=true;body.inert=true;resetPreview();
            status.textContent=t('Восстанавливаем профиль…','Restoring profile…');
            try{
              if(!await flush())throw Error();
              await preview.restore();
            }
            catch{
              status.textContent=t('Восстановление не завершено. Проверьте свободное место и убедитесь, что профиль пуст.',
                'Restore did not complete. Check available space and make sure the profile is empty.');
            }finally{body.inert=false;busy=false;}
          };
          return;
        }
        if(kind==='reader')await decodeArchive(bytes);
        else planStudyImport({getItem:()=>null,setItem:()=>{},removeItem:()=>{}},await bytes.text());
        download(bytes,kind==='reader'?'.slovar-archive':'.json');
      }else{
        const reader=mode.value==='reader',profile=mode.value==='profile';
        if((reader||profile)&&!(await flush()))throw Error();
        const bytes=profile?await makeProfile():reader?await createResearchArchive():new Blob([exportStudy(localStorage)]);
        download(await protect(bytes,profile?'profile':reader?'reader':'study',secret,step),'.pdbak');
      }
      status.textContent=t('Файл готов. Подтвердите сохранение в системном окне.','File prepared. Confirm saving in the system dialog.');
    }catch{
      status.textContent=open?t('Не удалось открыть копию. Проверьте пароль и целостность файла.','Check the password and the file.'):
        t('Копия не создана. Проверьте данные и завершите редактирование.','Backup failed. Finish editing and check your data.');
    }finally{body.inert=false;progress.hidden=true;busy=false;}
  };
  body.append(mode,help,file,pass,repeat,go,progress,status,restore,add);
  box.append(body);
  box.oncancel=e=>{if(busy)e.preventDefault();};
  box.querySelector<HTMLButtonElement>('.pt-close')!.onclick=()=>{if(!busy)box.close();};
  box.addEventListener('close',()=>{clear();resetPreview();});
  const open=()=>{if(!box.open){mode.value='profile';update();box.showModal();}};
  const entry=el('div','','srow'),action=el('button',t('Открыть','Open'),'chip');
  action.type='button';action.id='desktop-locked';action.onclick=open;
  entry.append(el('span',t('Копия с паролем','Password-protected backup')),action);
  document.getElementById('desktop-data')?.append(entry);
  return open;
}
