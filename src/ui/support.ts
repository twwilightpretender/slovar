import pig from './support-pig.svg?raw';
import styles from './support.css?inline';
import {button,el} from './study-elements';

export function supportButton(room:HTMLElement,launcher:HTMLDialogElement,en:boolean,desktop:boolean,config:string){
 const t=(ru:string,eng:string)=>en?eng:ru;
 const title=t('Поддержать автора','Support the author');
 if(!document.getElementById('pd-support-style')){
  const sheet=el('style',styles);
  sheet.id='pd-support-style';
  document.head.append(sheet);
 }
 const open=()=>{
  if(document.getElementById('pd-support'))return;
  const {url,image}=JSON.parse(config) as {url:string;image:string};
  const dialog=el('dialog');
  dialog.id='pd-support';
  dialog.lang=en?'en':'ru';
  dialog.setAttribute('aria-labelledby','pd-support-title');
  const close=button('×',()=>dialog.close(),'ps-close');
  close.setAttribute('aria-label',t('Закрыть','Close'));
  const heading=el('h2',title);heading.id='pd-support-title';
  const code=el('img');code.src=image;
  code.alt=t('QR-код СБП для перевода автору','SBP code to support the author');
  const host=el('small',new URL(url).hostname);
  const notice=el('p',t('Platinum Dict бесплатен. Если словарь помогает тебе читать, можно поддержать его разработку.',
   'Platinum Dict is free. If it helps you read, you can support its development.'));
  const hint=el('p',t('Отсканируй QR в приложении банка. Перед переводом проверь получателя и сумму.',
   'Scan with your banking app. Check the recipient and amount before confirming.'),'ps-hint');
  const field=el('textarea');field.readOnly=true;field.hidden=true;field.value=url;
  field.setAttribute('aria-label',t('Ссылка на перевод','Transfer link'));
  const status=el('div','','ps-status');status.setAttribute('role','status');
  const copy=button(t('Скопировать ссылку','Copy link'),async()=>{
   try{
    await navigator.clipboard.writeText(url);
    status.textContent=t('Ссылка скопирована','Link copied');
   }catch{
    if(!dialog.open)return;
    field.hidden=false;field.focus();field.select();field.setSelectionRange(0,url.length);
    status.textContent=t('Выделенная ссылка готова к копированию','Copy the selected link');
   }
  },'ps-copy');
  dialog.append(close,heading,notice,code,host,hint);
  if(!desktop){
   const go=el('a',t('Перейти к переводу','Open payment link'));
   go.href=url;go.target='_blank';go.rel='noreferrer noopener';go.referrerPolicy='no-referrer';
   dialog.append(go);
  }
  dialog.append(copy,field,status);
  const stop=()=>dialog.close();
  launcher.addEventListener('close',stop,{once:true});
  dialog.addEventListener('close',()=>{
   launcher.removeEventListener('close',stop);
   dialog.remove();
   // This is a thank-you for visiting. The bank never reports a payment.
   if(launcher.open&&launcher.dataset.motion==='on'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    room.classList.add('ps-thanks');
    window.setTimeout(()=>room.classList.remove('ps-thanks'),1250);
   }
  },{once:true});
  document.body.append(dialog);
  dialog.showModal();
 };
 let spot=room.querySelector<HTMLButtonElement>('.ps-pig');
 if(!spot){
  room.querySelector('svg')!.insertAdjacentHTML('beforeend',pig);
  spot=button('',open,'ps-pig');
  room.append(spot);
 }
 spot.onclick=open;
 spot.title=title;spot.setAttribute('aria-label',title);spot.setAttribute('aria-haspopup','dialog');
 const link=button(title,open,'pd-back ps-link');
 link.setAttribute('aria-haspopup','dialog');
 return link;
}
