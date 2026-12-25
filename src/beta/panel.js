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
  let busy=false,hideCode=0;
  dialog.id='pt-beta';dialog.setAttribute('aria-labelledby','pbs-title');
  status.setAttribute('role','status');
  const title=el('h2');title.id='pbs-title';
  const close=el('button','×');close.type='button';close.onclick=()=>{if(!busy)dialog.close();};
  header.append(title,close);dialog.append(header,body,status);document.body.append(dialog);
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dialog.onclose=()=>{clearTimeout(hideCode);body.replaceChildren();status.textContent='';};
  function show(...items){
    clearTimeout(hideCode);
    body.replaceChildren(...items);body.scrollTop=0;status.textContent='';
  }
  function run(fn){
    if(busy)return;
    busy=true;dialog.setAttribute('aria-busy','true');body.inert=true;close.disabled=true;
    status.textContent=t('Подождите…','Working…');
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
  let stopRetry,outcome;
  const mark=()=>document.getElementById('pbs-open')?.classList.toggle('pbs-notice',!!(stopRetry||outcome));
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
    const message=outcome.revoked?t('Устройство отключено владельцем.','The owner revoked this device.'):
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
        show(help(local),pass.box,unlock);return;
      }
      const code=field('code',t('Код владельца или приглашение','Owner code or invitation'));
      code.input.spellcheck=false;code.input.maxLength=150;
      const image=field('png',t('Или откройте изображение QR','Or open a QR image'),'file');
      image.input.accept='image/png,image/jpeg';
      image.input.onchange=()=>run(async()=>{
        code.input.value='';code.input.value=await decode(image.input.files[0]);
        status.textContent=t('Код распознан на этом устройстве.','Code read on this device.');
      });
      const name=field('name',t('Имя устройства','Device name'));name.input.maxLength=48;
      const repeat=field('again',t('Повторите пароль','Repeat password'),'password');
      const enroll=button('enroll',t('Подключить','Connect'),async()=>{
        if(pass.input.value!==repeat.input.value||pass.input.value.length<12){
          status.textContent=t('Проверьте длину и совпадение паролей.','Check password length and confirmation.');return;
        }
        await call('enroll',{name:name.input.value.trim(),password:pass.input.value,code:code.input.value.trim()});
        await dashboard();
      },true);
      show(help(local),help(t('Сначала запустите сервер. Локальный порт ','Start the server first. Local port ')+user.port+'.'),
        code.box,image.box,name.box,pass.box,repeat.box,help(t('Пароль защищает ключ на этом устройстве. Восстановить его нельзя.','This password protects the key on this device. It cannot be recovered.')),enroll);
      return;
    }
    const identity=el('h3',user.name+' · '+user.code);
    if(!user.ready){
      show(identity,help(t('Сверьте этот номер с владельцем. После подтверждения проверьте доступ до истечения приглашения.',
        'Compare this number with the owner. Check access after approval, before the invitation expires.')),
        row(button('check',t('Проверить доступ','Check approval'),async()=>{await call('check');await dashboard();},true),
        button('cancel',t('Отменить запрос','Cancel request'),async()=>{await call('cancel');await dashboard();})));
      return;
    }
    const choices=[['cards',t('Карточки и оценки','Flashcards and reviews')],['reading',t('Позиции, закладки и объединение «Знаю»','Positions, bookmarks and merging known words')],['notes',t('Заметки с цитатами','Notes with quotations')]];
    const prefs=JSON.parse(localStorage.getItem('beta-options')||'{}');
    const boxes=choices.map(([key,label])=>{
      const choice=field(key,label,'checkbox');choice.input.checked=prefs[key]===true;return choice;
    });
    const sync=button('sync',t('Отправить и проверить входящие','Send and review incoming'),async()=>{
      const agreed=Object.fromEntries(choices.map(([key],i)=>[key,boxes[i].input.checked]));
      if(!Object.values(agreed).some(Boolean)){status.textContent=t('Выберите данные для обмена.','Select the data to exchange.');return;}
      localStorage.setItem('beta-options',JSON.stringify(agreed));
      const original=await capture(flush,agreed);
      const data=await call('exchange',{entries:original.entries});
      await review(original,data);
    },true);
    const devices=button('devices',t('Устройства','Devices'),()=>manage(user));
    const lock=button('lock',t('Заблокировать','Lock'),async()=>{await call('lock');await dashboard();});
    show(identity,help(local),help(user.last?t('Последний обмен · ','Last exchange · ')+format(user.last):t('Обмена ещё не было.','No exchange yet.')),
      ...boxes.map(b=>b.box),help(t('Книги и словари остаются здесь. Для заметок откройте то же издание на втором устройстве. Карточки могут содержать цитаты. Ранее поставленные в очередь изменения отправятся при следующем обмене.',
      'Books and dictionaries stay here. Open the same edition on both devices for notes. Cards may include quotations. Previously queued changes will be sent on the next exchange.')),
      row(sync),row(devices,lock));
    const snap=await call('summary');
    if(snap.pending)offerRetry();
    offerPreview(snap.conflicts);
    if(snap.pending||snap.conflicts)status.textContent=t('В очереди · ','Queued · ')+snap.pending+t('   Конфликтов · ','   Conflicts · ')+snap.conflicts;
  }
  async function manage(user,invite){
    const devices=await call('devices');
    show(row(home(),button('refresh',t('Обновить список','Refresh'),()=>manage(user,invite))));
    for(const device of devices){
      const block=el('div','','pbs-item');
      block.append(el('strong',device.name+(device.role==='pending'?'':' · '+device.code)),
        help(device.role==='pending'?t('Ждёт подтверждения','Pending approval'):device.role==='owner'?t('Владелец','Owner'):t('Подключено','Connected')));
      if(user.role==='owner'&&device.id!==user.id){
        if(device.canApprove){
          const match=field('match',t('Введите 8 знаков со второго устройства','Enter the 8 characters from the other device'));
          match.input.maxLength=8;match.input.spellcheck=false;
          block.append(match.box,button('approve',t('Подтвердить устройство','Approve device'),async()=>{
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
    code.input.readOnly=true;code.input.value=invite.code;code.input.onclick=()=>code.input.select();
    const qr=el('img');qr.src=encode(invite.code);qr.alt=t('QR приглашения','Invitation QR');
    const save=el('a',t('Сохранить QR в PNG','Save QR as PNG'));
    save.download='Platinum-Invite.png';save.href='#';
    save.onclick=()=>{
      const bytes=Uint8Array.from(atob(qr.src.split(',')[1]),c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
      save.href=url;
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    };
    body.append(help(t('Действует до ','Valid until ')+format(invite.expires)+'. '+t(
      'Покажите только своему устройству. После ввода обновите список и сверьте номера.','Share privately. After entry, refresh the list and compare the numbers.')),qr,save,code.box);
    hideCode=setTimeout(()=>{if(dialog.open&&!busy)run(()=>manage(user));},Math.max(1,invite.expires-Date.now()));
  }
  async function review(original,data){
    if(data.offline){
      show(help(data.revoked?t('Устройство отключено владельцем.','The owner revoked this device.'):
      data.retryable?t('Сервер недоступен. Повторите обмен после подключения.','Server unavailable. Try again when connected.'):
      t('Обмен прерван. Проверьте данные и доступ к серверу.','Exchange interrupted. Check the data and server access.')),
      el('h3',t('В очереди · ','Queued · ')+data.pending),home());
      if(data.retryable&&data.pending)offerRetry();
      return;
    }
    if(data.conflicts.length){
      const {name,op,value}=data.conflicts[0],primary=new Map(data.records).get(name);
      const variant=(id,text,item,alternate)=>button(id,text,async()=>{
        const result=await call('resolve',{cursor:data.cursor,op,alternate});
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
      title.textContent=t('Синхронизация · 0.5 β','Sync · 0.5 β');close.setAttribute('aria-label',t('Закрыть','Close'));
      dialog.showModal();run(dashboard);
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
  add();
}
