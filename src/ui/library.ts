import { languages,types,type Metadata } from './library-meta';
import { roleLabels,type SourceRole } from './thesaurus';
import { collections,collection,createCollection,removeCollection } from './library-collections';
export interface LibraryRow {id:string;name:string;format:string;folder:string;count?:number;bytes:number;status:string;enabled:boolean;favorite:boolean;role:SourceRole;meta:Metadata;manual:boolean}
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function select(options:Record<string,string>,value:string,label:string){
 const node=el('select');node.setAttribute('aria-label',label);
 for(const [v,t] of Object.entries(options))node.add(new Option(t,v));node.value=value;return node;
}
function btn(label:string,fn:()=>void){return Object.assign(el('button',label),{type:'button',className:'chip',onclick:fn});}
export function attachLibrary(dialog:HTMLDialogElement,rows:()=>LibraryRow[],actions:{
 metadata:(id:string,m?:Metadata)=>boolean;role:(id:string,r:SourceRole)=>boolean;enabled:(id:string,on:boolean)=>void;favorite:(id:string)=>void;duplicates:()=>void;activate:(id:string)=>void;collectionsChanged:()=>void
}){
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
 collectionBar.append(group,save,activate,remove);status.before(collectionBar);
 function render(){
   const all=rows(),q=search.value.toLowerCase().trim();
   const members=collection(group.value)?.members;
   const filtered=all.filter(r=>(!members||members.includes(r.id))&&(!q||(r.name+' '+r.id).toLowerCase().includes(q))&&(!language.value||r.meta.from===language.value)&&(!target.value||r.meta.to===target.value)&&(!type.value||r.meta.type===type.value)&&(!filter.value||(filter.value==='enabled'?r.enabled:filter.value==='disabled'?!r.enabled:filter.value==='favorite'?r.favorite:r.status==='error'||r.status==='skipped')));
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
       const title=el('h3',r.name),sub=el('p',r.format+' · '+(r.count===undefined?r.status:r.count.toLocaleString('ru')+' заголовков')+' · '+(r.bytes/1048576).toFixed(1)+' МБ');
       sub.className='fr-note';
       const path=el('small',r.id);path.className='library-path';
       const controls=el('div');controls.className='library-controls';
       const from=select(languages,r.meta.from,'Исходный язык: '+r.name),to=select(languages,r.meta.to,'Язык перевода: '+r.name),kind=select(types,r.meta.type,'Тип: '+r.name),role=select(roleLabels,r.role,'Назначение: '+r.name);
       const label=el('small',r.manual?'Уточнено вручную':'Автоматическая классификация · проверьте');
       const change=()=>{const ok=actions.metadata(r.id,{from:from.value,to:to.value,type:kind.value});label.textContent=ok?'Уточнено вручную':'Не удалось сохранить';};
       from.onchange=to.onchange=kind.onchange=change;
       role.onchange=()=>{if(!actions.role(r.id,role.value as SourceRole))label.textContent='Не удалось сохранить назначение';};
       const checked=el('input');checked.type='checkbox';checked.checked=r.enabled;
       const on=el('label',' Включён');on.prepend(checked);checked.onchange=()=>actions.enabled(r.id,checked.checked);
       const favorite=btn(r.favorite?'★':'☆',()=>{actions.favorite(r.id);favorite.textContent=favorite.textContent==='★'?'☆':'★';});
       favorite.setAttribute('aria-label','Избранное: '+r.name);
       controls.append(from,to,kind,role,on,favorite,btn('Авто',()=>{actions.metadata(r.id);render();}));
       card.append(title,sub,path,controls,label);result.insertBefore(card,more.parentElement===result?more:null);
     }
     shown+=80;if(shown<filtered.length)result.append(more);else more.remove();
   }
   append();
 }
 search.oninput=render;for(const node of [language,target,type,filter,group])node.onchange=render;
 dialog.querySelector<HTMLButtonElement>('.library-close')!.onclick=()=>dialog.close();
 dialog.querySelector<HTMLButtonElement>('.library-duplicates')!.onclick=()=>{dialog.close();actions.duplicates();};
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 return {open(){refreshCollections();render();if(!dialog.open)dialog.showModal();search.focus();}};
}
