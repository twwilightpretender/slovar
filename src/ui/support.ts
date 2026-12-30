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
  const hint=el('p',t('Сканируй код в приложении банка. Проверь получателя и сумму.',
   'Scan in your banking app. Check the recipient and amount.'),'ps-hint');
  const help=el('details','','ps-help');
  help.append(el('summary',t('Нет Сбера или другого банка?','Sber or another bank missing?')),
   el('p',t('Список банков показывает СБП. Не все банки принимают такие переводы. Если в приложении банка есть сканер с выбором из галереи, попробуй открыть сохранённый код. Если банк его не распознаёт, понадобится другой способ перевода.',
    'SBP lists the banks for this transfer. If your banking app can scan an image from your photos, try opening the saved code there. If the bank does not accept this code, you’ll need a different transfer method.')));
  const field=el('textarea');field.readOnly=true;field.hidden=true;field.value=url;
  field.setAttribute('aria-label',t('Ссылка на перевод','Transfer link'));
  const status=el('div','','ps-status');status.setAttribute('role','status');
  const save=button(t('Сохранить QR','Save QR'),async()=>{
   status.textContent='';
   try{
    await code.decode();
    const canvas=el('canvas');
    canvas.width=code.naturalWidth;canvas.height=code.naturalHeight;
    const ctx=canvas.getContext('2d');
    if(!ctx||!canvas.width||!canvas.height)throw Error();
    ctx.drawImage(code,0,0);
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!blob)throw Error();
    if(!dialog.open)return;
    const link=el('a');link.download='Platinum-SBP.png';link.href=URL.createObjectURL(blob);
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
   }catch{
    status.textContent=t('Не удалось сохранить QR. Сделай снимок экрана.','Could not save the QR code. Take a screenshot instead.');
   }
  },'ps-save');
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
  const phone=!desktop&&(launcher.dataset.layout==='mobile'||matchMedia('(max-width:540px)').matches);
  if(!desktop){
   const go=el('a',t('Выбрать банк в СБП','Choose a bank via SBP'));
   go.href=url;go.target='_blank';go.rel='noreferrer noopener';go.referrerPolicy='no-referrer';
   if(phone){
     hint.textContent=t('Список банков откроется на странице СБП. Можно сохранить QR и выбрать его в приложении банка. Проверь получателя и сумму.',
      'The bank list opens on the SBP website. You can also save the QR and select it in your banking app. Check the recipient and amount.');
     notice.after(go);
     dialog.append(scan);
   }else dialog.append(go);
  }
  const actions=el('div','','ps-actions');actions.append(save,copy);
  if(phone)scan.before(actions,field,status);
  else dialog.append(actions,field,status);
  dialog.append(help);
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
 const link=button(title,open,'ps-link pd-ui-label');
 link.insertAdjacentHTML('afterbegin',cup);
 link.setAttribute('aria-haspopup','dialog');
 return link;
}
