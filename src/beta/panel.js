import {httpsAddress,readInvitation,invitationText,tunnelCommand} from '../../sync/pairing.mjs';
import {automaticSync} from './automatic.js';
import {total} from '../../sync/groups.mjs';
import {call,capture,plan} from './bridge.js';
import {retryOutbox} from './retry.js';
import {encode,decode} from '../../sync/qr/codec.mjs';
import {label as t} from '../ui/reader-appearance';
import './style.css';

const el=(tag,text='',cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const format=stamp=>new Date(stamp).toLocaleString();
function description(name,value,titles){
  if(!value)return t('Отсутствует','Missing');
  if(name.startsWith('card/'))return [value.front,value.back?.slice(0,125),
    t('Оценок','Reviews')+' '+value.reviews,value.stats?.last,value.due?format(value.due):''].filter(Boolean).join(' · ');
  if(name.startsWith('note/'))return [value.data?.quote?.slice(0,100),value.data?.comment?.slice(0,180),value.data?.updated].filter(Boolean).join(' · ');
  if(name.startsWith('bookmark/'))return t('Закладка','Bookmark')+' · '+value.data?.title;
  if(name.startsWith('known/'))return t('Знакомые слова','Known words')+' · '+name.slice(6).toUpperCase()+' · '+value.length+' · '+value.slice(0,6).join(', ');
  if(name==='room/name')return t('Имя кота','Cat name')+' · '+value;
  if(name==='room/peak')return t('Рекорд слов','Word record')+' · '+value;
  if(name==='room/wood')return t('Отделка','Finish')+' · '+value;
  if(name==='room/life')return t('Любимая игра','Favourite game')+' · '+(value.pinned||value.toys?.[0]||'—')+' · '+(value.habits||[]).join(', ');
  if(name==='room/bond')return t('Дружба с котом','Cat friendship')+' · '+value.points+'/10';
  if(name==='room/design')return t('Комната','Room')+' · '+[value.coat,value.fabric,value.interior,value.hidden?.join(', '),value.shelf?'▥':'–'].filter(Boolean).join(' · ');
  if(name==='tutor/awards')return t('Занятий','Lessons')+' · '+total(value)[0];
  if(name==='tutor/settings')return t('Преподаватель','Tutor')+' · '+value.language+' · '+value.minutes+t(' мин',' min')+' · '+value.goal+'%';
  if(name==='tutor/misses')return t('Трудных слов','Tricky words')+' · '+value.length+' · '+value.slice(-4).map(([v,n])=>v+' × '+n).join(', ');
  if(name.startsWith('tutor/'))return t('Глав сдано','Chapters passed')+' · '+value.passed?.length+' · '+name.slice(6,8);
  const id=name==='resume'?value.fingerprint:name.slice(9);
  const title=titles.get(id)?.[value.i]||id.slice(0,8);
  const place=title+' · '+t('раздел','section')+' '+(value.i+1);
  if(name==='resume')return t('Последний текст','Last text')+' · '+place;
  return [place,Math.round(100*(value.shelf?.progress??value.fraction))+'%',
    t('слово','word')+' '+(value.view?.wordOffset??0),
    value.shelf?.updated?format(value.shelf.updated):''].filter(Boolean).join(' · ');
}
export function installBeta(flush){
  const dialog=el('dialog'),header=el('header'),body=el('div','','pbs-body'),status=el('div','','pbs-status');
  let busy=false,hideCode=0,watchTimer=0,clock=0,view=0;
  function stopWatching(){
    view++;clearTimeout(hideCode);clearTimeout(watchTimer);clearInterval(clock);
  }
  // Serialize with the panel's manual actions. Do not steal focus while a
  // code is being entered, or keep polling after navigation or a timeout.
  function watch(check,until){
    const token=view;
    function tick(){
      if(token!==view||!dialog.open||Date.now()>=until)return;
      watchTimer=setTimeout(tick,3500);
      if(busy||document.hidden)return;
      run(async()=>{
        try{await check();}
        catch{
          if(token===view)status.textContent=t('Проверка не удалась. Проверьте подключение или создайте новое приглашение.',
            'Could not check. Check the connection or create another invitation.');
          clearTimeout(watchTimer);
        }
      },true);
    }
    watchTimer=setTimeout(tick,3500);
  }
  dialog.id='pt-beta';dialog.setAttribute('aria-labelledby','pbs-title');
  status.setAttribute('role','status');
  const title=el('h2');title.id='pbs-title';
  const close=el('button','×');close.type='button';close.onclick=()=>{if(!busy)dialog.close();};
  header.append(title,close);dialog.append(header,body,status);document.body.append(dialog);
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.onclose=()=>{stopWatching();body.replaceChildren();status.textContent='';void resume();};
  function show(...items){
    stopWatching();
    body.replaceChildren(...items);body.scrollTop=0;status.textContent='';
  }
  function run(fn,quiet=false){
    if(busy)return;
    busy=true;dialog.setAttribute('aria-busy','true');body.inert=!quiet;close.disabled=true;
    if(!quiet)status.textContent=t('Подождите…','Working…');
    Promise.resolve().then(fn).then(()=>{
      if(status.textContent===t('Подождите…','Working…'))status.textContent='';
    }).catch(e=>{
      console.warn('Beta operation failed',e?.name);
      status.textContent=e?.message==='busy'?t('Данные изменились. Повторите проверку.','Data has changed. Check again.'):
        t('Операция не завершена. Проверьте код, пароль и подключение к стенду.','Could not finish. Check your code, password and connection to the test server.');
    }).finally(()=>{busy=false;body.inert=false;close.disabled=false;dialog.removeAttribute('aria-busy');});
  }
  function button(id,label,fn,primary=false){
    const b=el('button',label,primary?'pbs-main':'');b.id='pbs-'+id;b.type='button';b.onclick=()=>run(fn);return b;
  }
  function field(id,label,type='text'){
    const box=el('label',label),input=el('input');input.type=type;input.id='pbs-'+id;input.autocomplete='off';
    box.htmlFor=input.id;box.append(input);return {box,input};
  }
  const help=text=>el('p',text,'pbs-help');
  const row=(...items)=>{const box=el('div','','pbs-row');box.append(...items);return box;};
  const home=()=>button('home',t('Назад','Back'),dashboard);
  const local=t('Отдельный тестовый профиль. Используйте учебные данные.',
    'Isolated test profile. Use sample data.');
  let stopRetry,outcome,stopAuto,feedback,lastInput=performance.now(),epoch=0;
  const historyWarning=t('Сервер вернулся к старым данным или сменился. Обмен остановлен. Сохраните копию профиля и проверьте, что подключён сервер с последними изменениями.',
    'The server history changed. Sync has stopped. Back up your profile and reconnect to the server with the latest changes.');
  const autoLabels={
    history:historyWarning,
    waiting:t('Есть изменения. Они применятся в главном меню после паузы.','Changes will apply after a pause on the main menu.'),
    conflict:t('Нужно выбрать версию','Choose between edits'),
    offline:t('Нет связи. Изменения в очереди','Offline. Changes queued'),
    blocked:t('Обмен приостановлен. Проверьте очередь и категории.','Sync paused. Check the queue and categories.'),
    revoked:t('Владелец отключил устройство.','Device revoked by owner.'),
    error:t('Не удалось применить изменения. Профиль требует проверки.','Could not apply changes. Check the profile.'),
    skipped:t('Пропущены удалённые записи или отсутствующие книги','Skipped removed records or missing books'),
    synced:t('Данные синхронизированы','Up to date')
  };
  const autoText=()=>feedback?autoLabels[feedback.status]+(feedback.count?' · '+feedback.count:''):'';
  function mark(){
    const b=document.getElementById('pbs-open');
    if(!b)return;
    b.classList.toggle('pbs-notice',!!(stopRetry||outcome||feedback&&feedback.status!=='synced'));
    b.classList.toggle('pbs-auto',!!stopAuto);
    b.title=autoText();
  }
  for(const name of ['keydown','pointerdown','wheel','input'])window.addEventListener(name,()=>{
    lastInput=performance.now();
    if(feedback?.status==='waiting'&&stopAuto)window.dispatchEvent(new Event('platinum-sync-dirty'));
  },{passive:true,capture:true});
  const idle=()=>!!document.querySelector('#pd-launcher[open][data-screen=menu]')&&
    !document.querySelector('dialog[open]:not(#pd-launcher), [contenteditable=true]:focus, input:focus, textarea:focus')&&
    performance.now()-lastInput>1600;
  async function resume(){
    if(stopAuto||stopRetry||outcome||dialog.open)return;
    const token=++epoch;
    const u=await call('status').catch(()=>null);
    if(token!==epoch||!u?.ready||!u.automatic||dialog.open)return;
    stopAuto=automaticSync({
      selected:u.automatic,capture:selected=>capture(flush,selected),
      exchange:(entries,selected)=>call('automatic',{entries,selected}),plan,
      canApply:idle,cancel:()=>call('stopRetry'),
      notify(msg){
        feedback=msg;
        if(['revoked','blocked','history'].includes(msg.status))stopAuto=null;
        mark();
      }
    });
    mark();
  }
  async function endRetry(lock=false){
    if(stopRetry)await stopRetry();
    stopRetry=null;outcome=null;mark();
    if(lock)await call('lock');
    await dashboard();
  }
  function offerPreview(count){
    if(!count)return;
    body.append(row(button('preview',t('Посмотреть конфликты без отправки','Preview conflicts offline'),async()=>{
      const pairs=await call('previewConflicts');
      const titles=new Map();
      show(el('h3',t('Конфликтов · ','Conflicts · ')+count),
        help(t('Показаны сохранённые версии. Чтобы выбрать одну, вернитесь к обмену и проверьте входящие.',
          'These are the saved versions. To choose one, go back to sync and review incoming changes.')),row(home()));
      for(const {name,first,second} of pairs){
        const block=el('div','','pbs-item');
        block.append(el('p',t('Первая · ','First · ')+description(name,first,titles)),
          el('p',t('Вторая · ','Second · ')+description(name,second,titles)));
        body.append(block);
      }
      if(count>pairs.length)body.append(help(t('Показаны первые 100.','First 100 shown.')));
    })));
  }
  function retryView(){
    mark();
    if(!dialog.open)return;
    const lock=button('lock',t('Заблокировать','Lock'),()=>endRetry(true));
    if(stopRetry){
      show(el('h3',t('Автоповтор включён','Retry enabled')),
        help(t('Можно закрыть это окно и продолжить читать. Отправится только сохранённая очередь. Новые правки останутся здесь. Входящие потребуют проверки.',
          'You can close this panel and keep reading. Only the saved queue will be sent. New edits stay here. Incoming changes need your review.')),
        help(t('Остановка и блокировка прервут повтор. Уже полученные сервером записи отозвать нельзя.',
          'Stopping or locking cancels the retry. Records already received by the server cannot be recalled.')),
        row(button('stop',t('Остановить повтор','Stop retry'),()=>endRetry()),lock));
      return;
    }
    const message=outcome.historyChanged?historyWarning:outcome.revoked?t('Устройство отключено владельцем.','The owner revoked this device.'):
      outcome.offline?t('Автоповтор остановлен. Проверьте подключение и очередь.','Retry stopped. Check the connection and queue.'):
      t('Очередь отправлена. Конфликтов · ','Queue sent. Conflicts · ')+outcome.conflicts;
    show(el('h3',message),help(t('Входящие не применены. Выберите категории и запустите обмен вручную, чтобы проверить изменения.',
      'No incoming changes applied. Choose categories and start a manual exchange to review changes.')),
      row(button('home',t('К обмену','Back to sync'),()=>endRetry(),true),lock));
    offerPreview(outcome.conflicts);
  }
  function offerRetry(){
    body.append(help(t('Отправить всю очередь при подключении? До 10 попыток в этом сеансе, даже при закрытом окне обмена. При перезапуске или блокировке повтор выключится.',
      'Send the entire queue when connected? Up to 10 attempts this session, even with this panel closed. Restarting or locking turns retries off.')),
      row(button('retry',t('Включить автоповтор','Enable retry'),()=>{
        stopRetry=retryOutbox(call,result=>{stopRetry=null;outcome=result;retryView();});
        retryView();
      })));
  }
  function recover(){
    const secret=field('recovery',t('Код восстановления','Recovery code'),'password');
    const pass=field('new-pass',t('Новый пароль · от 12 символов','New password · at least 12 characters'),'password');
    const repeat=field('repeat',t('Повторите пароль','Repeat password'),'password');
    const reset=button('reset',t('Сменить пароль','Reset password'),async()=>{
      if(pass.input.value!==repeat.input.value||pass.input.value.length<12){
        status.textContent=t('Проверьте длину и совпадение паролей.','Check password length and confirmation.');return;
      }
      await call('recover',{password:pass.input.value,code:secret.input.value.trim()});
      await dashboard();
      status.textContent=t('Доступ восстановлен. Создайте новый код. Автообмен выключен.','Access restored. Generate a new code. Automatic sync is off.');
    },true);
    show(help(t('Код действует на этом устройстве. После смены пароля он станет недействительным.',
      'This code works on this device. Resetting the password invalidates it.')),secret.box,pass.box,repeat.box,row(reset,home()));
  }
  function issueCode(){
    const password=field('confirm-password',t('Пароль этого устройства','Device password'),'password');
    const generate=button('generate',t('Создать новый код','Generate new code'),async()=>{
      const secret=await call('recoveryCode',{password:password.input.value});
      const code=field('save-code',t('Код восстановления · виден 60 секунд','Recovery code · visible for 60 seconds'));
      code.input.readOnly=true;code.input.spellcheck=false;code.input.value=secret;code.input.onclick=()=>code.input.select();
      show(code.box,help(t('Сохраните код отдельно от компьютера. С ним можно сменить пароль на этом устройстве. Предыдущий код больше не действует.',
        'Store this code separately. It can reset the password on this device. Any previous code has expired.')),home());
      hideCode=setTimeout(()=>{code.input.value='';if(dialog.open&&!busy)run(dashboard);},60000);
    },true);
    show(help(t('Восстановление пароля работает с локальным файлом доступа. Код не заменяет резервную копию профиля. Создание нового кода отменит старый.',
      'Password recovery needs the local access file. Back up your profile separately. A new code invalidates the old one.')),
      password.box,row(generate,home()));
  }
  function hostForm(port){
    const name=field('host-name',t('Имя компьютера','Computer name'));name.input.maxLength=48;
    const pass=field('host-pass',t('Пароль этого компьютера · от 12 символов','Password for this computer · at least 12 characters'),'password');
    const again=field('host-repeat',t('Повторите пароль','Repeat password'),'password');
    pass.input.maxLength=again.input.maxLength=512;
    const start=button('start-host',t('Создать сервер','Start server'),async()=>{
      if(!name.input.value.trim()||pass.input.value.length<12||pass.input.value!==again.input.value){
        status.textContent=t('Проверьте имя и оба пароля.','Check the name and both password fields.');return;
      }
      try{await call('host',{name:name.input.value.trim(),password:pass.input.value});}
      catch{
        status.textContent=t('Не удалось создать сервер. Проверьте, свободен ли порт ','Could not start the server. Check that the port is free · ')+port;
        return;
      }
      await dashboard();
    },true);
    show(el('h3',t('Своя библиотека','Your private library')),
      help(t('На этом компьютере будет храниться журнал обмена. Сервер работает, пока программа открыта и обмен разблокирован.',
        'This computer will store the sync history. The server runs while the app is open and sync is unlocked.')),
      help(t('Сервер доступен только на этом компьютере. Для подключения второго нужен SSH-туннель. Автообмен включается отдельно.',
        'The server listens only on this computer. A second computer requires an SSH tunnel. Automatic sync is opt-in.')),
      name.box,pass.box,again.box,row(start,home()));
  }
  function probe(user){
    const result=help('');result.id='pbs-probe-result';result.setAttribute('role','status');
    const test=button('probe',t('Проверить связь','Test connection'),async()=>{
      const state=await call('probe');
      result.dataset.state=state;
      result.textContent=state==='ready'?t('Сервер отвечает. Код и данные не отправлялись.','Server reached. No code or study data was sent.'):
        state==='unknown'?t('Ответ не распознан. Проверьте адрес и версию сервера.','Unrecognized response. Check the address and server version.'):
        user.origin?t('Нет связи. Проверьте адрес, сеть и сертификат HTTPS.','Offline. Check the address, network and HTTPS certificate.'):
        t('Нет связи. Разблокируйте обмен на первом компьютере и проверьте SSH-туннель.','Offline. Unlock sync on the first computer and check the SSH tunnel.');
    });
    return row(test,result);
  }
  function tunnel(port){
    const box=el('details');
    const login=field('ssh-name',t('Имя пользователя SSH','SSH login'));
    const address=field('ssh-host',t('Имя или IPv4 первого компьютера','First computer name or IPv4'));
    login.input.placeholder='alex';address.input.placeholder='studio.local';
    login.input.spellcheck=address.input.spellcheck=false;
    const command=el('code');command.id='pbs-tunnel';
    function update(){
      const text=tunnelCommand(login.input.value.trim(),address.input.value.trim(),port);
      command.textContent=text||t('Укажите логин и адрес без пробелов.','Enter a login and host without spaces.');
      command.dataset.ready=String(!!text);
    }
    address.input.oninput=login.input.oninput=update;update();
    box.append(el('summary',t('Команда SSH для второго компьютера','SSH command for the second computer')),
      help(t('Нужен настроенный доступ SSH к этому компьютеру. Логин и адрес используются только для составления команды.',
        'SSH access to this computer must already work. The login and address only format the command.')),
      login.box,address.box,command,help(t('Выполните команду в терминале второго компьютера. Сверьте отпечаток ключа хоста. Оставьте терминал открытым и нажмите «Проверить связь».',
        'Run this in a terminal on the second computer. Verify the host fingerprint. Keep the terminal open and use Test connection.')));
    return box;
  }
  async function connection(user){
    const selected=user.origin||'127.0.0.1:'+user.port;
    const block=el('div','','pbs-item');
    block.append(el('strong',user.hosted?t('Сервер работает на этом компьютере','Server running on this computer'):t('Адрес сервера','Server address')),help(selected));
    const items=[block,probe(user)];
    if(user.hosted)items.push(tunnel(user.port),button('join-other',t('Подключить второй компьютер','Pair another computer'),()=>manage(user)));
    if(user.canBackup){
      const receipt=el('div','','pbs-item');receipt.hidden=true;receipt.id='pbs-receipt';
      items.push(help(t('Копия сервера хранит журнал и список устройств. Держите её в закрытой папке. Отдельно сохраните учебный профиль с паролем через «Данные».',
        'The server backup contains the log and device list. Choose a private folder. Save a separate encrypted study profile from Data.')),
        button('save-server',t('Сохранить копию сервера…','Back up server…'),async()=>{
          const copy=await call('backupServer');
          if(!copy){status.textContent=t('Сохранение отменено.','Backup cancelled.');return;}
          receipt.hidden=false;
          receipt.replaceChildren(el('strong',copy.folder),help(t('Сохраните SHA-256 отдельно для проверки при восстановлении.',
            'Keep this SHA-256 separately to check the backup during recovery.')),el('code',copy.sha256));
          receipt.scrollIntoView({block:'nearest'});
          status.textContent=t('Копия проверена. Записей · ','Backup verified. Records · ')+copy.events;
        },true),receipt);
    }
    if(user.automatic)items.push(help(t('Чтобы сменить подключение, выключите автообмен.','Turn off automatic sync to change the connection.')));
    else items.push(button('change-server',t('Сменить подключение…','Change connection…'),()=>archiveForm(user)));
    show(...items,home());
  }
  async function archiveForm(user){
    const {pending}=await call('summary');
    const password=field('archive-password',t('Пароль этого устройства','Device password'),'password');
    const consent=field('archive-pending',t('Оставить неотправленные изменения в архиве','Keep unsent changes in the archive'),'checkbox');
    const save=button('confirm-archive',t('Сохранить в архив и отключиться','Archive and disconnect'),async()=>{
      if(pending&&!consent.input.checked){status.textContent=t('Подтвердите сохранение очереди.','Confirm that the queue may be archived.');return;}
      const info=await call('archive',{id:user.id,confirm:true,pending,keepOffline:consent.input.checked,password:password.input.value});
      feedback=null;localStorage.removeItem('beta-options');mark();
      await dashboard();
      status.textContent=t('Подключение сохранено · ','Connection archived · ')+info.folder;
    });
    show(el('h3',t('Отключить это устройство?','Disconnect this device?')),
      help(t('Карточки и книги останутся на компьютере. Старые настройки обмена и очередь будут в отдельной папке. Чтобы вернуть доступ к прежнему серверу, может понадобиться новое приглашение. Отзовите прежнее устройство у владельца.',
        'Cards and books stay on this computer. The old connection and queue move to a separate folder. Reconnecting may require another invitation. Ask the owner to revoke the old device.')),
      ...(user.hosted?[help(t('Встроенный сервер остановится вместе с обменом для других устройств. Его база останется в архиве. Сначала сохраните копию сервера.',
        'The built-in server will stop for all devices and its database will move to the archive. Back up your server first.'))]:[]),
      ...(pending?[help(t('Не отправлено · ','Unsent · ')+pending),consent.box]:[]),password.box,row(save,home()));
  }
  function restoreForm(){
    const pass=field('restore-pass',t('Местный пароль владельца','Owner’s local password'),'password');
    pass.input.maxLength=512;
    const hash=field('restore-sha',t('SHA-256 из отдельной квитанции, если есть','SHA-256 from a separate receipt, if available'));
    hash.input.spellcheck=false;hash.input.maxLength=80;
    const choose=button('choose-snapshot',t('Проверить копию…','Check backup…'),async()=>{
      const password=pass.input.value,sha256=hash.input.value.trim().toLowerCase();
      if(password.length<12){
        status.textContent=t('Введите пароль от 12 символов.','Enter at least 12 characters.');return;
      }
      if(sha256&&!/^[a-f0-9]{64}$/.test(sha256)){
        status.textContent=t('В SHA-256 должно быть 64 шестнадцатеричных знака.','SHA-256 must contain 64 hexadecimal digits.');return;
      }
      pass.input.value='';
      const result=await call('restoreServer',{password,sha256:sha256||undefined});
      if(!result){status.textContent=t('Восстановление отменено.','Restore cancelled.');return;}
      if(result.error){
        status.textContent=({
          stale:t('Копия старее известной истории или расходится с ней. Найдите последнюю копию этого сервера.',
            'The backup predates or conflicts with known changes. Find the latest backup from this server.'),
          owner:t('Нужны профиль владельца и копия его встроенного сервера.','Use the owner profile and its own built-in server backup.'),
          invalid:t('Проверьте папку Platinum-Sync, целостность копии и SHA-256.','Check the Platinum-Sync folder, backup integrity and SHA-256.'),
          password:t('Пароль не подошёл.','Incorrect password.'),
          queue:t('Не удалось сверить местную очередь. Сохраните профиль и проверьте его целостность.',
            'Could not verify the local queue. Back up your profile and check its integrity.')
        })[result.error]||t('Не удалось завершить восстановление. Проверьте доступ к файлам и место на диске.',
          'Restore did not complete. Check file access and available storage.');
        return;
      }
      const heading=el('h3',t('Сервер восстановлен','Server restored'));heading.id='pbs-restored';
      show(heading,help(t('Изменений в копии · ','Changes in backup · ')+result.events),
        ...(result.archive?[help(t('Предыдущие файлы в папке Sync','Previous files in Sync')),el('code',result.archive)]:[]),
        help(t('Разблокируйте обмен обычным паролем. Проверьте изменения вручную и пригласите другие устройства заново. Автообмен выключен.',
          'Unlock with your usual password. Review changes manually and invite your other devices again. Automatic sync is off.')),
        row(button('home',t('К разблокировке','Go to unlock'),dashboard,true)));
    },true);
    show(el('h3',t('Копия встроенного сервера','Built-in server backup')),
      help(t('На компьютере владельца выберите папку Platinum-Sync с manifest.json и snapshot.sqlite. Сначала сохраните отдельную копию учебного профиля.',
        'On the owner’s computer choose the Platinum-Sync folder containing manifest.json and snapshot.sqlite. Back up your study profile separately first.')),
      help(t('Сверьте SHA-256 с сохранённым отдельно значением. Только после проверки появится окно подтверждения.',
        'Compare SHA-256 with the value saved separately. A confirmation dialog will appear after the checks.')),
      pass.box,hash.box,row(choose,home()));
  }
  async function dashboard(){
    if(stopRetry||outcome)return retryView();
    const user=await call('status');
    if(!user.unlocked){
      const pass=field('pass',t('Местный пароль · от 12 символов','Local password · at least 12 characters'),'password');
      pass.input.maxLength=512;
      if(user.linked){
        const unlock=button('unlock',t('Разблокировать','Unlock'),async()=>{
          await call('unlock',{password:pass.input.value});await dashboard();
        },true);
        show(help(local),pass.box,row(unlock,...(user.recovery?[button('forgot',t('У меня есть код восстановления','Use recovery code'),recover)]:[])),
          ...(user.canRestore?[row(button('restore-server',t('Восстановить встроенный сервер…','Restore built-in server…'),restoreForm))]:[]));return;
      }
      const endpoint=field('endpoint',t('Адрес частного сервера HTTPS','Private HTTPS server URL'),'url');
      endpoint.input.placeholder='https://sync.example.org';endpoint.input.spellcheck=false;
      const more=el('details');more.append(el('summary',t('Подключиться по HTTPS','Connect over HTTPS')),
        help(t('Только для своего сервера. Укажите адрес без пути. Программа запомнит адрес для этого подключения.',
          'Only use a trusted server. Enter its address without a path. This connection will stay bound to it.')),endpoint.box);
      const code=field('code',t('Приглашение или код владельца','Invitation or owner code'));
      code.input.spellcheck=false;code.input.maxLength=451;
      code.input.placeholder='PL5-…';
      const image=field('png',t('Открыть QR из файла…','Open QR from file…'),'file');
      image.input.accept='image/png,image/jpeg';image.box.className='pbs-photo';
      const hint=help('');hint.id='pbs-destination';
      const localTest=probe(user);
      function target(){
        if(!busy)status.textContent='';
        const ticket=readInvitation(code.input.value);
        const manual=more.open?endpoint.input.value.trim().replace(/\/$/,''):'';
        const chosen=user.origin||manual||ticket?.endpoint||'';
        const mismatch=!!ticket?.endpoint&&ticket.endpoint!==chosen;
        localTest.hidden=!!chosen&&!user.origin;
        hint.textContent=mismatch?t('Адрес в приглашении отличается. Сверьте сервер с владельцем.','Invitation server differs. Check it with the owner.'):
          chosen?t('Сверьте с владельцем · ','Check with the owner · ')+chosen:
          t('Локальный сервер или SSH-туннель · порт ','Local server or SSH tunnel · port ')+user.port;
        return {ticket,chosen,mismatch};
      }
      code.input.oninput=endpoint.input.oninput=more.ontoggle=target;target();
      image.input.onchange=()=>run(async()=>{
        code.input.value='';target();
        try{
          code.input.value=await decode(image.input.files[0]);target();
          status.textContent=t('QR распознан. Проверьте адрес перед подключением.','QR read. Verify the address before connecting.');
        }catch{status.textContent=t('Нужен QR приглашения в PNG или JPEG до 2 МБ.','Choose an invitation QR in PNG or JPEG up to 2 MB.');}
        finally{image.input.value='';}
      });
      const name=field('name',t('Имя этого компьютера','This computer’s name'));name.input.maxLength=48;
      const repeat=field('again',t('Повторите пароль','Repeat password'),'password');
      repeat.input.maxLength=512;
      const enroll=button('enroll',t('Подключить','Connect'),async()=>{
        const {ticket,chosen,mismatch}=target();
        if(!ticket){status.textContent=t('Вставьте код целиком или выберите QR приглашения.','Paste the complete code or choose an invitation QR.');return;}
        if(mismatch||chosen&&!httpsAddress(chosen)||more.open&&!chosen){
          status.textContent=t('Проверьте адрес HTTPS и его совпадение с приглашением.','Check the HTTPS address against the invitation.');return;
        }
        if(!name.input.value.trim()){status.textContent=t('Укажите имя компьютера.','Name this computer.');return;}
        if(pass.input.value!==repeat.input.value||pass.input.value.length<12){
          status.textContent=t('Проверьте длину и совпадение паролей.','Check password length and confirmation.');return;
        }
        try{
          await call('enroll',{endpoint:user.origin?'':chosen,name:name.input.value.trim(),password:pass.input.value,code:ticket.code});
        }catch{
          const now=await call('status');
          if(now.linked){await dashboard();return;}
          status.textContent=t('Подключение не завершено. Проверьте соединение и срок приглашения. Если код уже использован, запросите новый.',
            'Connection not completed. Check the connection and expiration time. Request a new code if already used.');return;
        }
        await dashboard();
      },true);
      const intro=el('div','','pbs-item');
      if(!user.origin)intro.append(el('h3',t('Первый компьютер','First computer')),
        help(t('Создайте свою библиотеку. Для второго компьютера понадобится доступ по SSH.','Host your library here. A second computer needs SSH access.')),
        button('host',t('Создать сервер на этом компьютере','Host on this computer'),()=>hostForm(user.port)));
      const offline=el('details');
      offline.append(el('summary',t('Как перенести карточки без сервера?','How do I move cards without a server?')),
        help(t('На первом компьютере откройте «Данные → Копия с паролем → Весь учебный профиль». Перенесите файл .pdbak на второй компьютер. В «Данных» проверьте копию и добавьте недостающие карточки. В пустом профиле можно восстановить всё.',
        'On the first computer choose Data → Password-protected backup → Full learning profile. Transfer the .pdbak file. Check it under Data and add the missing cards. An empty profile can restore everything.')));
      show(...(!user.origin?[intro]:[]),el('h3',t('У меня есть приглашение','I have an invitation')),
        code.box,row(image.box,localTest),hint,...(user.canChooseServer?[more]:[]),name.box,pass.box,repeat.box,
        help(t('Пароль защищает ключ на этом устройстве. После подключения сохраните код восстановления.','This password protects your local key. Save a recovery code after pairing.')),enroll,offline,help(local));
      return;
    }
    const identity=el('h3',user.name+' · '+user.code);
    if(!user.ready){
      const check=async()=>{
        const updated=await call('check');
        if(updated.ready){
          await dashboard();
          status.textContent=t('Компьютер подключён. Выберите данные для обмена.','Device paired. Select what to sync.');
        }else if(updated.role!==user.role)await dashboard();
      };
      show(identity,help(user.hosted?t('Сервер уже создан на этом компьютере. Проверьте доступ, чтобы завершить подключение. При отмене сервер и настройки переместятся в архив.',
        'The server was created on this computer. Check access to finish linking. Cancelling archives the server and settings together.'):t('Введите последние 8 знаков на первом компьютере. После подтверждения это окно обновится само. Если приглашение истекло, отмените запрос и получите новое.',
        'Enter the last 8 characters on the first computer. This window updates after approval. If the invitation expired, cancel and request a new one.')),
        row(button('check',t('Проверить доступ','Check approval'),check,true),
        button('cancel',t('Отменить запрос','Cancel request'),async()=>{await call('cancel');await dashboard();})));
      if(user.role==='pending')watch(check,Date.now()+600000);
      return;
    }
    const choices=[['cards',t('Карточки и оценки','Flashcards and reviews')],['reading',t('Позиции, закладки и объединение «Знаю»','Positions, bookmarks and merging known words')],['notes',t('Заметки с цитатами','Notes with quotations')],
      ['room',t('Комната, кот и рекорд','Room, cat and best score')],
      ['tutor',t('Занятия, трудные слова и награды','Lessons, tricky words and rewards')]];
    const prefs=user.automatic||JSON.parse(localStorage.getItem('beta-options')||'{}');
    const boxes=choices.map(([key,label])=>{
      const choice=field(key,label,'checkbox');choice.input.checked=prefs[key]===true;choice.input.disabled=!!user.automatic;return choice;
    });
    const selection=()=>Object.fromEntries(choices.map(([key],i)=>[key,boxes[i].input.checked]));
    const queued=await call('queuedGroups');
    function includesQueue(selected){
      const missing=choices.filter(([key])=>queued.includes(key)&&!selected[key]);
      if(!missing.length)return true;
      status.textContent=t('В очереди есть правки. Чтобы отправить их, отметьте также «',
        'Some changes are queued. To send them, also select “')+missing.map(([,label])=>label).join(' · ')+t('». Пока ничего не отправлено.','”. Nothing sent yet.');
      return false;
    }
    const needed=()=>{status.textContent=t('Выберите данные для обмена.','Select the data to exchange.');};
    const auto=button('auto',user.automatic?t('Выключить автообмен','Turn off automatic sync'):t('Настроить автообмен','Set up automatic sync'),async()=>{
      if(user.automatic){
        await call('setAutomatic',{selected:null});feedback=null;mark();await dashboard();return;
      }
      const selected=selection();
      if(!Object.values(selected).some(Boolean))return needed();
      if(!includesQueue(selected))return;
      const enable=button('enable',t('Включить автообмен','Enable automatic sync'),async()=>{
        localStorage.setItem('beta-options',JSON.stringify(selected));
        await call('setAutomatic',{selected});feedback=null;await dashboard();
      },true);
      show(el('h3',t('Автообмен','Automatic sync')),
        help(choices.filter(([key])=>selected[key]).map(([,label])=>label).join(' · ')),
        help(t('Пока приложение открыто и обмен разблокирован, выбранные изменения будут отправляться в фоне. После перезапуска потребуется пароль. Закройте это окно для начала.',
          'Selected changes will be sent in the background while unlocked. A restart requires your password. Close this panel to start.')),
        help(t('Входящие применяются автоматически в главном меню после паузы с перезагрузкой окна. При конфликте вы сами выберете версию. Удаления не переносятся.',
          'Incoming edits apply automatically when idle on the main menu, reloading the window. You decide conflicts. Deletions stay local.')),
        help(t('Если остались изменения из других категорий, сначала отправьте очередь вручную.','Send any previous queue from other categories manually first.')),row(enable,home()));
    });
    const sync=button('sync',t('Отправить и проверить входящие','Send and review incoming'),async()=>{
      const agreed=selection();
      if(!Object.values(agreed).some(Boolean)){status.textContent=t('Выберите данные для обмена.','Select the data to exchange.');return;}
      if(!includesQueue(agreed))return;
      localStorage.setItem('beta-options',JSON.stringify(agreed));
      const original=await capture(flush,agreed);
      const data=await call('exchange',{entries:original.entries,selected:agreed});
      await review(original,data);
    },true);
    const devices=button('devices',t('Устройства','Devices'),()=>manage(user));
    const lock=button('lock',t('Заблокировать','Lock'),async()=>{feedback=null;mark();await call('lock');await dashboard();});
    const mode=el('div',user.automatic?t('Автообмен включён','Automatic sync enabled'):t('Обмен вручную','Manual sync'),'pbs-mode');
    mode.classList.toggle('active',!!user.automatic);
    const server=button('connection',user.hosted?t('Мой сервер','My server'):t('Подключение','Connection'),()=>connection(user));
    show(row(identity,mode),row(server,help(user.last?t('Последний обмен · ','Last exchange · ')+format(user.last):t('Обмена ещё не было.','No exchange yet.'))),
      ...boxes.map(b=>b.box),help(t('Книги и словари остаются здесь. Для заметок откройте то же издание на втором устройстве. Карточки могут содержать цитаты. Для отправки очереди отметьте все её категории.',
      'Books and dictionaries stay here. Open the same edition on both devices for notes. Cards may include quotations. Select all queued categories to send pending changes.')),
      row(sync,auto),row(devices,button('backup-code',t('Код восстановления','Recovery code'),issueCode),lock));
    if(feedback)body.prepend(help(autoText()));
    const snap=await call('summary');
    if(snap.pending)offerRetry();
    offerPreview(snap.conflicts);
    if(snap.pending||snap.conflicts)status.textContent=t('В очереди · ','Queued · ')+snap.pending+t('   Конфликтов · ','   Conflicts · ')+snap.conflicts;
  }
  async function manage(user,invite){
    const devices=await call('devices');
    if(invite&&devices.some(d=>d.ref===invite.ref))invite=null;
    show(row(home(),button('refresh',t('Обновить список','Refresh'),()=>manage(user,invite))));
    let pendingIndex=0;
    for(const device of devices){
      const block=el('div','','pbs-item');
      block.append(el('strong',device.name+(device.role==='pending'?'':' · '+device.code)),
        help(device.role==='pending'?t('Ждёт подтверждения','Pending approval'):device.role==='owner'?t('Владелец','Owner'):t('Подключено','Connected')));
      if(user.role==='owner'&&device.id!==user.id){
        if(device.canApprove){
          const suffix=pendingIndex++?'-'+pendingIndex:'';
          const match=field('match'+suffix,t('Введите 8 знаков со второго устройства','Enter the 8 characters from the other device'));
          match.input.maxLength=8;match.input.spellcheck=false;
          block.append(match.box,button('approve'+suffix,t('Подтвердить устройство','Approve device'),async()=>{
            if(match.input.value.trim().toLowerCase()!==device.code){
              status.textContent=t('Номера не совпадают. Доступ пока закрыт.','Codes differ. Access is still blocked.');return;
            }
            await call('approve',{id:device.id,code:device.code});await manage(user);
          },true));
        }
        block.append(button('revoke',t('Отозвать доступ','Revoke'),async()=>{
          if(confirm(t('Прекратить обмен с устройством ','Stop syncing this device ')+device.name+'?')){
            await call('revoke',{id:device.id});await manage(user);
          }
        }));
      }
      body.append(block);
    }
    if(user.role!=='owner')return;
    if(!invite||invite.expires<=Date.now()){
      body.append(button('invite',t('Добавить устройство','Add device'),async()=>manage(user,await call('invite')),true));return;
    }
    const code=field('invite-code',t('Одноразовый код','One-time code'));
    code.input.readOnly=true;code.input.spellcheck=false;code.input.value=invitationText(invite.code,user.origin);code.input.onclick=()=>code.input.select();
    const qr=el('img');qr.src=encode(code.input.value);qr.alt=t('QR приглашения','Invitation QR');
    const save=el('a',t('Сохранить QR в PNG','Save QR as PNG'));
    save.download='Platinum-Invite.png';save.href='#';
    save.onclick=()=>{
      const bytes=Uint8Array.from(atob(qr.src.split(',')[1]),c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
      save.href=url;
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
    const time=el('span','','pbs-mode');time.id='pbs-countdown';
    const withdraw=button('withdraw',t('Отменить приглашение','Withdraw invitation'),async()=>{
      const ok=await call('withdraw',{ref:invite.ref});
      await dashboard();
      status.textContent=ok?t('Приглашение отменено.','Invitation withdrawn.'):
        t('Приглашение заблокировано здесь. Сервер не подтвердил отмену. Не одобряйте старый запрос.','Blocked locally. Server did not confirm withdrawal. Do not approve the old request.');
    });
    const details=el('details');
    details.append(el('summary',t('Код для старой версии','Code for an older version')),el('code',invite.code));
    body.append(row(el('h3',t('Приглашение','Invitation')),time),
      help(t('Откройте QR или вставьте код на втором компьютере. Этот экран обновится сам. Сверьте 8 знаков перед подтверждением.',
        'Open the QR or paste this code on the second computer. This screen updates automatically. Compare 8 characters before approval.')),
      qr,save,code.box,...(user.origin?[help(user.origin),details]:[]),withdraw);
    function tick(){
      const seconds=Math.max(0,Math.ceil((invite.expires-Date.now())/1000));
      time.textContent=t('Осталось ','Expires in ')+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      if(!seconds){
        clearInterval(clock);clearTimeout(watchTimer);
        qr.remove();save.remove();code.box.remove();details.remove();withdraw.remove();
        time.textContent=t('Приглашение истекло. Создайте новое.','Invitation expired. Create a new one.');
        body.append(button('invite',t('Новое приглашение','New invitation'),async()=>manage(user,await call('invite')),true));
      }
    }
    clock=setInterval(tick,1000);tick();
    watch(async()=>{
      const next=await call('devices');
      if(next.some(d=>d.ref===invite.ref)||next.some(d=>d.canApprove&&!devices.some(old=>old.id===d.id)))await manage(user);
    },invite.expires);
  }
  async function review(original,data){
    if(data.blocked){
      await dashboard();
      status.textContent=t('Очередь изменилась. Проверьте выбранные категории.','Queue changed. Check the categories.');
      return;
    }
    if(data.offline){
      show(help(data.historyChanged?historyWarning:data.revoked?t('Устройство отключено владельцем.','The owner revoked this device.'):
      data.retryable?t('Сервер недоступен. Повторите обмен после подключения.','Server unavailable. Try again when connected.'):
      t('Обмен прерван. Проверьте данные и доступ к серверу.','Exchange interrupted. Check the data and server access.')),
      el('h3',t('В очереди · ','Queued · ')+data.pending),home());
      if(data.retryable&&data.pending)offerRetry();
      return;
    }
    if(data.conflicts.length){
      const {name,op,value}=data.conflicts[0],primary=new Map(data.records).get(name);
      const variant=(id,text,item,alternate)=>button(id,text,async()=>{
        const result=await call('resolve',{cursor:data.cursor,op,alternate,selected:original.consent});
        await review(original,result);
      });
      show(el('h3',t('Выберите версию · ','Choose a version · ')+data.conflicts.length),
        help(name.startsWith('card/')?t('Оценки одной карточки не складываются. Сохранится выбранное расписание.','Reviews of a card are not added together. The chosen schedule will be used.'):
          t('Выбранная версия будет доступна и другим устройствам.','The selected version will be shared with the other devices.')),
        el('p',description(name,primary,original.titles),'pbs-item'),variant('keep',t('Оставить первую','Keep first'),primary,false),
        el('p',description(name,value,original.titles),'pbs-item'),variant('choose',t('Выбрать вторую','Choose second'),value,true),home());
      return;
    }
    const change=await plan(original,data);
    show(el('h3',t('Входящие изменения · ','Incoming changes · ')+change.diff.length),
      help(t('Обмен завершён. Перед применением сохраните нужные копии. Удаления автоматически не переносятся.',
        'Exchange complete. Save any needed backups before applying. Deletions are not propagated automatically.')));
    if(change.unmatched.length)body.append(help(t('Без подходящей книги · ','No matching local edition · ')+change.unmatched.length));
    const list=el('div','','pbs-preview');
    for(const {name,previous,value} of change.diff.slice(0,100)){
      const line=el('div','','pbs-item');
      if(previous)line.append(help(t('Было · ','Before · ')+description(name,previous,original.titles)));
      line.append(el('strong',description(name,value,original.titles)));list.append(line);
    }
    if(change.diff.length>100)list.append(help(t('Показаны первые 100. Будут внесены все изменения.','First 100 shown. All changes will be applied.')));
    body.append(list);
    const bar=row(home());
    if(change.diff.length)bar.append(button('apply',t('Применить и перезапустить','Apply and restart'),change.apply,true));
    body.append(bar);
  }
  const launch=()=>{
    if(!dialog.open){
      title.textContent=t('Синхронизация · 0.9.3','Sync · 0.9.3');close.setAttribute('aria-label',t('Закрыть','Close'));
      ++epoch;
      dialog.showModal();
      run(async()=>{
        const stop=stopAuto;stopAuto=null;if(stop)await stop();
        mark();await dashboard();
      });
    }
  };
  function add(){
    const bar=document.querySelector('#pd-launcher .pj-shortcuts');
    if(!bar||bar.querySelector('#pbs-open'))return;
    const enter=el('button',t('Обмен · β','Sync · β'));enter.id='pbs-open';enter.onclick=launch;
    bar.append(enter);mark();
  }
  const refresh=()=>queueMicrotask(add);
  window.addEventListener('platinum-draw-shortcuts',refresh);
  const main=document.querySelector('#pd-launcher .pd-launch-main');
  if(main)new MutationObserver(refresh).observe(main,{childList:true,subtree:true});
  add();void resume();
}
