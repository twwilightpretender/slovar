import {chapterIndex,estimateDays,growth,type Chapter} from '../core/chapter-plan';
import {collectCoverage,MAX_COVERAGE_CHARS,type CoverageSection} from '../core/coverage';
import {manualLanguage,manualLanguages,type Flashcard} from '../core/flashcards';
import {fragmentCards} from '../core/reading-pair';
import {chapterSummary,readingCoverage,type ChapterSummary,type ReadingGoal} from '../core/reading-coverage';
import {rankReading,studyKey,type ReadingPick} from '../core/reading-picks';
import {readFlashcards} from '../private/profile-storage';
import {chapterTools} from './coverage';
import {marks,savedForms,selectionKey,excerpt} from './book-words';
import {readBookSection} from './reader-book-store';
import {label as t} from './reader-appearance';
import {readerStorage} from './reader-storage';
import type {ReaderLibrary} from './reader-files';
import type {ReviewFragment} from './reading-actions';
import {authorMap,examples,route} from './reader-chapter-library';
import {overview,comparison,percent} from './reader-chapter-overview';
import './reader-chapter.css';

interface Actions {
  panel:HTMLElement;
  page:HTMLElement;
  valid:(id:string)=>boolean;
  snapshot:()=>ReaderLibrary|undefined;
  language:()=>string;
  source:()=>string;
  offset:()=>number;
  review?:ReviewFragment;
  report:(message:string)=>void;
  visit:(id:string,offset?:number,length?:number)=>Promise<boolean>;
  focusMode:(on:boolean)=>void;
}

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>
  Object.assign(document.createElement(tag),{textContent:text,className});
const button=(text:string,fn:()=>void,id='')=>Object.assign(el('button',text),{type:'button',onclick:fn,id});
const field=(name:string,control:HTMLElement)=>{
  const label=el('label');label.append(el('span',name),control);return label;
};
const problem=()=>t('Не удалось прочитать данные. Проверьте раздел, язык и сохранённые карточки.','Unable to read data. Check the section, language and saved cards.');

export function attachChapter(a:Actions){
  const toolbar=a.panel.querySelector('#reader-desktop-tabs')!;
  const prep=button(t('Подготовка','Prepare'),()=>{
    try{
      const library=a.snapshot();
      if(library)openPlan(a,library);
      else a.report(problem());
    }catch{a.report(problem());}
  },'reader-prepare');
  prep.title=t('Подготовиться к следующей главе','Prepare for the next chapter');
  prep.setAttribute('aria-label',prep.title);prep.setAttribute('aria-haspopup','dialog');
  const focus=button('◉',()=>{
    if(a.page.hidden&&!a.panel.querySelector('#reader-pdf-original:not([hidden])')){
      a.report(t('Сначала переключитесь из редактора в чтение.','Switch from editing to reading first.'));return;
    }
    a.focusMode(true);exit.focus({preventScroll:true});
  },'reader-focus');
  focus.title=t('Погружение','Focus reading');focus.setAttribute('aria-label',focus.title);
  const exit=button(t('Выйти · Esc','Exit · Esc'),()=>{
    a.focusMode(false);focus.focus({preventScroll:true});
  },'reader-focus-exit');
  toolbar.append(prep,focus);a.panel.append(exit);
}

async function sectionsFor(chapters:Chapter[],source:string,live:()=>boolean){
  const sections:CoverageSection[]=[];
  let chars=0;
  for(const block of chapters){
    const row:CoverageSection={title:block.title,id:block.docs[0].id,text:'',parts:[]};
    for(const doc of block.docs){
      if(!live())return;
      // excerpt subtracts the part start to find the stored UTF-16 offset.
      // A slice of a TXT begins inside the one original document.
      row.parts!.push({id:doc.id,start:row.text.length-(block.start??0)});
      const text=doc.book?await readBookSection(doc.id,doc.book.id):source.slice(block.start,block.end);
      if(!live())return;
      chars+=text.length;
      if(chars>MAX_COVERAGE_CHARS)throw Error('Coverage limit');
      row.text+=text;
    }
    sections.push(row);
  }
  return sections;
}

function history(cards:Flashcard[],language:string){
  const rows=cards.flatMap(c=>{
    if(manualLanguage(c.sourceId)!==language||!c.stats)return [];
    const key=studyKey(c.front.trim(),language);
    return key.length<=48&&/^\p{L}[\p{L}\p{M}’'‐‑-]*$/u.test(key)?[{key,stats:c.stats}]:[];
  });
  return growth(rows);
}

function showMonths(host:HTMLElement,trend:ReturnType<typeof growth>){
  const days=el('ol','','ch-days');
  const shortDate=new Intl.DateTimeFormat(t('ru','en'),{day:'numeric',month:'numeric'});
  for(const [key,count] of trend.days){
    const date=new Date(key+'T12:00:00');
    const cell=el('li');
    const stamp=el('time',shortDate.format(date));stamp.dateTime=key;
    cell.title=date.toLocaleDateString(t('ru','en'),{dateStyle:'long'})+' · '+count;
    if(count)cell.className='ch-active-day';
    cell.append(stamp,el('b',String(count)));days.append(cell);
  }
  host.replaceChildren(
    el('p',t('Слова со вторым успешным ответом за 28 дней · ','Words reaching their second successful recall in the last 28 days · ')+trend.recent),
    days,el('p',t('Второй успешный ответ на слово · за 12 месяцев','Second successful recall of each word · past 12 months')));
  const chart=el('div','','ch-chart');
  const max=Math.max(1,...trend.months.values());
  for(const [month,n] of trend.months){
    const bar=el('meter');bar.min=0;bar.max=max;bar.value=n;
    bar.setAttribute('aria-label',month+' · '+n);
    chart.append(el('span',month),bar,el('b',String(n)));
  }
  host.append(chart,el('small',t(
    'Личные карточки на выбранном языке. За месяц учитывается первое достижение двух успешных ответов на одно слово в сохранившейся истории. Без точной даты · ',
    'Personal cards in this language. Each word counts once, on its first recorded second success. Without a reliable date · ')+trend.unplaced));
}

function openPlan(a:Actions,library:ReaderLibrary){
  if(document.getElementById('chapter-plan'))return;
  const doc=library.documents.find(d=>d.id===library.active)!;
  const title=doc.book?.title??doc.title,book=doc.book?.id??doc.id,source=a.source();
  const pdf=doc.book?.format==='pdf';
  const {chapters,current,selected}=chapterIndex(library.documents,doc.id,source,a.offset());
  const dialog=el('dialog');dialog.id='chapter-plan';
  const heading=el('h2',t('Подготовка к чтению','Prepare to read'));heading.id='chapter-plan-title';
  dialog.setAttribute('aria-labelledby',heading.id);
  const header=el('header'),intro=el('div');
  intro.append(heading,el('p',title));
  header.append(intro,button(t('Закрыть','Close'),()=>dialog.close(),'chapter-close'));
  const scope=el('select');scope.id='chapter-section';
  for(const [i,c] of chapters.entries()){
    const rel=i===current?t('Сейчас · ','Current · '):i===current+1?t('Дальше · ','Next · '):'';
    scope.add(new Option(rel+(i+1)+'. '+c.title,String(i)));
  }
  if(chapters.length>1)scope.add(new Option(t('Вся книга','Entire book'),'all'));
  scope.value=String(selected);
  const lang=el('select');lang.id='chapter-language';
  for(const [code,name] of [['',t('Выберите язык','Select language')],['en','English'],['fr','Français'],['de','Deutsch']])
    lang.add(new Option(name,code));
  const code=String(a.language()==='none'?doc.book?.language??'':a.language()).toLowerCase().split(/[-_]/u)[0];
  lang.value=['en','fr','de'].includes(code)?code:'';
  const goal=el('select');goal.id='chapter-goal';
  for(const n of [90,95,98])goal.add(new Option(n+'%',String(n)));
  goal.value='95';
  const settings=el('div','','ch-settings');
  settings.append(field(pdf?t('Страница','Page'):t('Глава или текст','Chapter or text'),scope),
    field(t('Язык','Language'),lang),field(t('Цель','Goal'),goal));
  const nav=el('nav'),status=el('p','','ch-status'),body=el('div','','ch-body');
  nav.setAttribute('aria-label',t('Инструменты чтения','Reading tools'));status.setAttribute('role','status');
  dialog.append(header,nav,settings,status,body);
  let mode='chapter',revision=0;
  let cache:{scope:string;language:string;sections:CoverageSection[];picks:ReadingPick[];tokens:number}|undefined;
  const summaries=new Map<number,ChapterSummary>();
  const tabs=new Map<string,HTMLButtonElement>();
  for(const [id,name] of [
    ['chapter',t('Слова главы','Chapter words')],
    ['overview',pdf?t('По страницам','By page'):t('По главам','By chapter')],
    ['route',t('Маршрут','Reading path')],
    ['history',t('Рост словаря','Vocabulary growth')],['authors',t('Авторы','Authors')]
  ]){
    if(id==='overview'&&chapters.length<2)continue;
    const tab=button(name,()=>{mode=id;void load();},'chapter-'+id);
    tabs.set(id,tab);nav.append(tab);
  }
  function visit(id:string,offset?:number,length?:number){
    if(!a.valid(doc.id)){status.textContent=problem();return;}
    dialog.close();
    void a.visit(id,offset,length).then(ok=>{if(!ok)a.report(problem());}).catch(()=>a.report(problem()));
  }
  function failure(){status.textContent=problem();}
  async function load(){
    const token=++revision,language=lang.value,target=Number(goal.value) as ReadingGoal;
    const live=()=>dialog.open&&revision===token&&a.valid(doc.id);
    for(const [name,tab] of tabs)tab.setAttribute('aria-pressed',String(name===mode));
    scope.closest('label')!.hidden=mode!=='chapter';
    settings.hidden=mode==='authors';goal.closest('label')!.hidden=mode==='history';
    body.replaceChildren();body.scrollTop=0;status.textContent='';
    if(mode!=='chapter'||cache?.scope!==scope.value||cache.language!==language)cache=undefined;
    if(!live()){failure();return;}
    try{
      if(mode==='authors'){authorMap(body,library,visit);return;}
      if(!language){
        status.textContent=t('Укажите язык текста для подбора слов.','Choose the text language to find vocabulary.');
        return;
      }
      if(mode==='route'){await route(body,library,language,target,live,visit);return;}
      const cards=readFlashcards();
      if(mode==='history'){showMonths(body,history(cards,language));return;}
      const knownKey='reader-known-v1:'+language,known=marks(knownKey),saved=savedForms(language,cards);
      const skipId=(sections:CoverageSection[])=>'reader-skip-v1:'+language+':'+selectionKey(title,sections);
      const group=(skip:Set<string>)=>(w:string)=>known.has(w)?'known':skip.has(w)?'skip':saved.has(w)?'saved':'new';
      let lastYield=performance.now();
      async function checkpoint(){
        if(performance.now()-lastYield>12){
          await new Promise<void>(resolve=>setTimeout(resolve,0));
          lastYield=performance.now();
        }
        if(!live())throw Error('Canceled');
      }
      async function summarize(index:number){
        const cached=summaries.get(index);
        if(cached)return cached;
        const sections=await sectionsFor([chapters[index]],source,live);
        if(!sections||!live())throw Error('Canceled');
        const corpus=await collectCoverage(sections,checkpoint);
        await checkpoint();
        const profile=readingCoverage(rankReading(corpus,language),group(marks(skipId(sections))));
        const result=chapterSummary(profile,corpus.tokens);
        summaries.set(index,result);
        return result;
      }
      if(mode==='overview'){
        const rows:ChapterSummary[]=[];
        for(const [i] of chapters.entries()){
          await checkpoint();
          status.textContent=(pdf?t('Сравниваю страницы · ','Comparing pages · '):t('Сравниваю главы · ','Comparing chapters · '))+
            (i+1)+' / '+chapters.length;
          rows.push(await summarize(i));
        }
        if(!live())return;
        status.textContent='';
        overview(body,chapters,rows,current,pdf,target,value=>{
          scope.value=value;mode='chapter';void load();scope.focus({preventScroll:true});
        });
        return;
      }
      const trend=history(cards,language);
      const all=scope.value==='all';
      const selection=all?chapters:[chapters[Number(scope.value)]];
      status.textContent=t('Подбираю слова…','Finding words…');
      if(!cache){
        const sections=await sectionsFor(selection,source,live);
        if(!sections||!live())return;
        const corpus=await collectCoverage(sections,checkpoint);
        if(!live())return;
        cache={scope:scope.value,language,sections,picks:rankReading(corpus,language),tokens:corpus.tokens};
      }
      const {sections,picks,tokens}=cache;
      status.textContent='';
      const first=selection[0],opening=button(pdf?t('Читать страницу','Read page'):t('Читать','Read'),
        ()=>visit(first.docs[0].id,first.start??0),'chapter-read');
      if(!picks.length){
        status.textContent=pdf&&!tokens?t('Нет текстового слоя. Сначала распознайте страницу.','No text layer. Run OCR first.'):
          t('После фильтрации не осталось слов. Проверьте язык или выберите другой раздел.','No eligible words. Check the language or choose another section.');
        body.append(opening);return;
      }
      const skipKey=skipId(sections),skip=marks(skipKey),classify=group(skip);
      const side=el('aside'),words=el('section'),layout=el('div','','ch-layout');
      layout.append(side,words);body.append(layout);
      const actions=el('div','','ch-actions');
      const create=button('',()=>void makeDeck(),'chapter-create');
      const filter=el('select');filter.id='chapter-filter';
      filter.setAttribute('aria-label',t('Группа слов','Word group'));
      const list=el('div','','ch-words'),planBox=el('div','','ch-plan');
      planBox.setAttribute('role','status');
      const speed=el('input');speed.id='chapter-speed';speed.type='number';speed.step='any';speed.min='0.01';speed.max='1000';
      speed.placeholder=trend.recent?t('По истории','From history'):t('Пример · 5','Example · 5');
      const forecast=el('p','','ch-forecast');
      const text=el('small');
      const pace=el('details','','ch-pace');
      const adjust=el('summary',t('Изменить темп','Adjust pace'));
      pace.append(adjust,field(t('Слов в день','Words per day'),speed),el('small',
        trend.recent?t('По умолчанию учитывается второе успешное вспоминание слова за последние 28 дней, включая дни без занятий.',
          'Default pace uses second successful recalls over 28 days, including days off.'):
        t('Пока нет данных за 28 дней. Подставлен примерный темп.','No data for the past 28 days yet. The initial pace is an example.')));
      const changeNote=el('p','','ch-change');
      changeNote.setAttribute('role','status');
      side.append(planBox,changeNote,text,forecast,pace,actions);actions.append(create,opening);
      if(a.review){
        const fragment=doc.book?{documents:selection.flatMap(c=>c.docs.map(d=>d.id))}:
          {documents:[doc.id],selection:{start:first.start??0,end:selection.at(-1)?.end??source.length}};
        const linked=fragmentCards(cards,fragment,manualLanguages);
        if(linked.length)actions.append(button(t('Повторить без оценки','Ungraded review')+' · '+Math.min(linked.length,10),()=>{
          dialog.close();
          if(!a.review?.(fragment))a.report(problem());
        },'chapter-review'));
      }
      words.append(filter,list);
      let plan:ReturnType<ReturnType<typeof readingCoverage>['plan']>;
      let limit=12,renderId=0;
      function updateForecast(){
        const auto=!speed.value&&!speed.validity.badInput;
        const rate=auto?(trend.recent?trend.recent/28:5):speed.valueAsNumber;
        const days=estimateDays(plan.fresh.length+plan.review.length,rate);
        const example=auto&&!trend.recent;
        const estimate=days===undefined||!speed.validity.valid?t('Укажите темп от 0,01 до 1000.','Enter a pace from 0.01 to 1000.'):
          (example?t('Пример · ','Example · '):t('Оценка · ','Estimate · '))+
          days+t(' дн. Темп · ',days===1?' day. Pace · ':' days. Pace · ')+
          (auto&&!example?trend.recent+t(' сл. за 28 дней',' words in 28 days'):rate+t(' сл./день',rate===1?' word/day':' words/day'));
        forecast.textContent=!plan.reachable?t('Чтобы достичь цели, верните пропущенные слова.','Restore skipped words to reach your goal.'):
          !plan.fresh.length&&!plan.review.length?t('Цель достигнута.','Goal reached.'):estimate;
      }
      speed.oninput=updateForecast;
      function render(){
        const request=++renderId;
        const profile=readingCoverage(picks,classify);
        plan=profile.plan(target);
        if(!all)summaries.set(Number(scope.value),chapterSummary(profile,tokens));
        // Prepare the selected words first. A missing previous section must not
        // prevent the reader from working with this one.
        changeNote.textContent='';
        if(Number(scope.value)===current+1&&known.size){
          void summarize(current).then(previous=>{
            if(live()&&request===renderId)changeNote.textContent=comparison(previous,{known:profile.tokens.known,total:profile.total},pdf);
          }).catch(()=>{ /* The current chapter may be unavailable. */ });
        }
        text.textContent=t('С отметкой «Знаю» · ','Marked as known · ')+profile.tokens.known+' / '+profile.total+
          t(' с учётом повторов. Служебные слова отфильтрованы. Отметка действует для всего языка.',
            ' including repeats. Function words filtered out. Known marks apply across the language.');
        const share=el('strong',percent(profile.tokens.known,profile.total),'ch-share');
        const meter=el('meter');meter.min=0;meter.max=profile.total;meter.value=profile.tokens.known;
        meter.setAttribute('aria-label',t('Знакомые слова','Known words'));
        planBox.replaceChildren(el('small',t('Знакомо сейчас','Known now')),share,meter,
          el('p',t('Новые · ','New · ')+plan.fresh.length+t('   /   В карточках · ','   /   Saved · ')+plan.review.length),
          el('p',t('После изучения · ','After study · ')+percent(plan.projected,profile.total)));
        create.hidden=!plan.fresh.length;
        create.textContent=t('Создать набор · ','Create set · ')+plan.fresh.length;
        create.disabled=!chapterTools?.startDeck;
        const prior=filter.value||'plan';
        filter.replaceChildren(new Option(t('Для цели','For this goal')+' · '+(plan.fresh.length+plan.review.length),'plan'),
          new Option(t('Вся подборка','All words')+' · '+picks.length,'all'),
          new Option(t('Знаю','Known')+' · '+profile.types.known,'known'),
          new Option(t('Пропущено','Skipped')+' · '+profile.types.skip,'skip'));
        filter.value=prior;
        updateForecast();renderList();
      }
      function change(word:string,key:string,set:Set<string>){
        try{
          const next=marks(key);
          if(next.has(word))next.delete(word);else next.add(word);
          if(next.size)readerStorage.setItem(key,JSON.stringify([...next]));else readerStorage.removeItem(key);
          set.clear();for(const term of next)set.add(term);
          if(key===knownKey){
            summaries.clear();
            window.dispatchEvent(new Event('reader-known-changed'));
          }
          render();filter.focus({preventScroll:true});
        }catch{failure();}
      }
      function entry(p:ReadingPick){
        const hit=p.contexts[0],draft=excerpt(sections[hit.section],hit.start,hit.end,title,language);
        const row=el('article'),top=el('div','','ch-top'),term=el('b',p.word),quote=el('p'),controls=el('div','','ch-controls');
        term.lang=quote.lang=language;
        top.append(term,el('small','× '+p.count));
        quote.append(draft.before??'',el('mark',draft.quote),draft.after??'');
        const group=classify(p.word);
        if(group==='saved')top.append(el('small',t('В карточках','Saved')));
        if(group==='known'||group==='skip'){
          controls.append(button(t('Вернуть','Restore'),()=>change(p.word,group==='known'?knownKey:skipKey,group==='known'?known:skip)));
        }else{
          controls.append(button(t('Знаю','Known'),()=>change(p.word,knownKey,known)),
            button(t('Пропустить','Skip'),()=>change(p.word,skipKey,skip)));
        }
        if(draft.documentId)controls.append(button(t('К цитате','Open quote'),()=>visit(draft.documentId!,draft.start,draft.quote.length)));
        const more=el('div');
        const elsewhere=button(t('В других книгах','Other books'),()=>{
          if(more.hasChildNodes()){more.replaceChildren();elsewhere.setAttribute('aria-expanded','false');return;}
          const result=el('div');more.append(result);elsewhere.setAttribute('aria-expanded','true');
          void examples(result,library,book,language,p.word,()=>live()&&result.isConnected,visit).catch(failure);
        });
        elsewhere.setAttribute('aria-expanded','false');controls.append(elsewhere);
        row.append(top,quote,controls,more);
        return row;
      }
      function renderList(){
        const category=filter.value;
        const rows=category==='plan'?[...plan.fresh,...plan.review]:
          category==='all'?picks:picks.filter(p=>classify(p.word)===category);
        list.replaceChildren(...rows.slice(0,limit).map(entry));
        if(!rows.length)list.append(el('p',t('В этой группе нет слов.','No words in this group.')));
        if(rows.length>limit)list.append(button(t('Показать ещё','Show more'),()=>{
          const index=limit;limit+=12;renderList();
          list.children[index]?.querySelector('button')?.focus();
        }));
      }
      async function makeDeck(){
        const tools=chapterTools;
        if(!tools?.startDeck||!live())return;
        try{
          const {openBookCards}=await import('./book-cards');
          if(!live())return;
          let generation:number|undefined;
          openBookCards({
            words:plan.fresh,sections,title,language,remote:false,preselectAll:true,current:live,
            sources:()=>{
              generation=tools.generation();
              if(generation===undefined&&tools.indexing())return;
              return tools.sources().filter(d=>d.enabled);
            },
            lookup:(ids,word)=>tools.cardArticles(generation!,ids,word),
            start:name=>{dialog.close();tools.startDeck!(name);}
          });
        }catch{failure();}
      }
      filter.onchange=()=>{limit=12;renderList();};
      render();
    }catch{if(live())failure();}
  }
  lang.onchange=()=>{summaries.clear();void load();};
  scope.onchange=goal.onchange=()=>void load();
  dialog.onclose=()=>{revision++;dialog.remove();};
  document.body.append(dialog);dialog.showModal();void load();
}
