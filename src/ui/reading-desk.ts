import {label as t} from './reader-appearance';
import {readerStorage} from './reader-storage';
import {libraryKey,parseReaderLibrary,textKey,type ReaderDocument} from './reader-files';
import {readBookSection} from './reader-book-store';
import './reading-desk.css';

type Visit=(id:string,offset:number,quote:string)=>Promise<boolean>;
const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function button(text:string,id=''){
  return Object.assign(el('button',text),{id,type:'button',className:'chip'});
}
function sheet(id:string,title:string){
  const box=el('dialog'),head=el('header'),h=el('h2',title),close=button('×');
  box.id=id;box.className='reading-desk';h.id=id+'-title';box.setAttribute('aria-labelledby',h.id);
  close.setAttribute('aria-label',t('Закрыть','Close'));close.onclick=()=>box.close();
  head.append(h,close);box.append(head);document.body.append(box);
  return box;
}
function excerpt(){
  const selection=window.getSelection();
  const anchor=selection?.anchorNode?.parentElement;
  const input=document.activeElement;
  const query=byId<HTMLInputElement>('q');
  if(input instanceof HTMLTextAreaElement||input===query){
    const area=input as HTMLTextAreaElement;
    if(area.selectionStart!==area.selectionEnd)return {text:area.value.slice(area.selectionStart!,area.selectionEnd!),lang:''};
  }
  if(selection&&!selection.isCollapsed&&anchor?.closest('#reader-panel,#out,#reader-lookup,#pd-card-workspace'))
    return {text:selection.toString().trim(),lang:anchor.closest<HTMLElement>('#reader-parallel-page')?.lang??''};
  return {text:'',lang:''};
}
function activeWord(){
  const word=document.querySelector<HTMLElement>('#reader-page .reader-word[tabindex="0"]');
  return word?.getClientRects().length?word:undefined;
}
const pause=()=>new Promise<void>(resolve=>setTimeout(resolve,0));

function search(visit:Visit){
  const dlg=sheet('all-books',t('Поиск по библиотеке','Search all books'));
  const form=el('form'),query=el('input'),submit=button(t('Найти','Find'));
  query.type='search';query.maxLength=160;query.id='all-books-query';
  query.placeholder=t('Слово или фраза','Word or phrase');query.setAttribute('aria-label',query.placeholder);
  submit.type='submit';submit.classList.add('desk-primary');form.append(query,submit);
  const filters=el('div'),exact=el('input'),sensitive=el('input');
  filters.className='desk-filters';
  for(const [input,text] of [[exact,t('Слово целиком','Whole word')],[sensitive,t('Учитывать регистр','Match case')]] as const){
    const l=el('label');input.type='checkbox';l.append(input,' ',text);filters.append(l);
  }
  const status=el('p'),results=el('div'),stop=button(t('Остановить','Stop'));
  status.setAttribute('role','status');results.id='all-books-results';stop.hidden=true;
  const summary=el('div');summary.className='desk-progress';summary.append(status,stop);
  dlg.append(form,filters,summary,results);
  let generation=0,last='',previousMode='';
  function cancel(){
    generation++;stop.hidden=true;
  }
  dlg.onclose=cancel;
  stop.onclick=()=>{cancel();status.textContent=t('Поиск остановлен. Показаны найденные фрагменты.','Search stopped. Showing partial results.');};
  function valid(run:number){return generation===run&&dlg.open;}
  const idle=t('Поиск в TXT, EPUB и текстовых слоях PDF на этом устройстве. Для сканов сначала откройте распознанный текст.','Search TXT, EPUB and PDF text on this device. Open recognized text first for scans.');
  async function find(){
    cancel();
    const run=generation;
    const value=query.value.trim(),mode=String(exact.checked)+String(sensitive.checked);
    results.replaceChildren();last=value;previousMode=mode;
    if(!value){status.textContent=idle;return;}
    const chars='[\\p{L}\\p{M}\\p{N}]';
    // Match literal input and allow line breaks between words. Boundaries
    // use Unicode letter classes instead of the ASCII-only JS word boundary.
    const literal=value.split(/\s+/u).map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('\\s+');
    const regex=new RegExp(exact.checked?'(?<!'+chars+')'+literal+'(?!'+chars+')':literal,sensitive.checked?'gu':'giu');
    const raw=readerStorage.getItem(libraryKey);
    const {documents,active}=parseReaderLibrary(raw);
    const books=new Map<string,ReaderDocument[]>();
    for(const doc of documents){
      const id=doc.book?.id??doc.id;
      if(!books.has(id))books.set(id,[]);
      books.get(id)!.push(doc);
    }
    let count=0,matched=0,skipped=0,scanned=0,start=performance.now(),previews=0;
    stop.hidden=false;
    const progress=()=>{status.textContent=t('Проверено разделов','Sections scanned')+' '+scanned+' / '+documents.length+' · '+t('Совпадений','Matches')+' '+count;};
    progress();await pause();
    for(const docs of books.values()){
      let total=0;
      const group=el('details'),head=el('summary'),title=el('strong',docs[0].book?.title??docs[0].title);
      const n=el('span');head.append(title,n);group.append(head);
      for(const doc of docs.sort((a,b)=>(a.book?.number??0)-(b.book?.number??0))){
        if(!valid(run))return;
        if(scanned%50===0&&raw!==readerStorage.getItem(libraryKey))throw Error('changed');
        let text='';
        try{
          text=doc.book?await readBookSection(doc.id,doc.book.id):
            doc.id===active?byId<HTMLTextAreaElement>('reader-text').value:readerStorage.getItem(textKey(doc.id))??'';
        }catch{skipped++;}
        if(!valid(run))return;
        scanned++;
        regex.lastIndex=0;
        for(let found=regex.exec(text);found;found=regex.exec(text)){
          const offset=found.index,end=regex.lastIndex;
          total++;count++;
          if(total<=60&&previews<1200){
            const row=button('');row.className='desk-hit';previews++;
            const place=doc.book?.format==='pdf'?t('Страница ','Page ')+(doc.book.pageLabel||doc.book.page):
              doc.book?.chapter||doc.author||'TXT';
            const snippet=el('span');
            snippet.append((offset>64?'…':'')+text.slice(Math.max(0,offset-64),offset),el('mark',text.slice(offset,Math.min(end,offset+200))),
              text.slice(end,end+90)+(text.length>end+90?'…':''));
            row.append(el('small',place),snippet);
            // Do not retain the entire chapter through a closure on a match.
            bindVisit(row,doc.id,offset,(' '+text.slice(offset,Math.min(end,offset+200))).slice(1));
            group.append(row);
          }
          if(count%2048===0&&performance.now()-start>24){progress();await pause();start=performance.now();if(!valid(run))return;}
        }
        if(performance.now()-start>24){progress();await pause();start=performance.now();}
      }
      if(!valid(run))return;
      if(total){
        n.textContent=total.toLocaleString();group.open=matched<3;matched++;
        if(total>group.childElementCount-1)group.append(el('p',t('Показана только часть совпадений. Уточните запрос.','Showing a subset. Refine your search.')));
        results.append(group);
      }
    }
    if(!valid(run))return;
    stop.hidden=true;
    status.textContent=(count?t('Совпадений','Matches')+' '+count+' · '+t('Книг','Books')+' '+matched:t('Совпадений нет','No matches'))+
      (skipped?' · '+t('Недоступно разделов','Missing sections')+' '+skipped:'');
    if(!count)results.append(el('p',idle));
  }
  function bindVisit(row:HTMLButtonElement,id:string,offset:number,quote:string){
    row.onclick=async()=>{
      cancel();dlg.close();
      try{if(await visit(id,offset,quote))return;}catch{/* stale location */}
      status.textContent=t('Текст изменился. Повторите поиск.','The text changed. Please search again.');
      dlg.showModal();
    };
  }
  function runSearch(){
    void find().catch(()=>{
      cancel();status.textContent=t('Библиотека изменилась или недоступна. Повторите поиск.','Library changed or unavailable. Please try again.');
    });
  }
  form.onsubmit=e=>{e.preventDefault();runSearch();};
  sensitive.onchange=exact.onchange=runSearch;
  query.oninput=()=>{
    if(!query.value.trim()){cancel();results.replaceChildren();status.textContent=idle;}
    else if(query.value.trim()!==last||previousMode!==String(exact.checked)+String(sensitive.checked)){
      cancel();status.textContent=t('Нажмите Enter для нового поиска.','Press Enter for a new search.');results.replaceChildren();
    }
  };
  return ()=>{
    if(dlg.open){query.focus();return;}
    const inReader=!!byId('reader-panel').getClientRects().length;
    const selected=excerpt().text;
    query.value=(selected||(!inReader&&byId<HTMLInputElement>('q').value.trim())||last).slice(0,160);
    dlg.showModal();query.focus();query.select();runSearch();
  };
}

function speech(){
  const api=window.platinumDesktop!;
  const dlg=sheet('read-aloud',t('Прочитать вслух','Read aloud'));
  const input=el('textarea');input.maxLength=2000;input.rows=4;
  input.placeholder=t('Выделите фразу в книге или введите текст','Select a passage or enter some text');
  input.setAttribute('aria-label',input.placeholder);
  const options=el('div'),lang=el('select'),rate=el('select');
  options.className='desk-filters';
  lang.setAttribute('aria-label',t('Язык голоса','Voice language'));
  rate.setAttribute('aria-label',t('Скорость','Speed'));
  for(const [key,name] of Object.entries({en:'English',ru:'Русский',de:'Deutsch',fr:'Français',es:'Español',it:'Italiano',pt:'Português',pl:'Polski',nl:'Nederlands',el:'Ελληνικά'}))
    lang.add(new Option(name,key));
  for(const [key,name] of [['-2',t('Медленно','Slow')],['0',t('Обычно','Normal')],['2',t('Быстро','Fast')]])
    rate.add(new Option(name,key));
  const say=button(t('Слушать','Play'),'read-play'),stop=button(t('Стоп','Stop'),'read-stop'),message=el('p');
  say.classList.add('desk-primary');stop.hidden=true;
  message.setAttribute('role','status');
  const word=button(t('Слово','Word')),sentence=button(t('Предложение','Sentence'));
  options.append(lang,rate,say,stop);
  const modes=el('div');modes.className='desk-filters';modes.append(word,sentence);
  dlg.append(modes,input,options,message);
  let generation=0;
  const hint=t('Используется установленный системный голос. Текст остаётся на устройстве.','Uses an installed system voice. Text stays on your device.');
  function silence(){
    generation++;
    if(!stop.hidden)void api.silence();
    stop.hidden=true;say.disabled=false;
  }
  dlg.onclose=()=>{
    silence();
    // Drop references to the previous passage when the sheet closes.
    sentence.onclick=word.onclick=null;
    input.value='';
  };
  stop.onclick=()=>{silence();message.textContent=hint;};
  say.onclick=async()=>{
    if(!input.value.trim()){input.focus();return;}
    silence();const id=generation;
    say.disabled=true;stop.hidden=false;message.textContent=t('Читаю…','Reading…');
    const result=await api.speak({text:input.value,language:lang.value,rate:Number(rate.value)}).catch(()=>'unavailable');
    if(id!==generation)return;
    stop.hidden=true;say.disabled=false;
    message.textContent=result==='ok'?hint:result==='invalid'?t('Введите до 2 000 символов.','Enter up to 2,000 characters.'):
      t('Проверьте, установлен ли системный голос для выбранного языка.','Check whether a system voice is installed for this language.');
  };
  rate.onchange=()=>localStorage.setItem('platinum-speech-rate',rate.value);
  lang.onchange=()=>localStorage.setItem('platinum-speech-language',lang.value);
  return (fromSearch=false)=>{
    if(dlg.open)return;
    const selected=excerpt(),active=!fromSearch&&activeWord(),q=byId<HTMLInputElement>('q');
    const raw=(fromSearch?q.value:selected.text||(active?active.textContent:q.value))??'';
    const language=selected.lang.split('-')[0]||(!fromSearch&&active&&
      (byId<HTMLInputElement>('reader-german').checked?'de':byId<HTMLInputElement>('reader-french').checked?'fr':
        byId<HTMLInputElement>('reader-english').checked?'en':''))||localStorage.getItem('platinum-speech-language')||'en';
    lang.value=/[а-яё]/iu.test(raw)?'ru':language;if(!lang.value)lang.value='en';
    rate.value=localStorage.getItem('platinum-speech-rate')||'0';if(!rate.value)rate.value='0';
    input.value=raw.slice(0,2000);
    message.textContent=raw.length>2000?t('Взяты первые 2 000 символов.','Using the first 2,000 characters.'):hint;
    modes.hidden=!active;
    if(active){
      const offset=Number(active.dataset.offset);
      const source=byId<HTMLTextAreaElement>('reader-text').value;
      word.onclick=()=>{input.value=active.textContent??'';};
      sentence.onclick=()=>{
        // Only segment the neighbourhood of the selected word.
        const start=Math.max(0,offset-980);
        const segmenter=new Intl.Segmenter(lang.value,{granularity:'sentence'});
        const segment=segmenter.segment(source.slice(start,offset+1020)).containing(offset-start);
        if(segment)input.value=segment.segment.trim();
      };
    }
    dlg.showModal();(raw?say:input).focus();
  };
}

export function readingDesk(visit:Visit){
  const concordance=search(visit),voice=speech();
  const find=button(t('Поиск по книгам','Search all books'),'reader-concordance');
  const read=button(t('Прочитать вслух','Read aloud'),'reader-speech');
  for(const btn of [find,read])btn.onpointerdown=e=>e.preventDefault();
  find.onclick=concordance;read.onclick=()=>voice();
  byId('reader-coverage').after(find,read);
  const study=byId<HTMLButtonElement>('reader-make-card');
  if(study){
    const speak=button(t('Озвучить','Listen'),'reader-speak-selection');
    speak.onpointerdown=e=>e.preventDefault();
    speak.onclick=()=>voice();
    const update=()=>{speak.disabled=study.disabled;};
    new MutationObserver(update).observe(study,{attributes:true,attributeFilter:['disabled']});
    update();study.after(speak);
  }
  const listen=button('','speak-query');
  listen.title=t('Произнести слово','Pronounce word');listen.setAttribute('aria-label',listen.title);
  listen.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
  listen.onclick=()=>voice(true);byId('q').after(listen);
  return {concordance,voice};
}
