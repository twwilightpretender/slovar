import {collectCoverage,tokenizeCoverage} from '../core/coverage';
import {rankReading,studyKey} from '../core/reading-picks';
import {readingContext} from '../core/reading-card';
import {readingRoute,readingSample,routePassages,type Step} from '../core/chapter-plan';
import type {ReaderLibrary,ReaderDocument} from './reader-files';
import {textKey} from './reader-files';
import {readerStorage} from './reader-storage';
import {readBookSection} from './reader-book-store';
import {itemsOf} from './reader-shelf';
import {coverArt} from './reader-shelf-art';
import {label as t} from './reader-appearance';
import {marks} from './book-words';

export type ReaderVisit=(id:string,offset?:number,length?:number)=>void;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>
  Object.assign(document.createElement(tag),{textContent:text,className});
const jump=(name:string,act:()=>void)=>Object.assign(el('button',name),{type:'button',onclick:act});
const textOf=(d:ReaderDocument)=>d.book?readBookSection(d.id,d.book.id):readerStorage.getItem(textKey(d.id))??'';
const tick=()=>new Promise<void>(r=>setTimeout(r,0));

// One passage per distinct book. Bound the total scan and stream sections
// independently instead of retaining a second in-memory library.
export async function examples(host:HTMLElement,library:ReaderLibrary,book:string,lang:string,key:string,
  live:()=>boolean,visit:ReaderVisit){
  const status=el('small');status.setAttribute('role','status');
  host.replaceChildren(status);
  let failed=false,count=0,read=0;
  const items=itemsOf(library,()=>{failed=true;}).filter(w=>w.id!==book&&(w.lang===lang||w.lang==='none'));
  outer:for(const work of items){
    if(!live())return;
    status.textContent=t('Ищу в книгах… ','Searching books… ')+work.title;
    for(const doc of work.docs){
      if(!live())return;
      let text:string;
      try{text=await textOf(doc);}catch{failed=true;continue;}
      if(!live())return;
      const sample=readingSample(text,3_000_000-read);
      read+=text.length;
      let n=0;
      for(const token of tokenizeCoverage(sample)){
        if(++n%4000===0){await tick();if(!live())return;}
        if(token[0].length>256||studyKey(token[0],lang)!==key)continue;
        const at=token.index,len=token[0].length;
        const ctx=readingContext(text,at,at+len);
        const row=el('div','','ch-example'),quote=el('p');
        quote.lang=lang;
        quote.append(ctx.before,el('mark',token[0]),ctx.after);
        row.append(jump(work.title,()=>visit(doc.id,at,len)),quote);
        host.append(row);
        if(++count===3||read>=3_000_000)break outer;
        continue outer;
      }
      if(read>=3_000_000)break outer;
    }
  }
  status.textContent=t('До трёх книг с этим языком или без отметки языка. Поиск по форме слова.','Up to three books in this language or without a language tag. Matches by word form.')+
    (count?'':t(' Совпадений нет.',' No matches.'))+
    (read>=3_000_000?t(' Проверены первые 3 млн символов.',' Searched the first 3 million characters.'): '')+
    (failed?t(' Некоторые книги недоступны.',' Some books could not be read.'): '');
}

// A route is an estimate based on distributed samples from unfinished works.
// Keep at most 5 × 2400 characters per book and never persist projected words.
export async function route(host:HTMLElement,library:ReaderLibrary,lang:string,goal:number,live:()=>boolean,visit:ReaderVisit){
  const status=el('p');status.setAttribute('role','status');
  host.replaceChildren(status);
  let failed=false;
  const partial=new Set<string>();
  const items=itemsOf(library,()=>{failed=true;})
    .filter(w=>w.lang===lang&&!w.state.finished).sort((a,b)=>b.state.updated-a.state.updated);
  const candidates=items.slice(0,30);
  const rows:Step[]=[];
  for(const [index,work] of candidates.entries()){
    if(!live())return;
    status.textContent=t('Сравниваю книги · ','Comparing books · ')+(index+1)+' / '+candidates.length;
    const sections:{text:string;title:string}[]=[];
    const n=Math.min(5,work.docs.length);
    if(n!==work.docs.length)partial.add(work.id);
    try{
      for(let i=0;i<n;i++){
        if(!live())return;
        const doc=work.docs[n===1?0:Math.round((work.docs.length-1)*i/(n-1))];
        const text=await textOf(doc);
        const slots=Math.floor(5/n)+(i<5%n?1:0);
        const excerpt=routePassages(text,slots);
        if(excerpt.partial)partial.add(work.id);
        for(const passage of excerpt.samples)sections.push({title:work.title,text:passage});
      }
      if(!live())return;
      const corpus=await collectCoverage(sections);
      rows.push({id:work.id,words:rankReading(corpus,lang).map(({word,count})=>({word,count})),progress:work.state.progress});
    }catch{failed=true;}
    await tick();
  }
  if(!live())return;
  const plan=readingRoute(rows,marks('reader-known-v1:'+lang),goal);
  status.textContent=plan.length?t(
    'От простого к сложному. На каждом шаге предполагаем, что слова для предыдущего шага уже выучены. Отметки «Знаю» не меняются.',
    'Easiest first. Each step assumes you learned the words required for the previous step. Known marks stay unchanged.'):
    t('Открой текст и укажи его язык в читалке. Здесь появятся непрочитанные книги на этом языке.',
      'Open a text and set its language in the reader. Unfinished books in this language will appear here.');
  const list=el('ol','','ch-path');
  for(const s of plan){
    const w=candidates.find(w=>w.id===s.id)!;
    const row=el('li'),info=el('div'),action=jump(w.title,()=>visit(w.target));
    const cover=coverArt(w.title,w.author,w.index);cover.setAttribute('aria-hidden','true');
    const card=jump('',()=>visit(w.target));card.tabIndex=-1;
    card.setAttribute('aria-label',w.title);card.append(cover);
    const line=el('div','','ch-step'),metrics=el('p');
    line.append(el('small',t('Шаг ','Step ')+(list.childElementCount+1)),action);
    const projection=Math.floor(100*s.projected);
    metrics.append((partial.has(s.id)?t('Знакомо в отрывках · ','Known in excerpts · '):
      t('Знакомо сейчас · ','Known now · '))+Math.floor(100*s.coverage)+'%');
    if(s.projected>s.coverage)metrics.append(t('  /  После предыдущих книг · ','  /  After earlier books · ')+projection+'%');
    info.append(line,metrics,el('b',t('Выучить для цели ','Learn for ')+goal+'% · '+s.learn));
    if(s.examples.length)info.append(el('small',s.examples.join(' · ')));
    row.append(card,info);
    list.append(row);
  }
  host.append(list,el('small',t('До 30 последних книг на выбранном языке. Считаем повторы после фильтрации служебных слов.',
    'Up to 30 recent books in the selected language. Counts include repeats and exclude function words.')+
    (partial.size?t(' Для длинных книг берём до пяти отрывков из разных частей, суммарно до 12 000 символов.',' Long books are sampled in up to five passages, with a combined limit of 12,000 characters.'):'')+
    (failed?t(' Некоторые книги недоступны.',' Some books could not be read.'):'')
  ));
}

export function authorMap(host:HTMLElement,library:ReaderLibrary,visit:ReaderVisit){
  let failed=false;
  const items=itemsOf(library,()=>{failed=true;}).filter(w=>w.state.finished);
  const groups=new Map<string,typeof items>();
  for(const w of items){
    const author=w.author.trim()||t('Автор не указан','Author unknown');
    const set=groups.get(author)??[];
    set.push(w);groups.set(author,set);
  }
  host.replaceChildren(el('p',items.length?t('Группы по авторам · ','Author groups · ')+groups.size+
    t('  /  Прочитано · ','  /  Finished · ')+items.length:t('Отметь книгу прочитанной на полке, чтобы добавить её на карту.',
      'Mark a book as finished on the shelf to add it to the map.')));
  const grid=el('div','','ch-map');
  for(const [author,works] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
    const box=el('details'),head=el('summary',author+' · '+works.length);
    box.append(head);
    box.ontoggle=()=>{
      if(!box.open||box.children.length>1)return;
      const branch=el('div','','ch-branch');box.append(branch);
      for(const w of works){
        const open=jump(w.title,()=>visit(w.target));
        const meta=el('small',w.format+(w.lang==='none'?'':' · '+w.lang.toUpperCase()));
        const node=el('div','');node.append(open,meta);branch.append(node);
      }
    };
    grid.append(box);
  }
  host.append(grid);
  if(failed)host.append(el('small',t('Некоторые записи недоступны.','Some records could not be read.')));
}
