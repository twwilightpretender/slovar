import {requestText} from './request-text';
import {diagnosticPanel,type InspectSource} from './dictionary-diagnostics';
import {tr,uiEnglish} from './locale';
import './library-navigation.css';
import {coverById,coverReserve} from './platinum-covers';
import {browsePageSize} from '../core/protocol';
import { languages,types,type Metadata } from './library-meta';
import { roleLabels,type SourceRole } from './thesaurus';
import { collections,collection,createCollection,removeCollection,updateCollection,editableCollection } from './library-collections';
import { librarianPanel } from './smart-librarian-panel';
import {academicCompare,smartAcademic,type Proposal} from './smart-librarian';
export interface LibraryRow {id:string;name:string;original:string;protectedName:boolean;declared?:string;format:string;folder:string;count?:number;bytes?:number;status:string;enabled:boolean;favorite:boolean;role:SourceRole;meta:Metadata;manual:boolean;canDelete:boolean}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function select(options:Record<string,string>,value:string,label:string){
 const node=el('select');node.setAttribute('aria-label',label);
 for(const [v,t] of Object.entries(options))node.add(new Option(tr(t),v));node.value=value;return node;
}
function btn(label:string,fn:()=>void){return Object.assign(el('button',label),{type:'button',className:'chip',onclick:fn});}
export function attachLibrary(dialog:HTMLDialogElement,rows:()=>LibraryRow[],actions:{
 inspect?:InspectSource;
 prepareDelete:(id:string)=>{paths:string[];retained:string[];run:()=>Promise<string>};
 rename:(id:string,value:string)=>void;browse:(id:string,offset:number,prefix:string)=>Promise<{total:number;offset:number;items:{entry:number;h:string}[]}>;openEntry:(id:string,entry:number,h:string,current:()=>boolean)=>Promise<void>;
 smartApply:(p:Proposal[],selected:Set<string>,groups:boolean,academic:boolean)=>boolean;smartUndo:()=>boolean;smartDuplicates:()=>string[][];
 roleAuto:(id:string)=>boolean;
 metadata:(id:string,m?:Metadata)=>boolean;role:(id:string,r:SourceRole)=>boolean;enabled:(id:string,on:boolean)=>void;favorite:(id:string)=>void;duplicates:()=>void;activate:(id:string)=>void;collectionsChanged:()=>void
}){
 let browseId='',request=0,offset=0,prefix='',browseTimer=0;
 let scrollBeforeBrowse=0,returnTo:HTMLButtonElement|undefined;
 const t=(ru:string,en:string)=>uiEnglish()?en:ru;
 const platinum=document.documentElement.dataset.platinum==='1';
 const closeButton=dialog.querySelector<HTMLButtonElement>('.library-close')!;
 if(platinum)closeButton.autofocus=true;
 const showLibrary=()=>{if(!dialog.open){if(platinum){dialog.show();closeButton.focus({preventScroll:true});}else dialog.showModal();}};
 const result=dialog.querySelector<HTMLElement>('.library-results')!;
 const search=dialog.querySelector<HTMLInputElement>('.library-search')!;
 const language=select({'':tr('Все исходные языки'),...languages},'',tr('Исходный язык'));
 const target=select({'':tr('Все языки перевода'),...languages},'',tr('Язык перевода'));
 const type=select({'':tr('Все типы'),...types},'',tr('Тип словаря'));
 const filter=select({'':tr('Все источники'),enabled:tr('Включены'),disabled:tr('Выключены'),favorite:tr('Избранное'),problem:tr('Проблемные')},'',tr('Состояние'));
 dialog.querySelector('.library-filters')!.append(language,target,type,filter);
 const status=dialog.querySelector<HTMLElement>('.library-status')!;
 status.setAttribute('role','status');
 const conditions=el('div');conditions.className='library-conditions';status.after(conditions);
 const reset=btn(t('Сбросить фильтры','Clear filters'),()=>{
   search.value=group.value=language.value=target.value=type.value=filter.value='';
   editor.hidden=true;render();search.focus();
 });
 reset.classList.add('library-reset');
 const group=select({'':tr('Все коллекции')},'',tr('Коллекция'));
 const collectionBar=el('div');collectionBar.className='library-controls';
 let selectedRows:LibraryRow[]=[];
 function refreshCollections(){
   const value=group.value;group.replaceChildren(new Option(platinum?tr('Все словари'):tr('Все коллекции'),''));
   for(const c of collections())group.add(new Option(c.name,c.id));
   group.value=collection(value)?value:'';
 }
 const save=btn(tr('Сохранить подборку'),async()=>{
   if(!selectedRows.length)return;
   const ids=selectedRows.map(r=>r.id);
   const name=await requestText(tr('Название коллекции'));
   if(!name?.trim())return;
   const created=createCollection(name,ids);
   if(!created){status.textContent=tr('Не удалось сохранить коллекцию.');return;}
   refreshCollections();group.value=created.id;actions.collectionsChanged();render();
 });
 const activate=btn(tr('Искать в коллекции'),()=>{if(collection(group.value)){actions.activate(group.value);dialog.close();}});
 const remove=btn(tr('Удалить коллекцию'),()=>{
   const c=collection(group.value);if(!c||!confirm(tr('Удалить коллекцию «')+c.name+tr('»? Файлы останутся на месте.')))return;
   if(!removeCollection(c.id)){status.textContent=tr('Не удалось удалить коллекцию.');return;}
   refreshCollections();actions.collectionsChanged();render();
 });
 const smart=librarianPanel(rows,{apply:actions.smartApply,undo:actions.smartUndo,duplicates:actions.smartDuplicates,changed:()=>{refreshCollections();actions.collectionsChanged();render();}});
 const smartButton=btn(tr('Умный библиотекарь'),()=>smart.open());smartButton.classList.add('library-smart-open');
 collectionBar.append(group,save,activate,remove,smartButton);status.before(collectionBar);status.after(smart.section);
 const edit=btn(tr('Изменить набор'),()=>editGroup(group.value));
 const editor=el('section');editor.className='pd-group-editor';editor.hidden=true;
 function editGroup(id=''){
   const existing=id?collection(id):undefined;if(id&&!editableCollection(id))return;
   editor.replaceChildren();editor.hidden=false;
   const name=el('input');name.type='text';name.placeholder=tr('Название рабочего набора');name.maxLength=100;name.value=existing?.name||'';name.setAttribute('aria-label',tr('Название рабочего набора'));
   const members=new Set(existing?.members||[]);const list=el('div');list.className='pd-group-members';
   const f=el('input');f.type='search';f.placeholder=tr('Найти словарь…');f.setAttribute('aria-label',tr('Фильтр состава набора'));
   const available=rows();for(const r of available){const label=el('label');const c=el('input');c.type='checkbox';c.checked=members.has(r.id);c.onchange=()=>{if(c.checked)members.add(r.id);else members.delete(r.id);};label.append(c);if(platinum){const img=el('img');img.className='pd-cover';img.alt='';img.src=coverById(r.id);label.append(img);}label.append(document.createTextNode(r.name));list.append(label);}
   f.oninput=()=>{const q=f.value.toLowerCase();for(const label of Array.from(list.children) as HTMLElement[])label.hidden=!(label.textContent||'').toLowerCase().includes(q);};
   const message=el('p');message.setAttribute('role','status');
   const bar=el('div');bar.className='library-controls';
   bar.append(btn(tr('Сохранить'),()=>{const saved=existing?updateCollection(existing.id,name.value,[...members]):createCollection(name.value,[...members]);if(!saved){message.textContent=tr('Введите название и выберите хотя бы один словарь.');return;}editor.hidden=true;refreshCollections();group.value=saved.id;actions.collectionsChanged();render();}),btn(tr('Отмена'),()=>{editor.hidden=true;}));
   editor.append(name,f,list,bar,message);name.focus();
 }
 const toolsTitle=el('summary');
 const tabs=el('div');tabs.className='pd-lib-tabs';
 const tabButtons:HTMLButtonElement[]=[];
 const updateTabs=()=>tabButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter.value)));
 if(platinum){
   const filters=dialog.querySelector<HTMLElement>('.library-filters')!;
   const advanced=el('details');advanced.className='pd-lib-extra';const extra=el('div');extra.append(target,type,filter,dialog.querySelector('.library-duplicates')!,smartButton,save,remove);advanced.append(toolsTitle,extra);
   filters.append(advanced);collectionBar.classList.add('pd-library-tools');group.options[0].text=tr('Все словари');
   collectionBar.replaceChildren(group,btn(tr('Новый набор'),()=>editGroup()),activate,edit);
   activate.textContent=tr('Искать в наборе');group.setAttribute('aria-label',tr('Рабочий набор'));
   const help=dialog.querySelector<HTMLElement>(':scope > .fr-note');if(help){help.className='pd-library-help';help.hidden=true;}
   for(const [value,title] of [['',tr('Все')],['enabled',tr('Включены')],['disabled',tr('Выключены')]]){const b=btn(title,()=>{filter.value=value;render();});b.dataset.filter=value;tabButtons.push(b);tabs.append(b);}
   status.before(editor,tabs);
   const compact=matchMedia('(max-width:820px)');
   const placeControls=()=>{
     if(compact.matches){
       extra.prepend(language,collectionBar);collectionBar.hidden=false;
     }else{
       advanced.before(language);editor.before(collectionBar);collectionBar.hidden=filters.hidden;
     }
   };
   compact.addEventListener('change',placeControls);placeControls();
 }
 const browser=el('section');browser.className='library-browser';browser.hidden=true;
 result.after(browser);
 function mode(browse:boolean){
   for(const node of [...dialog.children] as HTMLElement[]){
     if(node!==browser&&!node.classList.contains('workspace-dialog-head'))node.hidden=browse||node===editor||(platinum&&node.classList.contains('pd-library-help'));
   }
   if(platinum&&collectionBar.closest('.pd-lib-extra'))collectionBar.hidden=false;
   browser.hidden=!browse;smart.invalidate();
 }
 let panel:ReturnType<typeof diagnosticPanel>|undefined;
 function stopPanel(){panel?.dispose();panel=undefined;}
 const diagnosticsButton=btn(tr('Проверка словаря'),diagnostics);
 if(actions.inspect)(platinum?dialog.querySelector('.pd-lib-extra > div')!:collectionBar).append(diagnosticsButton);
 function diagnostics(){
   if(!actions.inspect)return;
   stopPanel();clearTimeout(browseTimer);request++;browseId='';mode(true);
   panel=diagnosticPanel(rows(),actions.inspect,()=>{
     stopPanel();mode(false);render();
     (diagnosticsButton.getClientRects().length?diagnosticsButton:search).focus();
   });
   browser.replaceChildren(panel.section);showLibrary();panel.focus();
 }
 async function browse(id:string,start=0){
  stopPanel();clearTimeout(browseTimer);
  const focusFilter=browser.contains(document.activeElement)&&document.activeElement?.tagName==='INPUT';
  if(!browseId)scrollBeforeBrowse=dialog.scrollTop;
  browseId=id;offset=start;const mine=++request;
  mode(true);browser.replaceChildren();
  const row=rows().find(r=>r.id===id);
  const back=btn(tr('← Библиотека'),()=>{
    clearTimeout(browseTimer);browseId='';request++;mode(false);
    // Keep the loaded pages and open properties when returning from this list.
    // Rebuild if the catalogue changed while an article was open.
    if(!returnTo?.isConnected)render(id);
    returnTo=undefined;
    dialog.scrollTop=scrollBeforeBrowse;
    const card=[...result.querySelectorAll<HTMLElement>('.library-item')].find(item=>item.dataset.id===id);
    const trigger=card?.querySelector<HTMLButtonElement>('.pd-catalog-open:enabled,.library-primary button:enabled');
    (trigger??search).focus({preventScroll:true});
    if(trigger)trigger.scrollIntoView({block:'nearest'});
  });
  const heading=el('h3',row?.name||id);if(platinum){const img=el('img');img.className='pd-cover';img.alt='';img.src=coverById(id);heading.prepend(img);}
  const input=el('input');input.type='search';input.maxLength=100;input.value=prefix;input.placeholder=tr('Начало заголовка…');input.setAttribute('aria-label',tr('Фильтр заголовков'));
  const info=el('p',tr('Загрузка заголовков…'));info.setAttribute('role','status');
  const list=el('div');list.className='library-headwords';
  const nav=el('div');nav.className='library-controls';
  browser.append(back,heading,input,info,nav,list);
  dialog.scrollTop=0;
  if(!focusFilter)back.focus({preventScroll:true});
  if(focusFilter){input.focus();try{input.setSelectionRange(input.value.length,input.value.length);}catch{/* browser-specific search input */}}
  input.oninput=()=>{prefix=input.value;request++;clearTimeout(browseTimer);browseTimer=window.setTimeout(()=>void browse(id),220);};
  try{
   const page=await actions.browse(id,start,prefix);
   if(mine!==request||browseId!==id)return;
   info.textContent=page.total?`${page.offset+1}–${Math.min(page.offset+page.items.length,page.total)}${tr(' из ')}${page.total.toLocaleString(document.documentElement.lang)}`:tr('Нет подходящих заголовков');
   const prev=btn(tr('← Назад'),()=>void browse(id,Math.max(0,start-browsePageSize))),next=btn(tr('Далее →'),()=>void browse(id,start+browsePageSize));
   prev.disabled=start===0;next.disabled=start+browsePageSize>=page.total;nav.append(prev,next);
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
 window.addEventListener('library-source-changed',()=>{stopPanel();clearTimeout(browseTimer);request++;browseId='';mode(false);if(dialog.open)render();});
 dialog.addEventListener('close',()=>{returnTo=undefined;stopPanel();clearTimeout(browseTimer);request++;});
 function render(returnId=''){
   const all=rows().sort((a,b)=>smartAcademic(a.id)&&smartAcademic(b.id)?academicCompare(a,b):Number(smartAcademic(b.id))-Number(smartAcademic(a.id))||a.name.localeCompare(b.name,undefined,{sensitivity:'base'})),q=search.value.toLowerCase().trim();
   const members=collection(group.value)?.members;
   const filtered=all.filter(r=>(!members||members.includes(r.id))&&(!q||(r.name+' '+r.id).toLowerCase().includes(q))&&(((!language.value||r.meta.from===language.value)&&(!target.value||r.meta.to===target.value))||(r.meta.bidirectional&&(!language.value||r.meta.to===language.value)&&(!target.value||r.meta.from===target.value)))&&(!type.value||r.meta.type===type.value)&&(!filter.value||(filter.value==='enabled'?r.enabled:filter.value==='disabled'?!r.enabled:filter.value==='favorite'?r.favorite:r.status==='error'||r.status==='skipped')));
   selectedRows=filtered;save.disabled=!filtered.length;activate.disabled=remove.disabled=!collection(group.value);edit.disabled=!editableCollection(group.value);if(platinum){activate.hidden=!collection(group.value);edit.hidden=!editableCollection(group.value);}updateTabs();
   function summary(){
     status.textContent=t('Всего ','Total ')+all.length+t(' · включено ',' · enabled ')+all.filter(r=>r.enabled).length+t(' · найдено ',' · found ')+filtered.length;
   }
   summary();
   const active=[language,target,type,group,filter].filter(n=>n.value);
   const hiddenFilters=active.filter(n=>platinum&&(n!==filter||!['enabled','disabled'].includes(n.value)));
   toolsTitle.textContent=t('Фильтры и инструменты','Filters and tools')+(hiddenFilters.length?' · '+hiddenFilters.length:'');
   conditions.replaceChildren();
   for(const n of hiddenFilters){
     const label=n.getAttribute('aria-label')+' · '+n.selectedOptions[0].text;
     const clear=btn(label+' ×',()=>{n.value='';if(n===group)editor.hidden=true;render();toolsTitle.focus();});
     clear.setAttribute('aria-label',t('Убрать фильтр · ','Remove filter · ')+label);conditions.append(clear);
   }
   if(q||active.length)conditions.append(reset);
   result.replaceChildren();
   if(!filtered.length){result.append(el('p',tr('Нет подходящих источников.')));return;}
   // Limit initial rendering for very large libraries, without truncating filters.
   let shown=0;
   const more=btn(tr('Показать ещё'),()=>append());
   function append(batch=80){
     for(const r of filtered.slice(shown,shown+batch)){
       const card=el('section');card.className='library-item card';card.dataset.id=r.id;
       const title=el('h3',r.name),sub=el('p',r.format+' · '+(r.count===undefined?r.status:r.count.toLocaleString('ru')+tr(' заголовков'))+(r.bytes === undefined ? '' : ' · '+(r.bytes/1048576).toFixed(1)+tr(' МБ основных файлов')));
       if(document.documentElement.dataset.platinum){const img=el('img');img.className='pd-cover';img.alt='';img.src=coverById(r.id)||coverReserve;title.prepend(img);}
       sub.className='fr-note';
       const states:Record<string,string>={ready:tr('Готов'),queued:tr('В очереди'),indexing:tr('Индексация'),error:tr('Ошибка'),skipped:tr('Не поддерживается')};
       const pair=el('p',(tr(languages[r.meta.from]||r.meta.from))+(r.meta.bidirectional?' ↔ ':' → ')+(tr(languages[r.meta.to]||r.meta.to))+' · '+(tr(types[r.meta.type]||r.meta.type))+' · '+(states[r.status]||r.status));pair.className='library-summary';
       const path=el('small',r.id);path.className='library-path';
       const controls=el('div');controls.className='library-controls';
       const label=el('small',r.manual?tr('Уточнено вручную'):tr('Автоматическая классификация · проверьте'));
       // Populating hundreds of hidden language selectors on every keystroke
       // dominates the cost of searching a large catalogue on a phone.
       function populateMetadata(){
         if(controls.childElementCount)return;
         const from=select(languages,r.meta.from,tr('Исходный язык: ')+r.name),to=select(languages,r.meta.to,tr('Язык перевода: ')+r.name),kind=select(types,r.meta.type,tr('Тип: ')+r.name),role=select(roleLabels,r.role,tr('Назначение: ')+r.name);
         const bidir=el('input');bidir.type='checkbox';bidir.checked=!!r.meta.bidirectional;
         const direction=el('label',tr(' В обе стороны'));direction.prepend(bidir);
         const change=()=>{const both=bidir.checked&&from.value!==to.value&&from.value!=='other'&&to.value!=='other';const ok=actions.metadata(r.id,{from:from.value,to:to.value,type:kind.value,...(both?{bidirectional:true}:{})});label.textContent=ok?tr('Уточнено вручную'):tr('Не удалось сохранить');if(ok)pair.textContent=tr(languages[from.value])+(both?' ↔ ':' → ')+tr(languages[to.value])+' · '+tr(types[kind.value])+' · '+(states[r.status]||r.status);};
         from.onchange=to.onchange=kind.onchange=bidir.onchange=change;
         role.onchange=()=>{if(!actions.role(r.id,role.value as SourceRole))label.textContent=tr('Не удалось сохранить назначение');};
         controls.append(from,to,kind,role,direction,btn(tr('Авто: тип и языки'),()=>{actions.metadata(r.id);render();}),btn(tr('Авто: назначение'),()=>{actions.roleAuto(r.id);render();}));
       }
       if(!platinum)populateMetadata();
       const checked=el('input');checked.type='checkbox';checked.checked=r.enabled;
       const on=el('label',tr(' Включён'));on.prepend(checked);checked.onchange=()=>{
         actions.enabled(r.id,checked.checked);r.enabled=checked.checked;
         if(filter.value==='enabled'||filter.value==='disabled')render();else summary();
       };
       const favorite=btn(r.favorite?'★':'☆',()=>{actions.favorite(r.id);if(filter.value==='favorite'){render();return;}const active=favorite.textContent!=='★';favorite.textContent=active?'★':'☆';favorite.setAttribute('aria-pressed',String(active));});
       favorite.setAttribute('aria-label',tr('Избранное: ')+r.name);
       favorite.setAttribute('aria-pressed',String(r.favorite));
       const primary=el('div');primary.className='library-controls library-primary';
       const read=btn(tr('Открыть словарь'),()=>{prefix='';returnTo=read;void browse(r.id);});read.dataset.uiIcon='book';read.disabled=r.status!=='ready';
       primary.append(read,on,favorite);
       const details=el('details'),detailsLabel=el('summary',tr('Название, метаданные и путь'));
       const rename=el('input');rename.value=r.name;rename.maxLength=80;rename.setAttribute('aria-label',tr('Название словаря: ')+r.name);
       const saveName=()=>{actions.rename(r.id,rename.value);render();};
       rename.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();saveName();}};
       const naming=el('div');naming.className='library-controls library-naming';
       naming.append(rename,btn(tr('Сохранить название'),saveName),btn(tr('Сбросить название'),()=>{actions.rename(r.id,'');render();}));
       const danger=el('div');danger.className='library-danger';
       const removeFiles=btn(tr('Удалить файлы…'),()=>{
         danger.querySelector('.library-delete-preview')?.remove();
         let plan:ReturnType<typeof actions.prepareDelete>;
         try{plan=actions.prepareDelete(r.id);}catch(e){status.textContent=String(e);return;}
         const preview=el('section');preview.className='library-delete-preview';
         const warning=el('p',tr('Файлы будут удалены из папки без возможности отмены в приложении. Если папка синхронизируется с облаком, удаление может распространиться на другие устройства. Общие ресурсы и папки останутся.'));
         const files=el('ul');for(const file of plan.paths)files.append(el('li',file));
         const retained=el('p',plan.retained.length?tr('Общие файлы не будут удалены: ')+plan.retained.join('; '):'');
         const confirmInput=el('input');confirmInput.placeholder=tr('Введите УДАЛИТЬ');confirmInput.setAttribute('aria-label',tr('Подтверждение удаления'));confirmInput.autocomplete='off';
         const execute=btn(tr('Удалить безвозвратно'),()=>{
           if(confirmInput.value.trim()!=='УДАЛИТЬ'||execute.disabled||!dialog.open)return;
           execute.disabled=true;removeFiles.disabled=true;confirmInput.disabled=true;cancel.disabled=true;
           void plan.run().then(message=>{render();status.textContent=message;}).catch(e=>{status.textContent=String(e);preview.remove();removeFiles.disabled=false;});
         });execute.disabled=true;execute.classList.add('library-danger-button');
         confirmInput.oninput=()=>execute.disabled=confirmInput.value.trim()!=='УДАЛИТЬ';
         const cancel=btn(tr('Отмена'),()=>preview.remove());
         const bar=el('div');bar.className='library-controls';bar.append(confirmInput,execute,cancel);
         preview.append(warning,files,retained,bar);danger.append(preview);confirmInput.focus();
       });
       removeFiles.classList.add('library-danger-button');removeFiles.disabled=!r.canDelete;
       danger.append(removeFiles);
       if(!r.canDelete)danger.append(el('small',tr('Удаление доступно для локальной папки, выбранной через диалог браузера Chrome / Edge. Перетаскивание и облачные ссылки не дают права на удаление.')));
       details.append(detailsLabel,naming,path,controls,label,danger);
       const pencil=btn(tr('Переименовать'),()=>{details.open=true;rename.focus();rename.select();});pencil.className='chip library-rename';pencil.dataset.uiIcon='edit';primary.append(pencil);
       if(platinum){
         const row=el('div');row.className='pd-catalog-row';
         const catalogTitle=el('span');catalogTitle.className='pd-catalog-title';catalogTitle.append(el('strong',r.name),el('small',(tr(languages[r.meta.from]||r.meta.from))+(r.meta.from===r.meta.to||r.meta.to==='other'?'':(r.meta.bidirectional?' ↔ ':' → ')+(tr(languages[r.meta.to]||r.meta.to)))+' · '+tr(r.meta.type==='other'?r.format:types[r.meta.type]||r.meta.type)+(r.status==='ready'?'':' · '+(states[r.status]||r.status))));
         read.replaceChildren();read.className='pd-catalog-open';read.setAttribute('aria-label',tr('Открыть словарь: ')+r.name);
         const img=title.querySelector('img');if(img)read.append(img);read.append(catalogTitle);
         on.replaceChildren(checked,el('i'));on.className='pd-catalog-toggle';checked.setAttribute('aria-label',tr('Включить ')+r.name);checked.disabled=r.status!=='ready';
         const moreDetails=btn('⋯',()=>{populateMetadata();details.open=!details.open;moreDetails.setAttribute('aria-expanded',String(details.open));});moreDetails.className='pd-catalog-more';moreDetails.setAttribute('aria-label',tr('Свойства: ')+r.name);moreDetails.setAttribute('aria-expanded','false');
         details.classList.add('pd-catalog-details');details.append(sub,pair,favorite,pencil);row.append(read,on,moreDetails);card.append(row,details);
         read.title=r.name;
       }else card.append(title,pair,sub,primary,details);
       result.insertBefore(card,more.parentElement===result?more:null);
     }
     shown+=batch;if(shown<filtered.length)result.append(more);else more.remove();
   }
   const index=returnId?filtered.findIndex(r=>r.id===returnId):-1;
   append(Math.max(80,Math.ceil((index+1)/80)*80));
 }
 search.oninput=()=>render();for(const node of [language,target,type,filter,group])node.onchange=()=>{if(node===group)editor.hidden=true;render();};
 dialog.querySelector<HTMLButtonElement>('.library-close')!.onclick=()=>dialog.close();
 dialog.querySelector<HTMLButtonElement>('.library-duplicates')!.onclick=()=>{dialog.close();actions.duplicates();};
 dialog.addEventListener('click',e=>{if(!platinum&&e.target===dialog)dialog.close();});
 function open(){stopPanel();refreshCollections();if(browseId)void browse(browseId,offset);else{mode(false);render();}showLibrary();if(!browseId&&!platinum)search.focus();}
 return {open,diagnostics,openSmart(){browseId='';request++;clearTimeout(browseTimer);open();smart.open();},openList(){browseId='';request++;clearTimeout(browseTimer);open();},openSource(id:string){returnTo=undefined;if(!rows().some(r=>r.id===id&&r.status==='ready'))return;refreshCollections();prefix='';showLibrary();void browse(id);}};
}
