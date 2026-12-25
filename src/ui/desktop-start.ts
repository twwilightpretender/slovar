import {label as t} from './reader-appearance';
import {itemsOf} from './reader-shelf';
import {coverArt} from './reader-shelf-art';
import {marks} from './book-words';
import {collectCoverage} from '../core/coverage';
import {rankReading} from '../core/reading-picks';
import {localDay} from '../core/flashcards';
import type {Edition} from '../editions';
import type {attachReader} from './reader';
import {libraryKey,parseReaderLibrary,textKey} from './reader-files';
import {readerStorage} from './reader-storage';
import {globalFind} from './desktop-find';
import './desktop-start.css';

type Reader=Awaited<ReturnType<typeof attachReader>>;
interface Actions {
  panel:(id:string,title:string)=>HTMLDialogElement;
  getReader:()=>Promise<Reader>;
  showShelf:(view:'books'|'stats')=>Promise<void>;
  showBooks:(id?:string)=>Promise<void>;
  leave:()=>void;
  lookup:(text:string)=>Promise<{heading:string;source:string;text:string}[]|null>;
  showEntry:(text:string)=>void;
  reviewOne?:(id:string)=>void;
}
const names:Record<string,string>={'Басни':'Fables','Природа':'Nature','Готика':'Gothic','Детективы':'Mystery','Философия':'Philosophy','Сказки':'Fairy tales','Поэзия':'Poetry',
  'Город':'City life','Путешествия':'Travel','Наука':'Science','Искусство':'Art','Мастерская':'Crafts'};
export const genreLabel=(theme:string)=>t(theme,names[theme]??theme);
const levels=['A1','A2','B1','B2','C1','C2'];
export function readingMinutes(text:string,level:string){
  const words=text.match(/[\p{L}\p{M}]+/gu)?.length??0;
  return Math.max(1,Math.ceil(words/[50,60,75,90,110,120][Math.max(0,levels.indexOf(level))]));
}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',cls=''){
  return Object.assign(document.createElement(tag),{textContent:text,className:cls});
}
function choice(id:string,name:string,opts:[string,string][],value=''){
  const wrap=el('label',name),field=el('select');
  field.id=id;
  for(const [key,label] of opts)field.add(new Option(label,key));
  if(opts.some(([k])=>k===value))field.value=value;
  wrap.append(field);
  return {wrap,field};
}
function load(key:string):Record<string,string>{
  try{const item=JSON.parse(localStorage.getItem('platinum-'+key+'-v1')??'{}');return item&&typeof item==='object'?item:{};}catch{return {};}
}
function save(key:string,value:Record<string,string>){
  try{localStorage.setItem('platinum-'+key+'-v1',JSON.stringify(value));return true;}catch{return false;}
}
const picksCache=new WeakMap<Edition,ReturnType<typeof rankReading>>();
async function coverage(e:Edition,known:Set<string>){
  if(!known.size)return 0;
  let rows=picksCache.get(e);
  if(!rows){
    rows=rankReading(await collectCoverage([{title:e.title,text:e.text}]),e.language);
    picksCache.set(e,rows);
  }
  let all=0,matched=0;
  for(const row of rows){all+=row.count;if(known.has(row.word))matched+=row.count;}
  return all?Math.floor(100*matched/all):0;
}
function dayOrder(id:string){
  let n=1;
  for(const c of id+localDay())n=Math.imul(n^c.charCodeAt(0),16777619);
  return (n>>>0)/4294967296;
}

export function desktopStart(a:Actions){
  const discoverBox=a.panel('pd-discover',t('Что почитать сегодня?','What to read today'));
  const config=a.panel('pd-customize',t('Стартовый экран','Start screen'));
  const everywhere=globalFind(a);
  const rec=load('discover');
  const pref=load('start');
  const languages=choice('discover-lang',t('Язык','Language'),[['',t('Любой','Any')],['en','English'],['fr','Français'],['de','Deutsch']],rec.lang);
  const level=choice('discover-level',t('Уровень','Level'),[['',t('По словарю','Automatic')],...levels.map(l=>[l,l] as [string,string])],rec.level);
  const duration=choice('discover-time',t('Время','Time'),[1,2,5,10,20].map(n=>[String(n),n+t(' мин',' min')]),rec.time??'5');
  const formats=el('div','','pj-filters'),grid=el('div','','pj-grid');
  const summary=el('p','','pj-caption'),more=el('button',t('Ещё варианты','Other suggestions'));
  const all=el('button',t('Все 200 текстов','All 200 texts'),'pt-primary'),buttons=el('div','','pt-buttons');
  const body=el('div','','pt-body');
  formats.append(languages.wrap,level.wrap,duration.wrap);
  buttons.append(all,more);body.append(formats,summary,grid,buttons);
  discoverBox.append(body);summary.setAttribute('role','status');
  all.onclick=()=>{discoverBox.close();void a.showBooks();};
  let generation=0,offset=0;
  function failed(e:unknown){alert(e instanceof Error?e.message:String(e));}
  async function recommend(next=false){
    const token=++generation;
    if(!next)offset=0;
    const time=duration.field.value,lang=languages.field.value,skill=level.field.value;
    save('discover',{lang,level:skill,time});
    const live=()=>discoverBox.open&&generation===token;
    more.disabled=true;summary.textContent=t('Подбираем тексты…','Choosing stories…');grid.replaceChildren();
    const {editions}=await import('../editions');
    const known=new Map<string,Set<string>>(),read=new Set<string>();
    let warning=false;
    try{
      const library=parseReaderLibrary(readerStorage.getItem(libraryKey));
      for(const row of itemsOf(library,()=>{warning=true;}))if(row.state.finished&&row.state.edition)read.add(row.state.edition);
    }catch{warning=true;}
    const ranked:{book:Edition;score:number;minutes:number;familiar:number;marked:number}[]=[];
    for(const book of editions){
      if(!live())return;
      if(lang&&book.language!==lang||skill&&book.level!==skill)continue;
      const minutes=readingMinutes(book.text,book.level);
      if(minutes>Number(time))continue;
      if(!known.has(book.language)){
        try{known.set(book.language,marks('reader-known-v1:'+book.language));}
        catch{warning=true;known.set(book.language,new Set());}
      }
      const words=known.get(book.language)!;
      const familiar=await coverage(book,words);
      const target=skill?levels.indexOf(skill):Math.min(5,Math.floor(Math.log2(1+words.size/100)));
      const mismatch=Math.abs(target-levels.indexOf(book.level));
      const score=(read.has(book.id)?100:0)+mismatch*6+
        (words.size?Math.abs(familiar-90)*.18:0)+Math.abs(minutes-Number(time))*.9+dayOrder(book.id);
      ranked.push({book,minutes,familiar,score,marked:words.size});
    }
    if(!live())return;
    ranked.sort((x,y)=>x.score-y.score);
    if(next)offset=offset+3>=ranked.length?0:offset+3;
    more.disabled=ranked.length<=3;
    summary.textContent=(warning?t('Не все отметки доступны. ','Some marks unavailable. '):'')+
      (!ranked.length?t('Попробуйте другой уровень или увеличьте время.','Try another level or allow more time.'):
      t('По отметкам «Знаю» и прочитанным книгам. Время и уровень примерные.','Based on known words and completed books. Reading time and level are estimates.'));
    for(const item of ranked.slice(offset,offset+3)){
      const {book,minutes,familiar,marked}=item;
      const b=el('button','','pj-pick');b.dataset.id=book.id;
      b.append(coverArt(book.title,book.author,editions.indexOf(book)),el('b',book.language.toUpperCase()+' · '+book.level+' · '+minutes+t(' мин',' min')),
        el('span',genreLabel(book.theme)),el('small',read.has(book.id)?t('Прочитано','Read'):
          marked?t('Знаю ','Known ')+familiar+'%':t('Без отметок','No marks')));
      b.onclick=()=>{discoverBox.close();void a.showBooks(book.id).catch(failed);};
      grid.append(b);
    }
  }
  const refresh=(next=false)=>void recommend(next).catch(e=>{summary.textContent=String(e);});
  for(const {field} of [languages,duration,level])field.onchange=()=>refresh();
  more.onclick=()=>refresh(true);
  function discover(){if(!discoverBox.open)discoverBox.showModal();refresh();}
  async function continueBook(){
    const reader=await a.getReader(),library=reader.snapshot();
    if(!library)throw Error(t('Сначала завершите импорт книги.','Finish importing the book first.'));
    const selected=library.documents.find(d=>d.id===library.active);
    const list=itemsOf(library,()=>{}).sort((a,b)=>b.state.updated-a.state.updated);
    const target=selected&&(selected.book||readerStorage.getItem(textKey(selected.id))?.trim())?selected.id:list[0]?.target;
    if(!target){discover();return;}
    a.leave();
    if(!await reader.openDocument(target))await a.showShelf('books');
  }
  const commands={continueBook,discover,everywhere};
  const titles={
    continueBook:['Продолжить чтение','Resume reading'],
    discover:['Что почитать?','Discover'],
    everywhere:['Найти везде','Find everywhere']
  };
  const labels=Object.keys(titles) as (keyof typeof titles)[];
  const target=choice('start-target',t('При запуске открывать','Open on launch'),[
    ['menu',t('Главное меню','Main menu')],['continueBook',t('Продолжить чтение','Resume reading')],
    ['discover',t('Что почитать?','Discover')],['shelf',t('Мои книги','My books')],
    ['cards',t('Карточки слов','Flashcards')],['search',t('Словари','Dictionaries')],['everywhere',t('Найти везде','Find everywhere')]
  ],pref.target);
  const settings=el('div','','pt-body'),apply=el('button',t('Сохранить','Save'),'pt-primary');
  settings.append(target.wrap,el('p',t('Быстрые действия в главном меню','Shortcuts in the main menu')));
  const toggles=labels.map(key=>{
    const box=el('input');box.type='checkbox';box.id='start-'+key;
    const item=el('label');item.append(box,' ',t(titles[key][0],titles[key][1]));settings.append(item);
    return {box,key};
  });
  settings.append(apply);config.append(settings);
  function customize(){
    if(config.open)return;
    target.field.value=pref.target||'menu';
    for(const {box,key} of toggles)box.checked=pref[key]!=='off';
    config.showModal();
  }
  function draw(main:HTMLElement,en:boolean){
    let bar=main.querySelector<HTMLElement>('.pj-shortcuts');
    if(!bar){bar=el('div','','pj-shortcuts');main.querySelector('p')?.after(bar);}
    bar.replaceChildren();
    for(const key of labels){
      if(pref[key]==='off')continue;
      const b=el('button',titles[key][en?1:0]);b.dataset.shortcut=key;
      b.onclick=()=>void Promise.resolve(commands[key]()).catch(failed);
      bar.append(b);
    }
    const edit=el('button','⚙');edit.id='start-edit';edit.title=en?'Start screen':'Стартовый экран';
    edit.setAttribute('aria-label',edit.title);edit.onclick=customize;bar.append(edit);
  }
  const current=()=>{
    const host=document.querySelector<HTMLElement>('#pd-launcher .pd-launch-main');
    if(host)draw(host,host.closest('dialog')?.lang==='en');
  };
  apply.onclick=()=>{
    const change:Record<string,string>={target:target.field.value};
    for(const {box,key} of toggles)change[key]=box.checked?'on':'off';
    if(!save('start',change)){alert(t('Не удалось сохранить настройки.','Settings could not be saved.'));return;}
    Object.assign(pref,change);config.close();current();
  };
  window.addEventListener('platinum-draw-shortcuts',e=>{
    const {main,lang}=(e as CustomEvent).detail;draw(main,!!lang);
  });
  current();
  async function start(){
    if(pref.target==='shelf')return a.showShelf('books');
    if(pref.target==='search'||pref.target==='cards'){
      document.querySelector<HTMLButtonElement>('#pd-launcher [data-pd-action='+pref.target+']')?.click();
    }else if(labels.includes(pref.target as keyof typeof titles))await commands[pref.target as keyof typeof titles]();
  }
  return {...commands,customize,start};
}
