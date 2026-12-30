import {availableReader} from '../core/platinum-preferences';
import {label as t} from './reader-appearance';
import {bookLanguage} from '../linguistics/languages';
import {textKey,viewKey,defaultLibrary,type ReaderLibrary,type ReaderDocument} from './reader-files';
import {attachShelfStore,getPosition,changePosition,readActivity,shelfId} from './reader-shelf-store';
import {activitySummary,type ReadingTime,type ShelfPosition,type Period} from './reader-shelf-model';
import {readerStorage} from './reader-storage';
import {marks} from './book-words';
import {coverArt} from './reader-shelf-art';
import {estimate,type Difficulty} from './reader-shelf-score';
import './reader-shelf.css';

export interface ShelfReader {
  panel:HTMLElement;
  inView():ReaderDocument|undefined;
  snapshot():ReaderLibrary|undefined;
  visit(id:string):Promise<boolean>;
  importFile():void;
  report(message:string):void;
}
interface Item {
  id:string;docs:ReaderDocument[];title:string;author:string;
  target:string;format:string;lang:string;index:number;
  state:ShelfPosition;score?:Difficulty;scored?:boolean;
}

function el<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className=''){
  return Object.assign(document.createElement(tag),{textContent:text,className});
}
function button(text:string,id=''){
  return Object.assign(el('button',text),{type:'button',id});
}
function label(node:HTMLElement,text:string){
  node.setAttribute('aria-label',text);node.title=text;
}
function time(ms:number){
  const min=Math.floor(ms/60000);
  if(min<1)return Math.round(ms/1000)+t(' с',' s');
  if(min<60)return min+t(' мин',' min');
  return Math.floor(min/60)+t(' ч ',' h ')+(min%60)+t(' мин',' min');
}
function selectedLanguage(d:ReaderDocument){
  if(d.book)return bookLanguage(readerStorage.getItem('reader-book-language-v1:'+d.book.id)??d.book.language);
  const state=JSON.parse(readerStorage.getItem(viewKey(d.id))??'{}')??{};
  return state.classical==='grc'||state.classical==='la'?state.classical:state.english?'en':
    state.german?'de':state.french?'fr':'none';
}
export function itemsOf(library:ReaderLibrary,invalid:()=>void){
  const groups=new Map<string,ReaderDocument[]>();
  for(const d of library.documents){
    if(d.id==='legacy'&&d.title===defaultLibrary.documents[0].title&&!readerStorage.getItem(textKey(d.id)))continue;
    const id=shelfId(d);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id)!.push(d);
  }
  const result:Item[]=[];
  let index=0;
  for(const [id,docs] of groups){
    docs.sort((a,b)=>(a.book?.number??0)-(b.book?.number??0));
    const first=docs[0],book=first.book;
    const item:Item={
      id,docs,index:index++,title:book?.title??first.title,author:first.author??'',
      format:book?book.format==='pdf'?'PDF':'EPUB':'TXT',lang:'none',target:first.id,
      state:{progress:0,updated:0,finished:false}
    };
    try{
      const prior=getPosition(id);
      item.lang=selectedLanguage(first);
      if(book){
        const position=JSON.parse(readerStorage.getItem('reader-book-position-v1:'+id)??'null');
        const target=docs.find(d=>d.id===position?.documentId);
        if(target&&Number.isFinite(position.fraction)){
          item.target=target.id;
          item.state.progress=((target.book!.number-1)+Math.min(1,Math.max(position.fraction,0)))/docs.length;
        }
      }
      if(prior)item.state=prior;
    }catch{invalid();}
    result.push(item);
  }
  return result;
}

export function attachShelf(reader:ShelfReader){
  const store=attachShelfStore(reader.panel,reader.inView);
  const trigger=button(t('Полки','Shelves'),'reader-shelf-open');
  trigger.className='chip';trigger.setAttribute('aria-haspopup','dialog');
  reader.panel.querySelector('#reader-desktop-tabs')!.prepend(trigger);
  const box=el('dialog'),head=el('header'),body=el('div','','shelf-body');
  box.id='reader-shelf';
  const heading=el('h2',t('Мои книги','My books')),count=el('span','','shelf-count');
  heading.id='reader-shelf-title';box.setAttribute('aria-labelledby',heading.id);
  const tabs=el('div','','shelf-switch');
  const books=button(t('Полки','Shelves'),'reader-shelf-books'),stats=button(t('Статистика','Statistics'),'reader-shelf-stats');
  const close=button('×','reader-shelf-close');
  label(close,t('Закрыть','Close'));close.onclick=()=>box.close();
  tabs.append(books,stats);head.append(heading,count,tabs,close);
  const notice=el('div','','shelf-note');notice.hidden=true;notice.setAttribute('role','status');
  box.append(head,notice,body);document.body.append(box);
  const search=el('input');search.type='search';search.id='reader-shelf-search';search.maxLength=120;
  search.placeholder=t('Название или автор','Title or author');label(search,search.placeholder);
  const sort=el('select');sort.id='reader-shelf-sort';
  label(sort,t('Порядок книг','Sort books'));
  for(const [key,name] of [
    ['recent',t('Недавние','Recent')],['easy',t('Сначала проще','Easiest first')],
    ['title',t('По названию','By title')],['progress',t('По прогрессу','By progress')]
  ])sort.add(new Option(name,key));
  const filter=el('select');filter.id='reader-shelf-filter';
  label(filter,t('Выбрать полку','Filter shelf'));
  for(const [key,name] of [
    ['all',t('Все книги','All books')],['reading',t('Читаю','Reading')],['read',t('Прочитано','Finished')],
    ['en','English'],['fr','Français'],['de','Deutsch']
  ])filter.add(new Option(name,key));
  const add=button(t('+ Файл','+ File'),'reader-shelf-add');
  const starter=button(t('230 текстов с уроками','230 texts with lessons'),'reader-shelf-editions');
  add.onclick=()=>{box.close();reader.importFile();};
  function editions(id?:string){
    box.close();
    window.dispatchEvent(new CustomEvent('platinum-editions',{detail:id?{id}:undefined}));
  }
  starter.onclick=()=>editions();
  const toolbar=el('div','','shelf-controls'),stack=el('div','','shelf-stack');
  toolbar.append(search,filter,sort,add,starter);
  const hint=el('details','','shelf-hint');
  hint.append(el('summary',t('Как считаем знакомые вхождения','How known occurrences are counted')),
    el('p',t('Сначала проще — выше доля вхождений слов с отметкой «Знаю» в лексике для карточек. При равной доле выше книги с меньшим числом разных неотмеченных слов на 100 слов текста. Учитываются английский, французский и немецкий. Язык меняется в настройках чтения. Знак ≈ означает выборку из разных частей длинной книги.',
      'Easiest first ranks books by the frequency of words marked as known in the card vocabulary. Ties favour fewer distinct unmarked words per 100 words of text. English, French and German are supported. Set the text language in reader settings. ≈ marks a sample from different parts of a long book.')));
  let entries:Item[]=[],period:Period='week',generation=0,mode='books',page=0;
  const perPage=30;
  function warn(){
    notice.textContent=t('Часть данных полки недоступна. Проверьте свободное место и сохраните архив книг.','Some reading data is unavailable. Check available space and back up your books.');
    notice.hidden=false;
  }
  function open(view:'books'|'stats'='books'){
    reader.panel.hasAttribute('data-reader-settings-open')&&document.getElementById('reader-settings-toggle')?.click();
    store.pause();notice.hidden=true;
    try{
      const library=reader.snapshot();
      if(!library)throw Error();
      entries=itemsOf(library,warn);
      if(store.failed())warn();
      count.textContent=String(entries.length);
      search.value='';filter.value='all';sort.value='recent';page=0;
      if(!box.open)box.showModal();
      switchView(view);
    }catch{
      reader.report(t('Не удалось открыть полки. Проверьте сохранение изменений.','Cannot open shelves. Check your saved changes.'));
    }
  }
  function switchView(next:'books'|'stats'){
    mode=next;
    books.setAttribute('aria-pressed',String(mode==='books'));
    stats.setAttribute('aria-pressed',String(mode==='stats'));
    body.replaceChildren();body.scrollTop=0;
    if(next==='books'){
      body.append(toolbar,stack,hint);
      render();
      void assess(++generation);
    }else{
      generation++;
      graph();
    }
  }
  trigger.onclick=()=>open();books.onclick=()=>switchView('books');stats.onclick=()=>switchView('stats');
  box.onclose=()=>{generation++;body.replaceChildren();stack.replaceChildren();entries=[];};
  function visit(item:Item){
    box.close();
    void reader.visit(item.target).then(ok=>{
      if(!ok)reader.report(t('Не удалось открыть книгу. Проверьте, осталась ли она в библиотеке.','Check if the book is still available.'));
    });
  }
  function scoreElement(row:HTMLElement,item:Item){
    const score=item.score;
    const slot=row.querySelector<HTMLElement>('.shelf-score')!;
    slot.textContent=score?(score.sampled?'≈ ':'')+t('Знакомые вхождения','Known occurrences')+' '+score.matched+'/'+score.terms+' · '+score.coverage+'%':
      item.scored?t('Нет оценки','Unrated'):t('Считаю…','Checking…');
    slot.title=!score?hint.lastElementChild!.textContent??'':slot.textContent+' · '+t('Без отметки в выборке из ','Unmarked in a sample of ')+
      score.sample+t(' слов — ',' words · ')+score.load.toLocaleString(t('ru','en'));
  }
  function bookCard(item:Item){
    const card=el('article','','shelf-card');
    card.dataset.id=item.id;
    const go=button('');go.className='shelf-go';
    label(go,t('Открыть книгу «','Open “')+item.title+t('»','”')+(item.author?' · '+item.author:''));
    go.append(coverArt(item.title,item.author,item.index));go.onclick=()=>visit(item);
    const info=el('div','','shelf-caption'),meta=el('div','','shelf-meta');
    const percent=item.state.finished?100:Math.floor(item.state.progress*100);
    const tag=el('span',item.format+(item.lang!=='none'?' · '+item.lang.toUpperCase():''));
    meta.append(tag,el('span',item.state.finished?t('Прочитано','Finished'):percent+'%'));
    const bar=el('span','','shelf-meter'),value=el('i');value.style.width=percent+'%';
    bar.append(value);bar.title=t('Место чтения','Reading position');
    const footer=el('div','','shelf-actions'),rate=el('span','','shelf-score');
    footer.append(rate);
    if(item.state.edition&&availableReader(item.state.edition)){
      const lesson=button(t('Урок','Lesson'));lesson.className='shelf-lesson';
      label(lesson,t('Урок к книге «','Lesson for “')+item.title+t('»','”'));
      lesson.onclick=()=>editions(item.state.edition);footer.append(lesson);
    }
    const finish=button('✓');finish.className='shelf-finish';
    const finishHint=item.state.finished?t('Вернуть на полку «Читаю»','Return to Reading'):t('Отметить прочитанной','Mark as finished');
    label(finish,finishHint+' · '+item.title);finish.setAttribute('aria-pressed',String(item.state.finished));
    finish.onclick=()=>{
      const finished=!item.state.finished;
      try{
        changePosition(item.id,{finished});item.state.finished=finished;
        if(filter.value==='reading'||filter.value==='read'||sort.value==='progress'){render();return;}
        const updated=bookCard(item);card.replaceWith(updated);
        updated.querySelector<HTMLButtonElement>('.shelf-finish')!.focus({preventScroll:true});
      }catch{warn();}
    };
    footer.append(finish);info.append(meta,bar,footer);card.append(go,info);
    scoreElement(card,item);
    return card;
  }
  async function assess(run:number){
    const live=()=>box.open&&generation===run;
    const known=new Map<string,Set<string>>();
    for(const entry of entries){
      if(!live())return;
      if(entry.scored)continue;
      try{
        const lang=entry.lang;
        if(['fr','en','de'].includes(lang)){
          if(!known.has(lang))known.set(lang,marks('reader-known-v1:'+lang));
          entry.score=await estimate(entry.docs,lang,known.get(lang)!,live);
        }
      }catch{/* An unreadable chapter must not block opening another book. */}
      if(!live())return;
      entry.scored=true;
      const row=stack.querySelector<HTMLElement>('[data-id="'+entry.id+'"]');
      if(row)scoreElement(row,entry);
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
    if(live()&&sort.value==='easy')render();
  }
  function render(){
    const term=search.value.trim().toLocaleLowerCase(),f=filter.value;
    const list=entries.filter(item=>(item.title+' '+item.author).toLocaleLowerCase().includes(term)
      &&(f==='all'||f===item.lang||f==='read'&&item.state.finished||f==='reading'&&!item.state.finished));
    const progress=(item:Item)=>item.state.finished?1:item.state.progress;
    list.sort((a,b)=>{
      if(sort.value==='easy'){
        if(!a.score||!b.score)return Number(!!b.score)-Number(!!a.score);
        return b.score.coverage-a.score.coverage||a.score.load-b.score.load;
      }
      if(sort.value==='title')return a.title.localeCompare(b.title);
      if(sort.value==='progress')return progress(b)-progress(a);
      return b.state.updated-a.state.updated||b.index-a.index;
    });
    stack.replaceChildren();
    if(!list.length){
      const blank=el('div','','shelf-empty');
      blank.append(el('strong',!entries.length?t('Здесь будут ваши книги','Your shelf is ready'):t('Книги не найдены','No matches')));
      if(entries.length)blank.append(el('p',t('Измените запрос или выберите другую полку.','Try another search or shelf.')));
      else blank.append(el('p',t('Начните с «230 текстов с уроками» или откройте свой TXT, EPUB или PDF.','Start with “230 texts with lessons” or open a TXT, EPUB or PDF.')));
      stack.append(blank);return;
    }
    page=Math.min(page,Math.floor((list.length-1)/perPage));
    for(const item of list.slice(page*perPage,(page+1)*perPage))stack.append(bookCard(item));
    if(list.length>perPage){
      const nav=el('div','','shelf-pagination');
      const prev=button('‹'),next=button('›');
      label(prev,t('Предыдущие книги','Previous books'));label(next,t('Следующие книги','Next books'));
      prev.disabled=!page;next.disabled=(page+1)*perPage>=list.length;
      prev.onclick=()=>{page--;render();body.scrollTop=0;};next.onclick=()=>{page++;render();body.scrollTop=0;};
      nav.append(prev,el('span',(page+1)+' / '+Math.ceil(list.length/perPage)),next);stack.append(nav);
    }
  }
  search.oninput=filter.onchange=sort.onchange=()=>{page=0;render();};
  function graph(){
    let rows:ReadingTime[]=[];
    try{rows=readActivity();}catch{warn();}
    const outer=el('section','','shelf-stats');
    const row=el('div','','shelf-stats-header'),switcher=el('div','','shelf-switch');
    for(const [code,text] of [['week',t('7 дней','7 days')],['month',t('30 дней','30 days')],['year',t('12 месяцев','12 months')]] as const){
      const choose=button(text);
      choose.setAttribute('aria-pressed',String(period===code));choose.dataset.period=code;
      choose.onclick=()=>{
       period=code;graph();
       body.querySelector<HTMLButtonElement>('.shelf-switch [aria-pressed=true]')?.focus({preventScroll:true});
      };switcher.append(choose);
    }
    row.append(el('h3',t('Время чтения','Reading time')),switcher);
    const summary=activitySummary(rows,period),metrics=el('div','','shelf-metrics');
    for(const [name,value] of [
      [t('За период','Total'),time(summary.elapsed)],
      [t('Дней с книгой','Days reading'),summary.activeDays],
      [t('Разных книг','Books opened'),summary.byBook.size],
      [t('За активный день','Per active day'),time(summary.elapsed/Math.max(1,summary.activeDays))]
    ]){
      const item=el('div');item.append(el('strong',String(value)),el('span',String(name)));metrics.append(item);
    }
    const chart=el('div','','shelf-graph');
    chart.dataset.period=period;
    const max=Math.max(0,...summary.series.values()),locale=t('ru','en');
    const chartHead=el('div','','shelf-chart-head');
    const readout=el('strong');readout.setAttribute('role','status');
    chartHead.append(el('span',t('Максимум · ','Peak · ')+time(max)),readout);
    const points:HTMLButtonElement[]=[];
    const activate=(point:HTMLButtonElement)=>{
      for(const col of points){
        col.tabIndex=point===col?0:-1;
        col.setAttribute('aria-pressed',String(point===col));
      }
      readout.textContent=point.title;
    };
    const labels=new Intl.DateTimeFormat(locale,period==='year'?{month:'short'}:period==='week'?{day:'numeric',month:'short'}:{day:'numeric'});
    const full=new Intl.DateTimeFormat(locale,period==='year'?{month:'long',year:'numeric'}:{day:'numeric',month:'long',year:'numeric'});
    for(const [date,ms] of summary.series){
      const parsed=new Date((date.length===7?date+'-01':date)+'T12:00');
      const col=el('div'),point=button(''),value=el('i'),index=points.length;
      label(point,full.format(parsed)+' · '+time(ms));
      // Keep fractional values intact. A point calls attention to subpixel
      // readings without inflating the length of the bar.
      value.style.height=(max?ms*100/max:0)+'%';
      if(ms&&ms/max<.01)value.className='shelf-tiny';
      const track=el('span','','shelf-track');track.append(value);
      point.append(track,el('span',labels.format(parsed),'shelf-tick'));col.append(point);chart.append(col);
      point.onclick=point.onfocus=()=>activate(point);
      point.onkeydown=e=>{
        const target=({ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:points.length-1} as Record<string,number>)[e.key];
        if(target===undefined)return;
        e.preventDefault();points[target]?.focus();
      };
      points.push(point);
    }
    const last=points.at(-1);
    if(last)activate(last);
    const info=el('p',t('Считается время в активном окне чтения. При переходе в меню, сворачивании окна или после минуты без действий таймер останавливается.',
      'Only time in an active reading window counts. Menus, switching apps or one minute of inactivity pause the timer.'));
    outer.append(row,metrics,chartHead,chart,info);
    // Keep the selected (latest) date in view on a narrow screen.
    if(last)requestAnimationFrame(()=>{if(chart.isConnected)chart.scrollLeft=chart.scrollWidth;});
    if(!summary.elapsed)outer.append(el('p',t('Начните читать, и здесь появится время по каждой книге.','Read a book to see time by title.')));
    const lookup=new Map(entries.map(item=>[item.id,item]));
    for(const [id,ms] of [...summary.byBook].sort((a,b)=>b[1]-a[1])){
      const item=lookup.get(id);
      const detail=button('');detail.className='shelf-row';
      detail.append(el('span',item?.title??t('Удалённая книга','Removed book')),el('strong',time(ms)));
      if(item)detail.onclick=()=>visit(item);else detail.disabled=true;
      outer.append(detail);
    }
    body.replaceChildren(outer);
  }
  return {...store,open};
}
