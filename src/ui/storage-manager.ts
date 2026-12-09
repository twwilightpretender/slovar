import {canManageCloud,changeCloudStorage,inspectCloudStorage,type CloudStorageLibrary,type CloudStorageRow} from '../storage/cloud';
import {tr,uiEnglish} from './locale';
import {coverById} from './platinum-covers';
import './storage-manager.css';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text:string,fn:()=>void,cls='chip')=>Object.assign(el('button',text),{type:'button',className:cls,onclick:fn});
const fmt=(n:number)=>{if(n<1024)return n+' '+tr('Б');const unit=n>=1073741824?1073741824:n>=1048576?1048576:1024;return new Intl.NumberFormat(uiEnglish()?'en':'ru',{maximumFractionDigits:n>=1073741824?2:1}).format(n/unit)+' '+tr(unit===1073741824?'ГБ':unit===1048576?'МБ':'КБ');};
const states={downloaded:'Скачан',partial:'Неполная загрузка',removed:'Удалён с устройства',missing:'Не скачан'} as const;
interface LocalInfo {count:number;bytes:number;name:string}
interface Actions {
 activeLink:()=>string;
 local:()=>LocalInfo|undefined;
 name:(row:CloudStorageRow,link:string)=>string;
 changed:(link:string)=>Promise<void>;
 sync:(link:string)=>void;
 busy:()=>boolean;
}

export function attachStorageManager(actions:Actions){
 const dialog=el('dialog');dialog.id='storage-manager';dialog.setAttribute('aria-labelledby','storage-title');
 const head=el('div');head.className='workspace-dialog-head';const title=el('h2',tr('Локальное хранилище'));title.id='storage-title';
 const close=button(tr('Закрыть'),()=>{if(!busy)dialog.close();});head.append(title,close);
 const hint=el('p',tr('Управляйте скачанными копиями в этом браузере. Оригиналы в облаке, книги, карточки и настройки не удаляются.'));hint.className='sm-hint';
 const summary=el('div');summary.className='sm-summary';
 const local=el('p');local.className='sm-local';
 const toolbar=el('div');toolbar.className='sm-toolbar';
 const library=el('select');library.id='sm-library';library.setAttribute('aria-label',tr('Скачанная библиотека'));
 const refresh=button(tr('Обновить список'),()=>void load());refresh.id='sm-refresh';
 const sync=button(tr('Обновить из облака'),()=>{const l=current();if(l&&!busy&&!actions.busy()){dialog.close();actions.sync(l.link);}});sync.id='sm-sync';
 toolbar.append(library,refresh,sync);
 const filters=el('div');filters.className='sm-toolbar';
 const search=el('input');search.type='search';search.id='sm-search';search.placeholder=tr('Название или путь…');search.setAttribute('aria-label',tr('Поиск по библиотеке'));
 const state=el('select');state.id='sm-state';state.setAttribute('aria-label',tr('Состояние'));
 for(const [v,t] of [['',tr('Все')],['downloaded',tr('Скачан')],['removed',tr('Удалён с устройства')],['incomplete',tr('Неполная загрузка')]])state.add(new Option(t,v));
 const sort=el('select');sort.id='sm-sort';sort.setAttribute('aria-label',tr('Сортировка'));
 sort.add(new Option(tr('По размеру'), 'size'));sort.add(new Option(tr('По названию'),'name'));
 filters.append(search,state,sort);
 const bar=el('div');bar.className='sm-selection';
 const pick=button(tr('Выбрать видимые'),()=>{for(const r of visible())if(selectable(r))selected.add(r.id);render();});pick.id='sm-select-visible';
 const none=button(tr('Снять выбор'),()=>{selected.clear();render();});none.id='sm-none';
 const selection=el('span');selection.id='sm-selected';selection.setAttribute('aria-live','polite');
 bar.append(pick,none,selection);
 const list=el('div');list.id='sm-list';list.className='sm-list';
 const info=el('p');info.className='sm-hint';info.id='sm-info';
 const status=el('p');status.className='sm-status';status.id='sm-status';status.setAttribute('role','status');
 const foot=el('div');foot.className='sm-footer';
 const remove=button(tr('Удалить копии'),()=>void change('remove'),'chip sm-danger');remove.id='sm-remove';
 const restore=button(tr('Вернуть и скачать'),()=>void change('restore'),'chip');restore.id='sm-restore';
 foot.append(remove,restore);
 dialog.append(head,hint,summary,local,toolbar,filters,bar,list,info,status,foot);document.body.append(dialog);
 let libraries:CloudStorageLibrary[]=[],selected=new Set<string>(),busy=false,request=0,estimate:StorageEstimate|undefined,persisted:boolean|undefined;
 const current=()=>libraries.find(l=>l.link===library.value);
 const display=(r:CloudStorageRow)=>actions.name(r,current()?.link??'');
 const selectable=(r:CloudStorageRow)=>r.paths.includes(r.id);
 const chosen=()=>current()?.rows.filter(r=>selected.has(r.id))??[];
 function visible(){
  const q=search.value.trim().toLocaleLowerCase();
  return (current()?.rows??[]).filter(r=>(!q||(display(r)+' '+r.id).toLocaleLowerCase().includes(q))&&(!state.value||(state.value==='incomplete'?(r.state==='partial'||r.state==='missing'):r.state===state.value))).sort((a,b)=>sort.value==='size'?b.bytes-a.bytes||display(a).localeCompare(display(b)):display(a).localeCompare(display(b)));
 }
 function stat(label:string,value:string){const box=el('div');box.append(el('small',label),el('strong',value));return box;}
 function render(){
  const lib=current(),total=libraries.reduce((n,l)=>n+l.bytes,0);
  summary.replaceChildren(stat(tr('Скачанные библиотеки'),fmt(total)),stat(tr('Данные сайта (оценка)'),estimate?.usage!==undefined?fmt(estimate.usage):'—'),stat(tr('Доступно сайту (оценка)'),estimate?.quota!==undefined&&estimate.usage!==undefined?fmt(Math.max(0,estimate.quota-estimate.usage)):'—'));
  if(estimate?.quota&&estimate.usage!==undefined){const meter=el('progress');meter.max=estimate.quota;meter.value=Math.min(estimate.usage,estimate.quota);meter.setAttribute('aria-label',tr('Доля занятой квоты'));summary.append(meter);}
  const l=actions.local();
  local.hidden=!l;local.textContent=l?tr('Папка на компьютере')+': '+l.name+' · '+l.count+' · '+fmt(l.bytes)+'. '+tr('Эти файлы не занимают место скачанных копий.'):'';
  const rows=visible(),editable=canManageCloud()&&!busy&&!actions.busy();
  list.replaceChildren();
  for(const r of rows){
   const row=el('label');row.className='sm-row';row.dataset.source=r.id;row.dataset.state=r.state;
   const check=el('input');check.type='checkbox';check.checked=selected.has(r.id);check.disabled=busy||!selectable(r);check.setAttribute('aria-label',display(r));
   check.onchange=()=>{if(check.checked)selected.add(r.id);else selected.delete(r.id);updateButtons();};
   const text=el('span');text.className='sm-name';text.append(el('strong',display(r)),el('small',tr(states[r.state])),el('small',r.id));
   const metrics=el('span');metrics.className='sm-size';metrics.append(el('strong',fmt(r.bytes)),el('small',tr('На устройстве')));if(r.state!=='downloaded')metrics.append(el('small',tr('Размер известных файлов')+': '+fmt(r.expected)));
   row.append(check);if(document.documentElement.dataset.platinum){const img=el('img');img.className='pd-cover';img.alt='';img.src=coverById(r.id);row.append(img);}row.append(text,metrics);list.append(row);
  }
  if(!rows.length)list.append(el('p',tr(lib?'Нет словарей по этому фильтру.':'Скачанных библиотек в этом хранилище нет.')));
  info.textContent=(lib?lib.rows.length+' '+tr('словарей в списке')+' · '+tr('Общие и прочие файлы')+': '+fmt(lib.otherBytes)+'. ':'')+(persisted===false?tr('Браузер может освободить хранилище автоматически.')+' ':'')+tr('Удалённые копии не скачиваются при обычном обновлении. Общие ресурсы не удаляются.')+' '+tr('Квота сайта — оценка браузера, а не свободное место устройства.');
  if(!canManageCloud())info.textContent+=' '+tr('В этом браузере доступен только просмотр хранилища.');
  library.disabled=busy||!libraries.length;refresh.disabled=busy;sync.disabled=!lib||busy||actions.busy();close.disabled=busy;search.disabled=busy;state.disabled=busy;sort.disabled=busy;pick.disabled=busy||!rows.some(selectable);none.disabled=busy||!selected.size;
  if(!editable&&actions.busy())status.textContent=tr('Сначала завершите текущее обновление облака.');
  updateButtons();
 }
 function updateButtons(){
  const rows=chosen(),editable=canManageCloud()&&!busy&&!actions.busy();
  const restoring=rows.length>0&&rows.every(r=>r.state==='removed');
  selection.textContent=rows.length+' '+tr('выбрано')+' · '+(restoring?tr('К загрузке (известный размер)')+': '+fmt(rows.reduce((n,r)=>n+r.expected,0)):tr('На устройстве')+': '+fmt(rows.reduce((n,r)=>n+r.bytes,0)));
  remove.disabled=!editable||!rows.length||rows.some(r=>!selectable(r)||r.state==='removed'&&r.bytes===0);
  restore.disabled=!editable||!rows.length||rows.some(r=>!selectable(r)||r.state!=='removed');
  none.disabled=busy||!selected.size;
 }
 async function load(message='',preferActive=false){
  const mine=++request,previous=library.value;busy=true;status.textContent=tr('Проверяю хранилище…');render();
  try{
   const broken:string[]=[];const [items,e,p]=await Promise.all([inspectCloudStorage(name=>broken.push(name)),navigator.storage?.estimate?.().catch(()=>undefined),navigator.storage?.persisted?.().catch(()=>undefined)]);
   if(mine!==request)return;
   libraries=items;estimate=e;persisted=p;
   library.replaceChildren(...items.map(l=>new Option(l.name+' · '+fmt(l.bytes),l.link)));
   library.value=[...(preferActive?[actions.activeLink(),previous]:[previous,actions.activeLink()]),items[0]?.link].find(k=>items.some(l=>l.link===k))??'';
   selected.clear();status.textContent=[message,broken.length?tr('Не удалось прочитать отдельные библиотеки: ')+broken.join(', '):''].filter(Boolean).join(' · ');
  }catch(e){if(mine===request){libraries=[];selected.clear();library.replaceChildren();status.textContent=tr('Не удалось прочитать хранилище: ')+String(e);}}
  finally{if(mine===request){busy=false;render();}}
 }
 async function change(action:'remove'|'restore'){
  const lib=current(),rows=chosen();if(!lib||busy||actions.busy()||!rows.length)return;
  const isRemove=action==='remove';
  if(!(isRemove?!remove.disabled:!restore.disabled))return;
  const question=isRemove?tr('Удалить выбранные копии только с этого устройства?')+'\n'+rows.length+' · '+fmt(rows.reduce((n,r)=>n+r.bytes,0))+'\n'+tr('Оригиналы, карточки и настройки останутся.'):tr('Вернуть выбранные словари и запустить обновление библиотеки?')+'\n'+tr('Для скачивания потребуется интернет. Другие изменения в облаке также будут синхронизированы.');
  const preview=rows.slice(0,8).map(r=>'• '+display(r)).join('\n')+(rows.length>8?'\n… +'+(rows.length-8):'');
  if(!confirm(question+'\n\n'+preview))return;
  busy=true;status.textContent=tr('Изменяю хранилище…');render();
  try{
   const result=await changeCloudStorage(lib.link,lib.token,rows.map(r=>r.id),action);
   if(isRemove){
    let message=tr('Освобождено: ')+fmt(result.freed);
    if(result.failed.length)message+=' · '+tr('Часть файлов не удалось удалить: ')+result.failed.length;
    try{await actions.changed(lib.link);}catch(e){message+=' · '+tr('Не удалось обновить открытый список: ')+String(e);}
    await load(message);
   }else{busy=false;dialog.close();actions.sync(lib.link);}
  }catch(e){await load(tr('Операция остановлена: ')+String(e));}
  finally{busy=false;if(dialog.open)render();}
 }
 library.onchange=()=>{selected.clear();render();};search.oninput=render;state.onchange=render;sort.onchange=render;
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>{request++;busy=false;});
 return {open(){if(dialog.open)return;dialog.showModal();void load('',true);}};
}
