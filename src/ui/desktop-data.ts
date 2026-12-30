import type {UpdateInfo} from '../storage/desktop-files';
import {exportStudy} from '../core/study-storage';
import {uiEnglish} from './locale';

const say=(ru:string,en:string)=>uiEnglish()?en:ru;
const enabled='desktop-auto-backup-v1';
const stamp='desktop-resume-v1';
export function desktopData(reload:()=>void,starter:()=>void){
  const api=window.platinumDesktop!;
  const settings=document.querySelector<HTMLDialogElement>('#settings')!;
  const section=document.createElement('section');
  section.id='desktop-data';
  const heading=document.createElement('h3');
  heading.textContent=say('На этом компьютере','On this computer');
  section.append(heading);
  settings.querySelector('section')?.after(section);
  function row(id:string,title:string,hint:string){
    const group=document.createElement('div'),label=document.createElement('span'),note=document.createElement('small');
    const action=document.createElement('button');
    group.className='srow';action.className='chip';action.type='button';action.id=id;
    const name=document.createElement('span');name.id=id+'-label';name.textContent=title;
    note.textContent=hint;label.append(name,note);
    action.setAttribute('aria-labelledby',id+' '+name.id);
    action.setAttribute('aria-describedby',note.id=id+'-help');
    group.append(label,action);section.append(group);
    return {action,note,group};
  }
  function toggle(id:string,title:string,hint:string,pref:string,onChange:()=>void){
    const {action}=row(id,title,hint);
    function paint(){
      const on=localStorage.getItem(pref)!=='off';
      action.setAttribute('aria-pressed',String(on));
      action.textContent=on?say('Вкл.','On'):say('Выкл.','Off');
    }
    action.onclick=()=>{localStorage.setItem(pref,localStorage.getItem(pref)==='off'?'on':'off');paint();onChange();};
    paint();
  }
  toggle('desktop-resume',say('Возвращаться к последней статье','Remember the last entry'),
    say('В поиске после запуска. Окно и вкладки книг запоминаются отдельно.','The search screen remembers the last article. Book tabs and window size are independent.'),stamp,()=>{});
  const dictionaries=row('desktop-pack',say('8 бесплатных словарей','8 free dictionaries'),
    say('FreeDict, WordNet и Литтре. Установка без сети.','FreeDict, WordNet and Littré. Offline installation.'));
  settings.querySelector('#folder')?.closest('.srow')?.before(dictionaries.group);
  dictionaries.action.textContent=say('Подключить','Connect');
  dictionaries.action.onclick=()=>{settings.close();starter();};
  function connected(installed:boolean){
    dictionaries.action.textContent=installed?say('Файлы','Files'):say('Подключить','Connect');
    dictionaries.action.onclick=installed?()=>void api.showStarter():()=>{settings.close();starter();};
    dictionaries.note.textContent=installed?say('Подключены. Лицензии хранятся рядом со словарями.','Connected. Licenses are in the dictionary folder.'):
      say('FreeDict, WordNet и Литтре. Установка без сети.','FreeDict, WordNet and Littré. Offline installation.');
  }
  const intro=say('Только карточки и оценки. JSON без пароля хранится в профиле. Книги и заметки в него не входят.',
    'Only cards and ratings. The unencrypted JSON stays in your profile. Books and notes are excluded.');
  toggle('desktop-auto-backup',say('Копировать карточки после занятий','Back up cards after reviews'),intro,enabled,schedule);
  const copies=row('desktop-backups',say('Копии карточек и оценок','Cards and review backups'),say('Файлы JSON на этом компьютере','JSON files on this computer'));
  copies.action.textContent=say('Папка','Folder');
  const error=say('Не удалось создать копию. Проверьте место на диске.','Backup failed. Check free disk space.');
  function render(time:number|null|false){
    copies.note.textContent=time===false?error:!time?say('Копий пока нет','No backups yet'):
      say('Последняя копия · ','Latest backup · ')+new Date(time).toLocaleString(uiEnglish()?'en':'ru');
  }
  const enabledNow=()=>localStorage.getItem(enabled)!=='off';
  let timer=0;
  async function save(manual=false){
    try{
      const data=exportStudy(localStorage);
      if(!JSON.parse(data).cards.length){
        if(manual)alert(say('Пока нет карточек для сохранения.','There are no cards to save yet.'));
        return;
      }
      const when=await api.backup(data);
      render(when);
      if(manual)alert(when?say('Копия сохранена.','Backup saved.'):error);
    }catch{render(false);if(manual)alert(error);}
  }
  function schedule(){
    clearTimeout(timer);
    timer=0;
    if(enabledNow())timer=window.setTimeout(()=>{timer=0;void save();},600);
  }
  const open=async()=>{if(await api.backups())alert(say('Не удалось открыть папку','Could not open folder'));};
  copies.action.onclick=open;
  if(api.backupInfo){
    void api.backupInfo().then(render);
    window.addEventListener('platinum-study-saved',schedule);
    window.addEventListener('pagehide',()=>{if(timer&&enabledNow())void save();});
    schedule();
  }
  const clients=row('desktop-update-auto',say('Обновлять интерфейс автоматически','Automatic interface updates'),
    say('При запуске и каждые 8 часов. С GitHub загружается только подписанный интерфейс.','Check GitHub at startup and every 8 hours for signed interface updates.'));
  const check=row('desktop-update-check',say('Версия интерфейса','Interface version'),'Platinum Dict');
  check.action.textContent=say('Проверить','Check');
  // The desktop sandbox blocks external navigation. Offer a selectable URL
  // without opening a browser or sending the installed version anywhere.
  const name=say('Установленная программа','Installed app');
  const installer=row('desktop-installer',name,say('Для обновления скачайте установщик вручную. Сначала сохраните весь учебный профиль в копии с паролем.',
    'Download the installer manually to update the app. Save a password-protected backup of your full learning profile first.'));
  const address=document.createElement('input');
  address.type='text';address.readOnly=true;address.value='https://twwilightpretender.github.io/slovar/desktop/';
  address.id='desktop-download-url';address.setAttribute('aria-label',say('Адрес страницы скачивания в браузере','Download page URL for your browser'));
  address.hidden=true;
  const installed=installer.group.querySelector('#desktop-installer-label')!;
  installer.group.after(address);
  installer.action.textContent=say('Ссылка','Get link');
  installer.action.setAttribute('aria-controls',address.id);installer.action.setAttribute('aria-expanded','false');
  installer.action.onclick=()=>{
    address.hidden=!address.hidden;
    installer.action.setAttribute('aria-expanded',String(!address.hidden));
    if(!address.hidden){address.focus();address.select();}
  };
  function updates(info:UpdateInfo|null){
    if(info?.appVersion)installed.textContent=name+' · '+info.appVersion;
    if(!info){check.note.textContent=say('Канал обновлений недоступен. Текущая версия сохранена.',
      'Update channel unavailable. Current version preserved.');return;}
    clients.action.setAttribute('aria-pressed',String(info.auto));
    clients.action.textContent=info.auto?say('Вкл.','On'):say('Выкл.','Off');
    check.note.textContent=info.pending?say('При следующем запуске · ','Next launch · ')+info.pending:'Platinum Dict '+info.version;
  }
  async function checkUpdates(){
    check.action.disabled=clients.action.disabled=true;
    check.note.textContent=say('Проверяем подпись и версию…','Checking version and signature…');
    try{
      const info=await api.updateCheck();
      updates(info);
      if(info&&!info.pending)check.note.textContent+=info.busy?say(' · идёт загрузка',' · downloading'):say(' · обновлений интерфейса нет',' · interface up to date');
    }catch{updates(null);}
    finally{check.action.disabled=clients.action.disabled=false;}
  }
  function status(){if(api.updateInfo)void api.updateInfo().then(updates);}
  clients.action.onclick=()=>void api.updateToggle().then(updates);
  check.action.onclick=checkUpdates;
  settings.addEventListener('toggle',()=>{if(settings.open)status();});
  status();
  const notice=document.createElement('button');
  notice.className='btn';notice.id='desktop-dict-change';notice.hidden=true;
  notice.textContent=say('Папка изменилась · Обновить словари','Folder changed · Refresh dictionaries');
  notice.onclick=reload;
  document.querySelector('#dictlist')?.before(notice);
  return {status,connected,save:()=>save(true),open,changed:(show:boolean)=>{notice.hidden=!show;},
    restore:()=>localStorage.getItem(stamp)!=='off'};
}
