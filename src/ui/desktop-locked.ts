import {label as t} from './reader-appearance';
import {protect,unlock} from '../core/locked-backup';
import {decodeArchive} from './reader-archive-format';
import {createResearchArchive} from './reader-archive';
import {exportStudy,planStudyImport} from '../core/study-storage';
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
  mode.add(new Option(t('Защитить карточки и прогресс','Protect cards and progress'),'study'));
  mode.add(new Option(t('Защитить книги и заметки','Protect books and notes'),'reader'));
  mode.add(new Option(t('Расшифровать копию','Decrypt a backup'),'open'));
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
  let busy=false;
  const update=()=>{
    clear();
    const open=mode.value==='open';
    file.hidden=!open;repeat.hidden=open;
    pass.autocomplete=open?'off':'new-password';
    go.textContent=open?t('Расшифровать','Decrypt'):t('Создать защищённую копию','Create encrypted backup');
    help.textContent=open?t('После проверки пароля выберите место для открытого файла. Для переноса используйте «Данные → Перенести данные». Импорт не начнётся автоматически.',
      'After verification, choose where to save the unencrypted file. To import, use Data → Transfer data. No automatic import.'):
      t('Отдельная копия .pdbak. Если вы забудете пароль, восстановить его нельзя. Действующие данные и автоматические копии JSON остаются без шифрования.',
        'Separate .pdbak file. Lost passwords cannot be recovered. The active profile and automatic JSON backups remain unencrypted.');
  };
  mode.onchange=update;
  body.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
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
        if(kind==='reader')await decodeArchive(bytes);
        else planStudyImport({getItem:()=>null,setItem:()=>{},removeItem:()=>{}},await bytes.text());
        download(bytes,kind==='reader'?'.slovar-archive':'.json');
      }else{
        const reader=mode.value==='reader';
        if(reader&&!(await flush()))throw Error();
        const bytes=reader?await createResearchArchive():new Blob([exportStudy(localStorage)]);
        download(await protect(bytes,reader?'reader':'study',secret,step),'.pdbak');
      }
      status.textContent=t('Файл готов. Подтвердите сохранение в системном окне.','File prepared. Confirm saving in the system dialog.');
    }catch{
      status.textContent=open?t('Не удалось открыть копию. Проверьте пароль и целостность файла.','Check the password and the file.'):
        t('Копия не создана. Проверьте данные и завершите редактирование.','Backup failed. Finish editing and check your data.');
    }finally{body.inert=false;progress.hidden=true;busy=false;}
  };
  body.append(mode,help,file,pass,repeat,go,progress,status);
  box.append(body);
  box.oncancel=e=>{if(busy)e.preventDefault();};
  box.querySelector<HTMLButtonElement>('.pt-close')!.onclick=()=>{if(!busy)box.close();};
  box.addEventListener('close',clear);
  const open=()=>{if(!box.open){update();box.showModal();}};
  const entry=el('div','','srow'),action=el('button',t('Открыть','Open'),'chip');
  action.type='button';action.id='desktop-locked';action.onclick=open;
  entry.append(el('span',t('Копия с паролем','Password-protected backup')),action);
  document.getElementById('desktop-data')?.append(entry);
  return open;
}
