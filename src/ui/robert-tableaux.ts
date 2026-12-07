import {tableauTitle,type TableauIndex} from '../core/robert-tableaux';
export type TableauSource={id:string;name:string};
export type TableauLookup={generation:()=>number|undefined;sources:()=>TableauSource[];load:(id:string)=>Promise<TableauIndex>;open:(id:string,entry:number,h:string,title:string,generation:number,current:()=>boolean)=>Promise<void>};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text:string,fn:()=>void)=>Object.assign(el('button',text),{type:'button',className:'fr-action',onclick:fn});
const fold=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').replace(/’/g,"'");
/** Runs on sanitized markup only, and never invents a target for other references. */
export function linkTableaux(body:string){
 const doc=new DOMParser().parseFromString(body,'text/html');
 for(const p of doc.querySelectorAll('p.m3')){
  if(!/^\s*➪\s*tableau\s+/i.test(p.textContent||''))continue;
  const b=[...p.querySelectorAll('b')].find(x=>x.textContent?.trim());
  if(!b)continue;
  const title=tableauTitle(b.textContent||'');if(!title||title.length>240)continue;
  const a=el('a');a.href='#';a.dataset.tableau=title;a.className='robert-tableau-link';a.title='Открыть реконструированный указатель';
  b.replaceWith(a);a.append(b);
 }
 return doc.body.innerHTML;
}
export function attachTableaux(root:HTMLElement,lookup:TableauLookup,initial?:{id:string;title:string}){
 const head=el('h3','Tableaux du Grand Robert');head.lang='fr';
 const note=el('p','Реконструированные указатели: слова, чьи статьи отсылают к данной таблице. Это не оригинальные таблицы Grand Robert; пояснения, полнота и исходный порядок неизвестны.');note.className='fr-note';
 const status=el('p');status.setAttribute('role','status');
 const generation=lookup.generation(),sources=lookup.sources();root.replaceChildren(head,note,status);
 if(generation===undefined||!sources.length){status.textContent='Подключите GrandRobert.mdx и дождитесь индексации словаря.';return;}
 const source=el('select');source.setAttribute('aria-label','Издание Grand Robert');
 for(const s of sources)source.add(new Option(s.name,s.id));
 if(initial&&sources.some(s=>s.id===initial.id))source.value=initial.id;
 if(sources.length>1)root.append(source);
 const search=el('input');search.type='search';search.placeholder='Название таблицы или слово…';search.setAttribute('aria-label','Поиск по таблицам');search.className='tableaux-search';
 const list=el('div');list.className='tableaux-list';
 const detail=el('div');detail.className='tableaux-detail';detail.hidden=true;
 root.append(search,list,detail);
 let request=0,index:TableauIndex|undefined,page=0;const limit=100;
 const current=()=>root.isConnected&&generation===lookup.generation()&&lookup.sources().some(s=>s.id===source.value);
 const checkCurrent=()=>{if(current())return true;status.textContent='Библиотека изменилась. Откройте Tableaux заново.';return false;};
 function renderList(){
  if(!index||!checkCurrent())return;
  detail.hidden=true;list.hidden=false;search.hidden=false;
  const q=fold(search.value.trim());
  const groups=index.groups.filter(g=>!q||fold(g.title).includes(q)||g.words.some(w=>fold(w.h).includes(q)));
  list.replaceChildren();
  status.textContent=groups.length+' из '+index.groups.length+' указателей'+(index.failed?' · Не прочитано записей: '+index.failed:'');
  for(const g of groups){const b=button(g.title,()=>openGroup(g.title));b.classList.add('tableaux-group');b.append(el('small',String(g.words.length)));list.append(b);}
 }
 function openGroup(title:string){
  if(!checkCurrent())return;
  const g=index?.groups.find(g=>g.title===title);if(!g){status.textContent='Отсылка не найдена в реконструированном индексе.';return;}
  page=0;list.hidden=true;search.hidden=true;detail.hidden=false;
  const heading=el('h4',g.title);heading.lang='fr';
  const filter=el('input');filter.type='search';filter.placeholder='Фильтр слов…';filter.setAttribute('aria-label','Фильтр слов таблицы');filter.className='tableaux-search';
  const words=el('div');words.className='tableaux-words';
  const more=button('Показать ещё',()=>{page++;renderWords(false);});
  function renderWords(reset=true){
   if(!checkCurrent())return;
   if(reset){page=0;words.replaceChildren();}
   const matching=g!.words.filter(w=>fold(w.h).includes(fold(filter.value.trim())));
   for(const w of matching.slice(page*limit,(page+1)*limit)){
    const b=button(w.h,()=>{if(!checkCurrent())return;const id=source.value,token=request;void lookup.open(id,w.entry,w.h,title,generation!,()=>current()&&request===token&&!root.closest('#fr-panel')?.hasAttribute('hidden')).catch(e=>{status.textContent=String(e);});});b.lang='fr';words.append(b);
   }
   more.hidden=(page+1)*limit>=matching.length;
   status.textContent=matching.length+' из '+g!.words.length+' слов · реконструкция по отсылкам';
  }
  filter.oninput=()=>renderWords();
  detail.replaceChildren(button('← Все указатели',renderList),heading,filter,words,more);renderWords();
 }
 async function load(title?:string){
  if(!checkCurrent())return;
  const token=++request;index=undefined;list.replaceChildren();detail.replaceChildren();detail.hidden=true;list.hidden=false;search.hidden=false;search.value='';status.textContent='Строю локальный индекс отсылок…';search.disabled=true;
  try{const data=await lookup.load(source.value);if(token!==request||!current())return;index=data;search.disabled=false;renderList();if(title)openGroup(title);}
  catch(e){if(token===request&&root.isConnected){status.textContent='Не удалось построить индекс: '+String(e);list.append(button('Повторить',()=>void load(title)));}}
 }
 search.oninput=renderList;source.onchange=()=>void load();
 void load(initial?.title);
}
