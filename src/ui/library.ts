import { languages,types,type Metadata } from './library-meta';
import { roleLabels,type SourceRole } from './thesaurus';
import { collections,collection,createCollection,removeCollection } from './library-collections';
import { librarianPanel } from './smart-librarian-panel';
import {academicCompare,smartAcademic,type Proposal} from './smart-librarian';
export interface LibraryRow {id:string;name:string;original:string;protectedName:boolean;declared?:string;format:string;folder:string;count?:number;bytes:number;status:string;enabled:boolean;favorite:boolean;role:SourceRole;meta:Metadata;manual:boolean;canDelete:boolean}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function select(options:Record<string,string>,value:string,label:string){
 const node=el('select');node.setAttribute('aria-label',label);
 for(const [v,t] of Object.entries(options))node.add(new Option(t,v));node.value=value;return node;
}
function btn(label:string,fn:()=>void){return Object.assign(el('button',label),{type:'button',className:'chip',onclick:fn});}
export function attachLibrary(dialog:HTMLDialogElement,rows:()=>LibraryRow[],actions:{
 prepareDelete:(id:string)=>{paths:string[];retained:string[];run:()=>Promise<string>};
 rename:(id:string,value:string)=>void;browse:(id:string,offset:number,prefix:string)=>Promise<{total:number;offset:number;items:{entry:number;h:string}[]}>;openEntry:(id:string,entry:number,h:string,current:()=>boolean)=>Promise<void>;
 smartApply:(p:Proposal[],selected:Set<string>,groups:boolean,academic:boolean)=>boolean;smartUndo:()=>boolean;smartDuplicates:()=>string[][];
 roleAuto:(id:string)=>boolean;
 metadata:(id:string,m?:Metadata)=>boolean;role:(id:string,r:SourceRole)=>boolean;enabled:(id:string,on:boolean)=>void;favorite:(id:string)=>void;duplicates:()=>void;activate:(id:string)=>void;collectionsChanged:()=>void
}){
 let browseId='',request=0,offset=0,prefix='',browseTimer=0;
 const result=dialog.querySelector<HTMLElement>('.library-results')!;
 const search=dialog.querySelector<HTMLInputElement>('.library-search')!;
 const language=select({'':'Все исходные языки',...languages},'','Исходный язык');
 const target=select({'':'Все языки перевода',...languages},'','Язык перевода');
 const type=select({'':'Все типы',...types},'','Тип словаря');
 const filter=select({'':'Все источники',enabled:'Включены',disabled:'Выключены',favorite:'Избранное',problem:'Проблемные'},'','Состояние');
 dialog.querySelector('.library-filters')!.append(language,target,type,filter);
 const status=dialog.querySelector<HTMLElement>('.library-status')!;
 const group=select({'':'Все коллекции'},'','Коллекция');
 const collectionBar=el('div');collectionBar.className='library-controls';
 let selectedRows:LibraryRow[]=[];
 function refreshCollections(){
   const value=group.value;group.replaceChildren(new Option('Все коллекции',''));
   for(const c of collections())group.add(new Option(c.name,c.id));
   group.value=collection(value)?value:'';
 }
 const save=btn('Сохранить подборку',()=>{
   if(!selectedRows.length)return;
   const name=prompt('Название коллекции','');
   if(!name?.trim())return;
   const created=createCollection(name,selectedRows.map(r=>r.id));
   if(!created){status.textContent='Не удалось сохранить коллекцию.';return;}
   refreshCollections();group.value=created.id;actions.collectionsChanged();render();
 });
 const activate=btn('Искать в коллекции',()=>{if(collection(group.value)){actions.activate(group.value);dialog.close();}});
 const remove=btn('Удалить коллекцию',()=>{
   const c=collection(group.value);if(!c||!confirm('Удалить коллекцию «'+c.name+'»? Файлы останутся на месте.'))return;
   if(!removeCollection(c.id)){status.textContent='Не удалось удалить коллекцию.';return;}
   refreshCollections();actions.collectionsChanged();render();
 });
 const smart=librarianPanel(rows,{apply:actions.smartApply,undo:actions.smartUndo,duplicates:actions.smartDuplicates,changed:()=>{refreshCollections();actions.collectionsChanged();render();}});
 const smartButton=btn('Умный библиотекарь',()=>smart.open());smartButton.classList.add('library-smart-open');
 collectionBar.append(group,save,activate,remove,smartButton);status.before(collectionBar);status.after(smart.section);
 const browser=el('section');browser.className='library-browser';browser.hidden=true;
 result.after(browser);
 const listing=[...dialog.children].filter(n=>n!==browser&&!n.classList.contains('workspace-dialog-head')) as HTMLElement[];
 function mode(browse:boolean){for(const node of listing)node.hidden=browse;browser.hidden=!browse;smart.invalidate();}
 async function browse(id:string,start=0){
  clearTimeout(browseTimer);
  const focusFilter=browser.contains(document.activeElement)&&document.activeElement?.tagName==='INPUT';
  browseId=id;offset=start;const mine=++request;
  mode(true);browser.replaceChildren();
  const row=rows().find(r=>r.id===id);
  const back=btn('← Библиотека',()=>{clearTimeout(browseTimer);browseId='';request++;mode(false);render();});
  const heading=el('h3',row?.name||id);
  const input=el('input');input.type='search';input.maxLength=100;input.value=prefix;input.placeholder='Начало заголовка…';input.setAttribute('aria-label','Фильтр заголовков');
  const info=el('p','Загрузка заголовков…');info.setAttribute('role','status');
  const list=el('div');list.className='library-headwords';
  const nav=el('div');nav.className='library-controls';
  browser.append(back,heading,input,info,nav,list);
  if(focusFilter){input.focus();try{input.setSelectionRange(input.value.length,input.value.length);}catch{/* browser-specific search input */}}
  input.oninput=()=>{prefix=input.value;request++;clearTimeout(browseTimer);browseTimer=window.setTimeout(()=>void browse(id),220);};
  try{
   const page=await actions.browse(id,start,prefix);
   if(mine!==request||browseId!==id)return;
   info.textContent=page.total?`${page.offset+1}–${Math.min(page.offset+80,page.total)} из ${page.total.toLocaleString('ru')}`:'Нет подходящих заголовков';
   const prev=btn('← Назад',()=>void browse(id,Math.max(0,start-80))),next=btn('Далее →',()=>void browse(id,start+80));
   prev.disabled=start===0;next.disabled=start+80>=page.total;nav.append(prev,next);
   for(const item of page.items){
    const button=btn(item.h,()=>{
     if(mine!==request)return;
     button.disabled=true;
     void actions.openEntry(id,item.entry,item.h,()=>mine===request&&browseId===id).then(()=>{if(mine===request)dialog.close();}).catch(error=>{if(mine===request)info.textContent=String(error);}).finally(()=>{button.disabled=false;});
    });
    button.dataset.entry=String(item.entry);list.append(button);
   }
  }catch(error){if(mine===request)info.textContent=String(error);}
 }
 window.addEventListener('library-source-changed',()=>{clearTimeout(browseTimer);request++;browseId='';mode(false);if(dialog.open)render();});
 dialog.addEventListener('close',()=>{clearTimeout(browseTimer);request++;});
 function render(){
   const all=rows().sort((a,b)=>smartAcademic(a.id)&&smartAcademic(b.id)?academicCompare(a,b):Number(smartAcademic(b.id))-Number(smartAcademic(a.id))||a.name.localeCompare(b.name,undefined,{sensitivity:'base'})),q=search.value.toLowerCase().trim();
   const members=collection(group.value)?.members;
   const filtered=all.filter(r=>(!members||members.includes(r.id))&&(!q||(r.name+' '+r.id).toLowerCase().includes(q))&&(((!language.value||r.meta.from===language.value)&&(!target.value||r.meta.to===target.value))||(r.meta.bidirectional&&(!language.value||r.meta.to===language.value)&&(!target.value||r.meta.from===target.value)))&&(!type.value||r.meta.type===type.value)&&(!filter.value||(filter.value==='enabled'?r.enabled:filter.value==='disabled'?!r.enabled:filter.value==='favorite'?r.favorite:r.status==='error'||r.status==='skipped')));
   selectedRows=filtered;save.disabled=!filtered.length;activate.disabled=remove.disabled=!collection(group.value);
   status.textContent=filtered.length+' из '+all.length+' источников · '+all.filter(r=>r.enabled).length+' включено';
   result.replaceChildren();
   if(!filtered.length){result.append(el('p','Нет подходящих источников.'));return;}
   // Limit initial rendering for very large libraries, without truncating filters.
   let shown=0;
   const more=btn('Показать ещё',()=>append());
   function append(){
     for(const r of filtered.slice(shown,shown+80)){
       const card=el('section');card.className='library-item card';card.dataset.id=r.id;
       const title=el('h3',r.name),sub=el('p',r.format+' · '+(r.count===undefined?r.status:r.count.toLocaleString('ru')+' заголовков')+' · '+(r.bytes/1048576).toFixed(1)+' МБ основных файлов');
       sub.className='fr-note';
       const states:Record<string,string>={ready:'Готов',queued:'В очереди',indexing:'Индексация',error:'Ошибка',skipped:'Не поддерживается'};
       const pair=el('p',(languages[r.meta.from]||r.meta.from)+(r.meta.bidirectional?' ↔ ':' → ')+(languages[r.meta.to]||r.meta.to)+' · '+(types[r.meta.type]||r.meta.type)+' · '+(states[r.status]||r.status));pair.className='library-summary';
       const path=el('small',r.id);path.className='library-path';
       const controls=el('div');controls.className='library-controls';
       const from=select(languages,r.meta.from,'Исходный язык: '+r.name),to=select(languages,r.meta.to,'Язык перевода: '+r.name),kind=select(types,r.meta.type,'Тип: '+r.name),role=select(roleLabels,r.role,'Назначение: '+r.name);
       const label=el('small',r.manual?'Уточнено вручную':'Автоматическая классификация · проверьте');
       const bidir=el('input');bidir.type='checkbox';bidir.checked=!!r.meta.bidirectional;
       const direction=el('label',' В обе стороны');direction.prepend(bidir);
       const change=()=>{const both=bidir.checked&&from.value!==to.value&&from.value!=='other'&&to.value!=='other';const ok=actions.metadata(r.id,{from:from.value,to:to.value,type:kind.value,...(both?{bidirectional:true}:{})});label.textContent=ok?'Уточнено вручную':'Не удалось сохранить';if(ok)pair.textContent=languages[from.value]+(both?' ↔ ':' → ')+languages[to.value]+' · '+types[kind.value]+' · '+(states[r.status]||r.status);};
       from.onchange=to.onchange=kind.onchange=bidir.onchange=change;
       role.onchange=()=>{if(!actions.role(r.id,role.value as SourceRole))label.textContent='Не удалось сохранить назначение';};
       const checked=el('input');checked.type='checkbox';checked.checked=r.enabled;
       const on=el('label',' Включён');on.prepend(checked);checked.onchange=()=>actions.enabled(r.id,checked.checked);
       const favorite=btn(r.favorite?'★':'☆',()=>{actions.favorite(r.id);const active=favorite.textContent!=='★';favorite.textContent=active?'★':'☆';favorite.setAttribute('aria-pressed',String(active));});
       favorite.setAttribute('aria-label','Избранное: '+r.name);
       favorite.setAttribute('aria-pressed',String(r.favorite));
       const primary=el('div');primary.className='library-controls library-primary';
       const read=btn('Открыть словарь',()=>{prefix='';void browse(r.id);});read.dataset.uiIcon='book';read.disabled=r.status!=='ready';
       primary.append(read,on,favorite);
       const details=el('details'),summary=el('summary','Название, метаданные и путь');
       const rename=el('input');rename.value=r.name;rename.maxLength=80;rename.setAttribute('aria-label','Название словаря: '+r.name);
       const saveName=()=>{actions.rename(r.id,rename.value);render();};
       rename.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();saveName();}};
       const naming=el('div');naming.className='library-controls library-naming';
       naming.append(rename,btn('Сохранить название',saveName),btn('Сбросить название',()=>{actions.rename(r.id,'');render();}));
       controls.append(from,to,kind,role,direction,btn('Авто: тип и языки',()=>{actions.metadata(r.id);render();}),btn('Авто: назначение',()=>{actions.roleAuto(r.id);render();}));
       const danger=el('div');danger.className='library-danger';
       const removeFiles=btn('Удалить файлы…',()=>{
         danger.querySelector('.library-delete-preview')?.remove();
         let plan:ReturnType<typeof actions.prepareDelete>;
         try{plan=actions.prepareDelete(r.id);}catch(e){status.textContent=String(e);return;}
         const preview=el('section');preview.className='library-delete-preview';
         const warning=el('p','Файлы будут удалены из папки без возможности отмены в приложении. Если папка синхронизируется с облаком, удаление может распространиться на другие устройства. Общие ресурсы и папки останутся.');
         const files=el('ul');for(const file of plan.paths)files.append(el('li',file));
         const retained=el('p',plan.retained.length?'Общие файлы не будут удалены: '+plan.retained.join('; '):'');
         const confirmInput=el('input');confirmInput.placeholder='Введите УДАЛИТЬ';confirmInput.setAttribute('aria-label','Подтверждение удаления');confirmInput.autocomplete='off';
         const execute=btn('Удалить безвозвратно',()=>{
           if(confirmInput.value.trim()!=='УДАЛИТЬ'||execute.disabled||!dialog.open)return;
           execute.disabled=true;removeFiles.disabled=true;confirmInput.disabled=true;cancel.disabled=true;
           void plan.run().then(message=>{render();status.textContent=message;}).catch(e=>{status.textContent=String(e);preview.remove();removeFiles.disabled=false;});
         });execute.disabled=true;execute.classList.add('library-danger-button');
         confirmInput.oninput=()=>execute.disabled=confirmInput.value.trim()!=='УДАЛИТЬ';
         const cancel=btn('Отмена',()=>preview.remove());
         const bar=el('div');bar.className='library-controls';bar.append(confirmInput,execute,cancel);
         preview.append(warning,files,retained,bar);danger.append(preview);confirmInput.focus();
       });
       removeFiles.classList.add('library-danger-button');removeFiles.disabled=!r.canDelete;
       danger.append(removeFiles);
       if(!r.canDelete)danger.append(el('small','Удаление доступно для локальной папки, выбранной через диалог браузера Chrome / Edge. Перетаскивание и облачные ссылки не дают права на удаление.'));
       details.append(summary,naming,path,controls,label,danger);
       const pencil=btn('Переименовать',()=>{details.open=true;rename.focus();rename.select();});pencil.className='chip library-rename';pencil.dataset.uiIcon='edit';primary.append(pencil);
       card.append(title,pair,sub,primary,details);result.insertBefore(card,more.parentElement===result?more:null);
     }
     shown+=80;if(shown<filtered.length)result.append(more);else more.remove();
   }
   append();
 }
 search.oninput=render;for(const node of [language,target,type,filter,group])node.onchange=render;
 dialog.querySelector<HTMLButtonElement>('.library-close')!.onclick=()=>dialog.close();
 dialog.querySelector<HTMLButtonElement>('.library-duplicates')!.onclick=()=>{dialog.close();actions.duplicates();};
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 function open(){refreshCollections();if(browseId)void browse(browseId,offset);else{mode(false);render();}if(!dialog.open)dialog.showModal();if(!browseId)search.focus();}
 return {open,openSmart(){browseId='';request++;clearTimeout(browseTimer);open();smart.open();},openList(){browseId='';request++;clearTimeout(browseTimer);open();},openSource(id:string){if(!rows().some(r=>r.id===id&&r.status==='ready'))return;refreshCollections();prefix='';if(!dialog.open)dialog.showModal();void browse(id);}};
}
