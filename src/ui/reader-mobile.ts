import {tr} from './locale';
import {label} from './reader-appearance';

// Keep the navigation row visible. The text viewport grows and shrinks
// around its first visible word, including when a toolbar is restored.
export function readingTools(panel:HTMLElement,page:HTMLElement,reflow:(change:()=>void)=>void){
  const reveal=document.createElement('button');
  reveal.type='button';reveal.className='chip';reveal.id='reader-show-tools';
  reveal.textContent=label('Панели','Tools');
  reveal.title=label('Показать инструменты чтения','Show reading tools');
  reveal.setAttribute('aria-label',reveal.title);
  panel.querySelector('#reader-settings-toggle')!.before(reveal);
  let baseline=0;
  const quiet=()=>panel.hasAttribute('data-reading-quiet');
  function set(value:boolean){
    if(value!==quiet())reflow(()=>panel.toggleAttribute('data-reading-quiet',value));
    baseline=page.scrollTop;
  }
  const show=()=>set(false);
  reveal.onclick=()=>{
    show();
    panel.querySelector<HTMLButtonElement>('#reader-appearance')?.focus({preventScroll:true});
  };
  page.addEventListener('scroll',()=>{
    if(page.hidden||!page.clientHeight||!panel.hasAttribute('data-reader-mobile')||
      panel.hasAttribute('data-reader-settings-open')||panel.hasAttribute('data-reader-focus')||
      panel.querySelector('.reader-notes:not([hidden]),dialog[open]')||window.getSelection()?.isCollapsed===false)return;
    const top=page.scrollTop;
    if(quiet()){
      if(top<60||baseline-top>32)show();
      else baseline=Math.max(baseline,top);
      return;
    }
    baseline=Math.min(baseline,top);
    if(top<120||top-baseline<60||page.scrollHeight-page.clientHeight-top<140)return;
    if(panel.querySelector('.reader-quick :focus-visible,.reader-research :focus-visible,#reader-edit:focus-visible'))return;
    set(true);
  },{passive:true});
  page.addEventListener('click',show);
  panel.addEventListener('focusin',event=>{
    const target=event.target as HTMLElement;
    // Let pointer activation of a word complete before moving its viewport.
    if(quiet()&&target!==reveal&&!target.closest('#reader-bookmarks,dialog,.reader-word'))show();
  });
  panel.addEventListener('keydown',event=>{
    if(quiet()&&event.key==='Tab'&&event.target!==reveal)show();
  },true);
  document.addEventListener('selectionchange',()=>{
    const s=window.getSelection();
    if(quiet()&&s&&!s.isCollapsed&&page.contains(s.anchorNode))show();
  });
  return {show,sync:()=>{baseline=page.scrollTop;}};
}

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
