import {tr} from './locale';
export function attachMobileReader(panel:HTMLElement,bar:HTMLElement){
  const media=matchMedia('(max-width: 700px), (max-width: 1030px) and (max-height: 500px)');
  const header=panel.querySelector<HTMLElement>('.reader-header')!;
  const title=header.querySelector<HTMLElement>('.reader-title-row')!;
  const settings=header.querySelector<HTMLElement>('#reader-settings')!;
  const toggle=header.querySelector<HTMLButtonElement>('#reader-settings-toggle')!;
  const row=header.querySelector<HTMLElement>('.reader-mobile-document')!;
  const button=(id:string)=>panel.querySelector<HTMLElement>('#reader-'+id)!;
  const close=button('close');
  const closeText=document.createElement('span'),closeIcon=document.createElement('span');
  closeText.className='reader-close-text';closeText.textContent=tr('Закрыть');
  closeIcon.className='reader-close-icon';closeIcon.textContent='×';closeIcon.setAttribute('aria-hidden','true');
  close.setAttribute('aria-label',closeText.textContent);close.title=closeText.textContent;
  close.replaceChildren(closeText,closeIcon);
  const compact=document.documentElement.dataset.platinum==='1';
  if(compact){
    // Leave the document picker in its original library/settings section.
    row.hidden=true;
    row.classList.add('reader-document-in-menu');
    title.append(button('dictionary'),button('edit'),close,toggle);
  }else{
    row.append(button('document'),button('edit'));
    title.append(button('dictionary'),close,toggle);
  }
  panel.append(bar);
  const dictionary=button('dictionary');dictionary.textContent=tr('Словари');
  function setOpen(open:boolean){
    if(open)settings.scrollTop=0;
    panel.toggleAttribute('data-reader-settings-open',open);
    toggle.setAttribute('aria-expanded',String(open));
  }
  toggle.onclick=()=>setOpen(!panel.hasAttribute('data-reader-settings-open'));
  if(compact)button('document').addEventListener('change',()=>{setOpen(false);toggle.focus({preventScroll:true});});
  settings.addEventListener('click',event=>{
    const target=(event.target as Element).closest('button');
    if(target&&target.matches('#reader-all-books,#reader-speech,#reader-concordance,#reader-import,#reader-add,#reader-rename,#reader-biblio,#reader-clear,#reader-delete,#reader-export,[data-workspace-action]'))setOpen(false);
  });
  document.addEventListener('pointerdown',event=>{
    if(panel.hasAttribute('data-reader-settings-open')&&!settings.contains(event.target as Node)&&!toggle.contains(event.target as Node))setOpen(false);
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&panel.hasAttribute('data-reader-settings-open')){setOpen(false);toggle.focus();}
  });
  const update=()=>{panel.toggleAttribute('data-reader-mobile',media.matches);setOpen(false);};
  media.addEventListener('change',update);update();
  return {openSettings:()=>setOpen(true),closeSettings:()=>setOpen(false)};
}
