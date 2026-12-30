import {uiEnglish} from './locale';
import './settings-groups.css';

const titles={
 dictionaries:['Словари','Dictionaries'], reading:['Чтение','Reading'],
 appearance:['Оформление','Appearance'], data:['Данные','Data'], help:['Справка','Help']
};
type Group=keyof typeof titles;

// Some panels are added after boot (desktop, private reading, updates). Keep
// their DOM in place and their values intact when switching between groups.
export function groupSettings(dialog:HTMLDialogElement,privateMode:boolean){
 const en=uiEnglish();
 const text=(ru:string,eng:string)=>en?eng:ru;
 const reading=document.createElement('section');
 reading.dataset.settings='reading';
 const article=dialog.querySelector('#article-settings')!;
 article.closest('section')!.after(reading);
 reading.append(article,dialog.querySelector('#unifont')!.closest('.srow')!,dialog.querySelector('#unicolor')!.closest('.srow')!);
 const help=dialog.querySelector<HTMLElement>('[data-settings=help]')!;
 const link=dialog.querySelector<HTMLAnchorElement>('#helplink')!;
 const dictionaries=dialog.querySelector<HTMLElement>('[data-settings=dictionaries]')!;
 if(privateMode){
   link.closest('.srow')!.remove();
   const guide=document.createElement('p');
   guide.textContent=text('Откройте «Поиск» и введите слово. В «Библиотеке» можно выбрать источники и язык поиска. Чтобы снова увидеть все источники, сбросьте фильтры.',
     'Open Search and type a word. Use Library to choose sources and the search language. Reset filters to see all sources again.');
   help.append(guide);
   const info=document.createElement('p');
   info.textContent=text('Словари подключены на сервере. Добавить папку или облачную ссылку можно в локальной версии.',
     'Dictionaries are provided by the server. Use the local version to add a folder or cloud link.');
   dictionaries.querySelector('h3')!.after(info);
   for(const node of dialog.querySelectorAll('#folder,#cloud,#dups,#diag'))node.closest<HTMLElement>('.srow')!.hidden=true;
 }else if(en&&import.meta.env.MODE!=='desktop')link.textContent='Open guide (RU)';
 const nav=document.createElement('div');
 nav.className='settings-groups';
 nav.setAttribute('role','group');
 nav.setAttribute('aria-label',text('Разделы настроек','Settings categories'));
 dialog.querySelector('.sethead')!.after(nav);
 let current:Group='dictionaries';
 function select(group:Group){
   current=group;
   for(const panel of dialog.querySelectorAll<HTMLElement>(':scope > section,:scope > .reader-local-notice')){
     const id=panel.dataset.settings||(panel.matches('.reader-local-notice')?'reading':'data');
     panel.hidden=id!==group;
   }
   for(const button of nav.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.group===group));
   dialog.scrollTop=0;
 }
 for(const key of Object.keys(titles) as Group[]){
   const button=document.createElement('button');
   button.type='button';button.textContent=titles[key][Number(en)];button.dataset.group=key;
   button.onclick=()=>select(key);nav.append(button);
 }
 // Reconcile late panel insertions without reacting to form input.
 new MutationObserver(()=>select(current)).observe(dialog,{childList:true});
 return ()=>{
   const diagnostics=dialog.querySelector<HTMLElement>('[data-settings=data]')!;
   const empty=privateMode&&!diagnostics.querySelector('[data-counter-control]');
   const button=nav.querySelector<HTMLButtonElement>('[data-group=data]')!;
   button.hidden=empty&&!dialog.querySelector(':scope > section:not([data-settings])');
   select('dictionaries');
 };
}
