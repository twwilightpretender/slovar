import pig from './support-pig.svg?raw';
import styles from './support.css?inline';
import {button,el} from './study-elements';

const cup=`<svg class="ps-cup" viewBox="0 0 20 20" fill="none" shape-rendering="crispEdges" aria-hidden="true">
 <path class="ps-steam" fill="#955239" d="M5 0h2v2H6v1h1v2H5V3H4V2h1zm5 0h2v2h-1v1h1v2h-2V3H9V2h1z"/>
 <path fill="#44293b" d="M1 6h15v1h3v1h1v5h-1v1h-4v1h-1v1h-1v1h5v2H1v-1H0v-1h4v-1H3v-1H2v-2H1zm15 3v3h2V9z" fill-rule="evenodd"/>
 <path fill="#fdf2d9" d="M3 8h11v5h-1v2h-1v1H5v-1H4v-2H3z"/>
 <path fill="#e1a271" d="M3 8h11v1H3zm0 2h1v3h1v1h7v1H5v-1H4v-1H3z"/>
 <path fill="#bf3e42" d="M6 10h2v1h1v-1h2v3h-1v1H9v1H8v-1H7v-1H6z"/>
</svg>`;

export function supportButton(room:HTMLElement,launcher:HTMLDialogElement,en:boolean,desktop:boolean,config:string){
 const t=(ru:string,eng:string)=>en?eng:ru;
 const title=t('Автору на кофе','Buy me a coffee');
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
  const heading=el('h2',title,'pd-ui-label');heading.id='pd-support-title';
  heading.insertAdjacentHTML('afterbegin',cup);
  const code=el('img');code.src=image;
  code.alt=t('QR-код СБП для перевода автору','SBP code to support the author');
  const host=el('small',new URL(url).hostname);
  const notice=el('p',t('Если словарь тебе нравится, то буду рад твоей поддержке!',
   'If you like the dictionary, I’d appreciate your support!'),'ps-note');
  notice.id='pd-support-note';
  dialog.setAttribute('aria-describedby',notice.id);
  const hint=el('p',t('Отсканируй QR-код в приложении банка. Проверь получателя и сумму.',
   'Scan the QR code in your banking app. Check the recipient and amount.'),'ps-hint');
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
  const scan=el('div','','ps-scan');scan.append(code,host);
  dialog.append(close,heading,notice,scan,hint);
  if(!desktop){
   const go=el('a',t('Открыть в банке','Open in banking app'));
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
 const link=button(title,open,'ps-link pd-ui-label');
 link.insertAdjacentHTML('afterbegin',cup);
 link.setAttribute('aria-haspopup','dialog');
 return link;
}
