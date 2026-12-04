// Reuse existing controls, preserving their IDs, listeners and stored state.
export function attachMobileReader(panel:HTMLElement,bar:HTMLElement){
  const media=matchMedia('(max-width: 700px), (max-width: 1030px) and (max-height: 500px)');
  const header=panel.querySelector<HTMLElement>('.reader-header')!;
  const title=header.querySelector<HTMLElement>('.reader-title-row')!;
  const settings=header.querySelector<HTMLElement>('#reader-settings')!;
  const toggle=header.querySelector<HTMLButtonElement>('#reader-settings-toggle')!;
  const row=header.querySelector<HTMLElement>('.reader-mobile-document')!;
  const button=(id:string)=>panel.querySelector<HTMLElement>('#reader-'+id)!;
  const items=[{el:button('document'),target:row},{el:button('edit'),target:row},
    {el:button('dictionary'),target:title},{el:button('close'),target:title},{el:bar,target:panel}].map(item=>{
      const anchor=document.createComment('reader control');item.el.before(anchor);return {...item,anchor};
    });
  const dictionary=button('dictionary'),dictionaryLabel=dictionary.textContent;
  function setOpen(open:boolean){
    panel.toggleAttribute('data-reader-settings-open',open);
    toggle.setAttribute('aria-expanded',String(open));
  }
  toggle.onclick=()=>setOpen(!panel.hasAttribute('data-reader-settings-open'));
  settings.addEventListener('click',event=>{
    if(!media.matches)return;
    const target=(event.target as Element).closest('button');
    if(target&&target.matches('#reader-all-books,#reader-import,#reader-add,#reader-rename,#reader-biblio,#reader-clear,#reader-delete,[data-workspace-action]'))setOpen(false);
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&panel.hasAttribute('data-reader-settings-open')){setOpen(false);toggle.focus();}
  });
  const update=()=>{
    panel.toggleAttribute('data-reader-mobile',media.matches);
    dictionary.textContent=media.matches?'Словари':dictionaryLabel;
    setOpen(false);
    for(const {el,target,anchor} of items){
      if(media.matches)target.append(el);else anchor.after(el);
    }
  };
  media.addEventListener('change',update);update();
  return {closeSettings:()=>setOpen(false)};
}
