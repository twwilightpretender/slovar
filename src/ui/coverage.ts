import {collectCoverage,summarizeCoverage,csvCell,MAX_COVERAGE_SOURCES,type CoverageBook,type CoverageCorpus,type CoverageSection,type CoverageWord} from '../core/coverage';
import {importEpub,type ImportedBook} from './reader-epub';
import {decodeReaderText} from './reader-files';
import type {ReadingDraft} from '../core/flashcards';
import {uiEnglish} from './locale';
import {coverById} from './platinum-covers';
import './coverage.css';
const t=(ru:string,en:string)=>uiEnglish()?en:ru;
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text:string,fn:()=>void,id='')=>Object.assign(el('button',text),{type:'button',className:'chip',onclick:fn,id});
const label=(name:string,field:HTMLElement)=>{const l=el('label');l.append(el('span',name),field);return l;};
const option=(value:string,text:string)=>new Option(text,value);
const num=(n:number)=>n.toLocaleString(uiEnglish()?'en':'ru');
const percent=(n:number,total:number)=>total?(100*n/total).toLocaleString(uiEnglish()?'en':'ru',{maximumFractionDigits:1})+'%':'—';
const codes=['—','≈','~','✓'];
const meaning=(n:number)=>[t('Нет в индексе','Not indexed'),t('Возможная лемма','Candidate lemma'),t('Нормализованное совпадение','Normalized spelling'),t('Точная словоформа','Literal word form')][n];
const pause=()=>new Promise<void>(r=>setTimeout(r,0));
export interface CoverageSource {id:string;name:string;language:string;enabled:boolean;to:string;type:string;bidirectional?:boolean}
export interface CoverageLibraryItem {id:string;title:string;author?:string;language?:string}
interface Actions {
 remote?:boolean;
 generation:()=>number|undefined;
 indexing:()=>boolean;
 cardsAvailable:boolean;
 createCard?:(draft:ReadingDraft,added?:()=>void)=>void;
 startDeck?:(name:string)=>void;
 cardArticles:(generation:number,ids:string[],word:string)=>Promise<Map<string,string[]>>;
 sources:()=>CoverageSource[];
 library:()=>CoverageLibraryItem[];
 readBook:(id:string,check:()=>void)=>Promise<CoverageBook>;
 setLanguage?:(id:string,language:string)=>boolean;
 current:()=>{id:string;group?:string}|undefined;
 lookup:(generation:number,ids:string[],rows:{word:string;lemmas?:string[]}[],detail?:boolean)=>Promise<{matches:Uint8Array;headings?:string[]}>;
 lemmas:(words:string[])=>Promise<import('../linguistics/en').CoverageLemmas|undefined>;
 openWord:(generation:number,id:string,heading:string,word:string,card:boolean,deck:string)=>Promise<void>;
 openSection:(id:string,offset?:number)=>Promise<boolean>;
}
interface Result {book:CoverageBook;sections:CoverageSection[];corpus:CoverageCorpus;dicts:CoverageSource[];generation:number;matrix:Uint8Array;summary:ReturnType<typeof summarizeCoverage>;morphology:boolean}
export function importedCoverage(book:ImportedBook):CoverageBook{
 const sections:CoverageSection[]=[];
 for(const p of book.parts){
  const last=sections.at(-1);
  // Parts are contiguous slices of the same XHTML; never insert whitespace at split boundaries.
  if(p.part>1&&last?.group===p.path)last.text+=p.text;
  else sections.push({title:p.chapter,group:p.path,text:p.text});
 }
 return {title:book.title,author:book.author,language:book.language,sections};
}
// The desktop preview reuses the same dictionary generation and card actions.
export let chapterTools:Pick<Actions,'remote'|'sources'|'generation'|'indexing'|'startDeck'|'cardArticles'>|undefined;
export function attachCoverage(actions:Actions){
 if(actions.cardsAvailable)chapterTools=actions;
 const dialog=el('dialog');dialog.id='coverage-workspace';dialog.setAttribute('aria-labelledby','coverage-title');
 const head=el('header');head.className='coverage-head';const title=el('h2',t('Анализ книги','Lexical Coverage'));title.id='coverage-title';
 const close=button(t('Закрыть','Close'),()=>dialog.close(),'coverage-close');head.append(title,close);
 const intro=el('p',actions.createCard?t('Подбор слов для карточек и проверка по словарям выполняются на устройстве.','Word suggestions and dictionary checks run on this device.'):t('Лексический профиль книги · локальный анализ по словарным индексам','Lexical profile of a book · local dictionary-index analysis'));intro.className='coverage-sub';
 const controls=el('section');controls.className='coverage-controls';
 const books=el('select');books.id='coverage-book';books.setAttribute('aria-label',t('Книга из Bibliotheca','Book from Bibliotheca'));
 const file=el('input');file.type='file';file.accept='.epub,.txt,.pdf,application/pdf,application/epub+zip,text/plain';file.id='coverage-file';file.hidden=true;
 const importBtn=button(t('Открыть EPUB / TXT / PDF','Open EPUB / TXT / PDF'),()=>file.click(),'coverage-import');
 const bookLine=el('div');bookLine.id='coverage-book-title';bookLine.className='coverage-book-title';
 const lang=el('select');lang.id='coverage-language';lang.setAttribute('aria-label',t('Язык анализа','Analysis language'));for(const [v,n] of [['',t('Не выбран','Not selected')],['en','English'],['fr','Français'],['de','Deutsch'],['zh','中文'],['ja','日本語'],['other',t('Другой','Other')]])lang.add(option(v,n));
 const scope=el('select');scope.id='coverage-section';scope.setAttribute('aria-label',t('Раздел книги','Book section'));
 const sourceBox=el('details');sourceBox.className='coverage-sources';
 const sourceSummary=el('summary');const sourceRows=el('div');sourceRows.id='coverage-source-list';
 const refresh=button(t('Обновить список','Refresh sources'),()=>{refreshSources();refreshBooks();});
 const sourceTools=el('div');sourceTools.className='coverage-source-tools';
 const all=button(t('Все готовые','All ready'),()=>{customSources=true;selected=new Set(available.map(s=>s.id));renderSources();invalidate();});
 const none=button(t('Снять выбор','Clear selection'),()=>{customSources=true;selected.clear();renderSources();invalidate();});
 const defaults=button(t('По языку книги','Book language'),()=>{selectDefaults();renderSources();invalidate();});
 sourceTools.append(all,none,defaults,refresh);sourceBox.append(sourceSummary,sourceTools,sourceRows);
 const morph=el('input');morph.type='checkbox';morph.id='coverage-morph';morph.checked=true;
 const morphLabel=label(t('Возможные английские леммы (локальный пакет, если установлен)','Candidate English lemmas (installed local package)'),morph);morphLabel.className='coverage-morph';
 const run=button(actions.remote?t('Проверить на сервере…','Check on server…'):t('Анализировать','Analyze'),()=>void analyze(),'coverage-run');run.classList.add('coverage-primary');
 const picks=button(t('Слова для карточек','Words to study'),()=>void analyze(true),'coverage-picks');
 const hint=el('p',t('«Слова для карточек» покажут долю знакомой лексики и подберут слова для вашей цели. Для английского, французского и немецкого. Словари не требуются.','Words to study shows familiar vocabulary and suggests words for your goal. Available in English, French and German. No dictionaries required.'));
 hint.className='coverage-note';
 const cancel=button(t('Отменить','Cancel'),()=>stop(),'coverage-cancel');cancel.hidden=true;
 const progress=el('progress');progress.hidden=true;progress.max=1;progress.value=0;progress.setAttribute('aria-label',t('Ход анализа','Analysis progress'));
 const status=el('p');status.id='coverage-status';status.setAttribute('role','status');
 const foot=el('div');foot.className='coverage-actions';
 if(actions.createCard)foot.append(picks);
 foot.append(run,cancel,progress);
 const note=el('p',t('Числа без букв исключены; регистр не различается. Совпадения в заголовках не подтверждают значение в контексте. В EPUB анализируется извлечённый текст, включая заголовки и возможные примечания. Сегментация китайского, японского и других текстов без пробелов пока не поддерживается.','Standalone numbers are excluded; case is ignored. Indexed matches do not establish meaning in context. EPUB analysis includes extracted headings and possible notes. Segmentation of Chinese, Japanese and other unspaced texts is not supported yet.'));note.className='coverage-note';
 controls.append(label(t('Книга из Bibliotheca','Book from Bibliotheca'),books),importBtn,file,bookLine,label(t('Объём анализа','Analysis scope'),scope),label(t('Язык текста','Text language'),lang),sourceBox,morphLabel,foot,note);
 const output=el('section');output.id='coverage-results';
 const narrow=window.matchMedia('(max-width:820px)');
 const settings=el('div'),selection=el('span');
 settings.className='coverage-selection';settings.hidden=true;
 const edit=button('',()=>{setExpanded(!!controls.hidden);},'coverage-edit');
 controls.id='coverage-controls';edit.setAttribute('aria-controls',controls.id);
 settings.append(selection,edit);dialog.append(head,settings,intro,controls,status,output);document.body.append(dialog);
 function setExpanded(expanded:boolean){
  intro.hidden=controls.hidden=!expanded;
  edit.textContent=expanded?t('Свернуть','Collapse'):t('Изменить','Edit');
  edit.setAttribute('aria-expanded',String(expanded));
 }
 function showSummary(details:string,focus:HTMLElement){
  selection.textContent=[scope.selectedOptions[0]?.text,lang.value&&lang.value.toUpperCase(),details].filter(Boolean).join(' · ');
  settings.hidden=false;setExpanded(false);
  dialog.scrollTop=0;focus.focus({preventScroll:true});
 }
 if(actions.createCard)foot.before(hint);
 let book:CoverageBook|undefined,available:CoverageSource[]=[],selected=new Set<string>(),result:Result|undefined;
 let revision=0,busy=false,customSources=false,sourceGeneration:number|undefined,loadedChoice='';
 const syncControls=()=>{
  run.disabled=busy||!book||!selected.size||selected.size>MAX_COVERAGE_SOURCES||actions.generation()===undefined;
  picks.disabled=busy||!book||!['fr','de','en'].includes(lang.value);
  picks.classList.toggle('coverage-primary',run.disabled);
  const wordsOnly=!!actions.createCard&&!available.length;
  sourceBox.hidden=run.hidden=note.hidden=wordsOnly;
  if(actions.remote)intro.textContent=available.length
   ?t('Подбор слов для карточек работает на устройстве. Проверка на сервере передаст список слов только с вашего согласия.','Word suggestions run on this device. Server coverage sends a word list only with your permission.')
   :t('Проверка по серверным словарям недоступна. Подбор слов для карточек работает на устройстве.','Server coverage is unavailable. Word suggestions still run on this device.');
  morphLabel.hidden=!!actions.remote||wordsOnly||lang.value!=='en';
  books.disabled=busy;importBtn.disabled=busy;scope.disabled=busy||!book;lang.disabled=busy||!book;
  morph.disabled=busy||lang.value!=='en';cancel.hidden=!busy;progress.hidden=!busy;
  sourceBox.querySelectorAll('input,button').forEach(e=>(e as HTMLInputElement|HTMLButtonElement).disabled=busy);
 };
 function invalidate(){
  result=undefined;narrow.onchange=null;output.replaceChildren();
  if(!settings.hidden){settings.hidden=true;setExpanded(true);status.textContent='';}
  syncControls();
 }
 function selectDefaults(){
  customSources=false;
  const code=lang.value;
  const same=available.filter(s=>code&&s.language===code),pool=same.length?same:available;
  selected=new Set(pool.filter(s=>s.enabled).map(s=>s.id));if(!selected.size)selected=new Set(pool.map(s=>s.id));
 }
 function renderSources(){
  sourceSummary.textContent=t('Словари для анализа','Dictionaries to analyze')+' · '+selected.size+'/'+available.length+(selected.size>MAX_COVERAGE_SOURCES?t(' · выберите не более ',' · select at most ')+MAX_COVERAGE_SOURCES:'');
  sourceRows.replaceChildren();
  for(const s of available){
   const row=el('label');row.className='coverage-source-row';const check=el('input');check.type='checkbox';check.checked=selected.has(s.id);check.dataset.source=s.id;
   const img=el('img');img.className='pd-cover';img.alt='';img.src=coverById(s.id);const name=el('span',s.name);name.append(el('small',s.language));
   check.onchange=()=>{customSources=true;if(check.checked)selected.add(s.id);else selected.delete(s.id);sourceSummary.textContent=t('Словари для анализа','Dictionaries to analyze')+' · '+selected.size+'/'+available.length+(selected.size>MAX_COVERAGE_SOURCES?t(' · выберите не более ',' · select at most ')+MAX_COVERAGE_SOURCES:'');invalidate();};
   row.append(check,img,name);sourceRows.append(row);
  }
  syncControls();
 }
 function refreshSources(){
  const gen=actions.generation();available=actions.sources();
  if(gen!==sourceGeneration){sourceGeneration=gen;selectDefaults();invalidate();}else selected=new Set([...selected].filter(id=>available.some(s=>s.id===id)));
  renderSources();
 }
 // Individual dictionaries can be ready before their shared lookup index.
 // Preserve a running word selection and any deliberate source choices.
 window.addEventListener('library-source-changed',()=>{
  if(!dialog.open||sourceGeneration!==undefined||actions.generation()===undefined)return;
  sourceGeneration=actions.generation();available=actions.sources();
  if(!customSources)selectDefaults();
  renderSources();
 });
 const chosenLanguages=new Map<string,{original?:string;language:string}>();
 function setBook(value:CoverageBook,group=''){
  const choice=chosenLanguages.get(loadedChoice);
  const language=choice&&choice.original===value.language?choice.language:value.language;
  book={...value,language};
  const code=language?.toLowerCase().split(/[-_]/)[0]||'';
  lang.value=['en','fr','de','zh','ja',''].includes(code)?code:'other';
  bookLine.textContent=[value.title,value.author,language].filter(Boolean).join(' · ');
  scope.replaceChildren(option('',t('Вся книга / текст','Entire book / text')));
  for(const [i,s] of value.sections.entries())scope.add(option(String(i+1),(i+1)+'. '+s.title));
  if(actions.remote&&value.sections.length>1)scope.value='1';
  if(group){const idx=value.sections.findIndex(s=>s.group===group);if(idx>=0)scope.value=String(idx+1);}
  selectDefaults();renderSources();invalidate();
 }
 function refreshBooks(){
  const items=actions.library();books.replaceChildren(option('',t('Выберите сохранённую книгу','Choose a saved book')),...items.map(x=>option(x.id,[x.title,x.author].filter(Boolean).join(' · '))));
  if(items.some(x=>x.id===loadedChoice))books.value=loadedChoice;
 }
 function stop(){revision++;busy=false;progress.hidden=true;status.textContent=t('Операция отменена.','Operation canceled.');syncControls();}
 async function load(id:string,group=''){
  const mine=++revision;
  loadedChoice='';book=undefined;bookLine.textContent='';lang.value='';scope.replaceChildren();
  busy=!!id;invalidate();status.textContent='';
  if(!id)return;
  status.textContent=t('Читаю книгу…','Reading book…');
  try{const b=await actions.readBook(id,()=>{if(mine!==revision)throw Error('Canceled');});if(mine!==revision)return;loadedChoice=id;setBook(b,group);status.textContent='';}
  catch(e){if(mine===revision)status.textContent=String(e);}
  finally{if(mine===revision){busy=false;syncControls();}}
 }
 books.onchange=()=>void load(books.value);
 file.onchange=async()=>{
  const f=file.files?.[0];file.value='';if(!f)return;
  const mine=++revision;busy=true;book=undefined;bookLine.textContent='';scope.replaceChildren();invalidate();status.textContent=t('Извлекаю текст…','Extracting text…');syncControls();
  try{
   let b:CoverageBook;
   if(/\.epub$/i.test(f.name))b=importedCoverage(await importEpub(f,()=>{if(mine!==revision)throw Error('Canceled');}));
   else if(/\.pdf$/i.test(f.name))b=importedCoverage(await (await import('./reader-pdf')).importPdf(f,(done,total)=>{
    if(mine===revision)status.textContent=t('Читаю страницы PDF · ','Reading PDF pages · ')+done+' / '+total;
   },()=>mine!==revision));
   else if(/\.txt$/i.test(f.name)){if(f.size>80*1024*1024)throw Error('TXT exceeds 80 MiB');b={title:f.name,sections:[{title:f.name,text:decodeReaderText(await f.arrayBuffer())}]};}
   else throw Error(t('Выберите EPUB, PDF или TXT.','Choose EPUB, PDF or TXT.'));
   if(mine!==revision)return;loadedChoice='';books.value='';setBook(b);status.textContent=t('Файл прочитан. В Bibliotheca он не сохранялся.','File loaded. It was not saved to Bibliotheca.');
  }catch(e){if(mine===revision)status.textContent=String(e);}
  finally{if(mine===revision){busy=false;syncControls();}}
 };
 scope.onchange=()=>invalidate();morph.onchange=()=>invalidate();
 lang.onchange=()=>{
  if(book){
   if(loadedChoice){
    if(actions.setLanguage?.(loadedChoice,lang.value))chosenLanguages.delete(loadedChoice);
    else{
     const previous=chosenLanguages.get(loadedChoice);
     chosenLanguages.set(loadedChoice,{original:previous?previous.original:book.language,language:lang.value});
    }
   }
   book={...book,language:lang.value};
   bookLine.textContent=[book.title,book.author,lang.value].filter(Boolean).join(' · ');
  }
  selectDefaults();renderSources();invalidate();status.textContent='';
 };
 async function makeSet(words:Pick<CoverageWord,'word'|'contexts'>[],sections:CoverageSection[],added?:()=>void,preselectAll=false){
  if(!book||!actions.startDeck)return;
  const {startDeck}=actions,view=output.firstElementChild;
  const current=()=>dialog.open&&output.firstElementChild===view;
  try{
   const {openBookCards}=await import('./book-cards');
   if(!current())return;
   openBookCards({
    words,sections,preselectAll,title:book.title,language:lang.value||'other',remote:!!actions.remote,current,
    sources:()=>sourceGeneration===undefined&&actions.indexing()?undefined:available.filter(s=>selected.has(s.id)),
    lookup:(ids,word)=>actions.cardArticles(sourceGeneration!,ids,word),
    start:name=>{added?.();dialog.close();startDeck(name);},
   });
  }catch{
   status.textContent=t('Не удалось открыть карточки или отметки. Проверьте доступ к хранилищу.','Could not open cards or reading choices. Check storage access.');
   status.scrollIntoView({block:'nearest'});
  }
 }
 async function analyze(forStudy=false){
  if(!book||busy)return;
  const generation=forStudy?0:actions.generation();if(generation===undefined)return;
  const b=book,dicts=available.filter(s=>selected.has(s.id));
  if(/^(zh|ja|th|lo|km|my)(?:[-_]|$)/i.test(b.language||'')||/^(zh|ja|th|lo|km|my)$/.test(lang.value)){status.textContent=t('Для этого языка ещё нужна отдельная сегментация текста.','This language requires segmentation that is not implemented yet.');return;}
  if(!forStudy&&(!dicts.length||dicts.length>MAX_COVERAGE_SOURCES))return;
  const sections=scope.value?[b.sections[Number(scope.value)-1]]:b.sections;
  // Detect unsegmented runs independently of unreliable/missing metadata.
  if(sections.some(s=>/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]{2,}/u.test(s.text))){
   status.textContent=t('В тексте обнаружена письменность, требующая отдельной сегментации. Анализ пока не поддерживается.','Text contains a script requiring segmentation. Analysis is not supported yet.');return;
  }
  const mine=++revision;busy=true;invalidate();progress.removeAttribute('value');
  const current=()=>{if(mine!==revision||!dialog.open||!forStudy&&generation!==actions.generation())throw Error(t('Анализ прерван: библиотека изменилась или запрос отменён.','Analysis interrupted: library changed or request canceled.'));};
  const check=async()=>{await pause();current();};
  status.textContent=t('Собираю частотный словарь…','Collecting word frequencies…');syncControls();
  try{
   const corpus=forStudy
    ?await (await import('../core/reading-corpus')).collectReadingCorpus(sections,check)
    :await collectCoverage(sections,check);
   current();
   if(!corpus.tokens)throw Error(t('Нет распознанных слов. Для скана PDF нужен текстовый слой.','No recognized words. Scanned PDFs require a text layer.'));
   if(forStudy&&actions.createCard){
    const {studyWords}=await import('./study-words');
    current();
    const panel=studyWords(corpus,sections,b.title,lang.value,actions.createCard,(words,added,all)=>void makeSet(words,sections,added,all));
    output.append(panel);
    status.textContent=t('Слов в тексте · ','Word tokens · ')+num(corpus.tokens);
    panel.focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
    return;
   }
   if(actions.remote){
    const count=num(corpus.words.length);
    const range=scope.value?t('Выбран один раздел. ','One section selected. '):t('Выбран весь текст. ','Entire text selected. ');
    const question=range+t(
     `Отправить на сервер словаря список разных словоформ (${count}) и номера выбранных словарей? В списке могут быть имена и личные данные. При открытии подробностей выбранное слово отправится повторно. Файл, название книги, цитаты, частоты и порядок слов останутся на устройстве.`,
     `Send ${count} distinct word forms and the selected dictionary IDs to the dictionary server? The list may reveal names and personal information. Opening details sends the selected word again. The file, book title, excerpts, frequencies and word order stay on this device.`);
    if(!window.confirm(question)){status.textContent=t('Список слов не отправлен.','Word list was not sent.');return;}
   }
   const matrix=new Uint8Array(corpus.words.length*dicts.length);
   const ids=dicts.map(s=>s.id);
   // Corpus order reveals frequency ranks. Send alphabetically and restore row positions locally.
   const order=actions.remote?corpus.words.map((_,i)=>i).sort((a,b)=>corpus.words[a].word.localeCompare(corpus.words[b].word)):undefined;
   let morphology=!actions.remote&&morph.checked&&lang.value==='en',packageHash:string|undefined;
   for(let i=0;i<corpus.words.length;i+=256){
    current();
    const rows=order?order.slice(i,i+256).map(index=>corpus.words[index]):corpus.words.slice(i,i+256);
    if(morphology){
     const ls=await actions.lemmas(rows.map(r=>r.word));current();
     if((!ls&&packageHash!==undefined)||(ls&&packageHash!==undefined&&ls.hash!==packageHash))throw Error(t('Языковой пакет изменился. Повторите анализ.','Language package changed. Run the analysis again.'));
     if(!ls)morphology=false;else{packageHash=ls.hash;if(ls.lemmas.length!==rows.length)throw Error('Invalid lemma response');rows.forEach((r,j)=>r.lemmas=ls.lemmas[j]);}
    }
    const batch=await actions.lookup(generation,ids,rows.map(r=>({word:r.word,lemmas:r.lemmas})));current();
    if(batch.matches.length!==rows.length*ids.length)throw Error('Invalid coverage response');
    if(order)rows.forEach((_,j)=>matrix.set(batch.matches.subarray(j*ids.length,(j+1)*ids.length),order[i+j]*ids.length));
    else matrix.set(batch.matches,i*ids.length);
    progress.value=Math.min(1,(i+rows.length)/corpus.words.length);
    status.textContent=t('Проверено словоформ: ','Word forms checked: ')+num(i+rows.length)+' / '+num(corpus.words.length);
    await check();
   }
   const summary=summarizeCoverage(corpus,matrix,ids.length);current();
   result={book:b,sections,corpus,dicts,generation,matrix,summary,morphology};
   status.textContent=t('Анализ завершён. ','Analysis complete. ')+(morphology?t('Английские леммы — кандидаты, не подтверждённые контекстом.','English lemmas are candidates, not context-verified.'):t('Без лемматизации.','Without lemmatization.'));
   renderResult(result);
  }catch(e){if(mine===revision){invalidate();status.textContent=String(e);}}
  finally{if(mine===revision){busy=false;syncControls();}}
 }
 function renderResult(r:Result){
  output.replaceChildren();const {corpus,summary,dicts,matrix,sections}=r,n=dicts.length;
  const types=corpus.words.length,missingCount=types-summary.types;
  const h=el('h3',r.book.title);h.tabIndex=-1;
  const metrics=el('section');metrics.className='coverage-metrics';
  const totals=el('p',t('Вхождения · ','Tokens · '));
  totals.append(el('strong',num(corpus.tokens)),t('   /   Разные формы · ','   /   Distinct forms · '),el('strong',num(types)));
  const found=el('table'),columnsHead=el('tr');
  for(const name of [t('Метод','Method'),t('Вхождения','Tokens'),t('Формы','Forms')])columnsHead.append(el('th',name));
  found.createTHead().append(columnsHead);
  const methods=found.createTBody();
  function method(name:string,tokens:number,forms:number){
   const line=el('tr');
   line.append(el('th',name));
   for(const [count,total] of [[tokens,corpus.tokens],[forms,types]]){
    const value=el('td');
    value.append(el('strong',percent(count,total)),el('small',num(count)+' / '+num(total)));
    line.append(value);
   }
   methods.append(line);
  }
  method(t('Точно','Literal'),summary.exactTokens,summary.exactTypes);
  method(t('С нормализацией','With normalization'),summary.normalizedTokens,summary.normalizedTypes);
  if(r.morphology)method(t('С кандидатами','With candidates'),summary.tokens,summary.types);
  const missing=el('p',t('Не найдено форм · ','Missing forms · ')+num(missingCount)+t(' из ',' of ')+num(types)+
   t('. Вхождений · ','. Tokens · ')+num(corpus.tokens-summary.tokens)+t(' из ',' of ')+num(corpus.tokens));
  const jump=button(missingCount?t('Показать ненайденные · ','Show missing · ')+num(missingCount):t('Показать все формы','Show all forms'),()=>{
   source.value=absent.value=query.value='';kind.value=missingCount?'none':'all';page=0;renderRows();
   matrixHeading.scrollIntoView({block:'start'});kind.focus({preventScroll:true});
  },'coverage-show-missing');
  jump.classList.add('coverage-primary');
  metrics.append(missing,jump,totals,found);
  output.append(h,metrics);
  showSummary(t('Словари · ','Dictionaries · ')+num(n),h);
  const dictTable=el('table');dictTable.className='coverage-dict-table';
  const dictHead=el('tr');for(const v of [t('Словарь','Dictionary'),t('Точное · формы','Literal · forms'),t('Точное · употребления','Literal · tokens'),t('Нормализованные · формы','Normalized · forms'),...(!r.morphology?[]:[t('С кандидатами · формы','Including candidates · forms')]),t('Уникальный вклад · формы','Unique contribution · forms')])dictHead.append(el('th',v));const dh=el('thead');dh.append(dictHead);dictTable.append(dh);const db=el('tbody');
  for(const i of dicts.map((_,i)=>i).sort((a,b)=>summary.dicts[b].exactTypes-summary.dicts[a].exactTypes)){
   const d=dicts[i],v=summary.dicts[i],tr=el('tr'),name=el('td');const img=el('img');img.className='pd-cover';img.alt='';img.src=coverById(d.id);name.append(img,el('span',d.name));tr.append(name,el('td',percent(v.exactTypes,corpus.words.length)),el('td',percent(v.exactTokens,corpus.tokens)),el('td',percent(v.normalizedTypes,corpus.words.length)),...(!r.morphology?[]:[el('td',percent(v.types,corpus.words.length))]),el('td',num(v.uniqueTypes)));db.append(tr);
  }dictTable.append(db);
  const scroll=(table:HTMLElement)=>{const w=el('div');w.className='coverage-scroll';w.tabIndex=0;w.append(table);return w;};
  const sources=el('details');sources.className='coverage-chapters';
  sources.append(el('summary',t('Покрытие по словарям','Dictionary coverage')+' · '+num(n)),scroll(dictTable),el('p',!r.morphology?t('Уникальный вклад учитывает формы, найденные только в этом словаре среди выбранных.','Unique contribution counts forms found only in this dictionary among selected sources.'):t('Уникальный вклад: формы, найденные только в этом словаре среди выбранных (включая кандидатов).','Unique contribution: forms found only in this dictionary among selected sources (including candidates).')));
  output.append(sources);
  if(sections.length>1){
   const chapter=el('details');chapter.className='coverage-chapters';chapter.append(el('summary',t('Лексическая карта по разделам','Lexical map by section')+' · '+sections.length));
   for(const [i,s] of sections.entries()){const v=summary.chapters[i],line=el('div');line.className='coverage-chapter';const bar=el('progress');bar.max=v.tokens||1;bar.value=v.exact;bar.setAttribute('aria-label',s.title);line.append(el('span',s.title),bar,el('small',t('Точно · ','Literal · ')+percent(v.exact,v.tokens)+t(' · Всего найдено · ',' · All matches · ')+percent(v.possible,v.tokens)+t(' · Вхождения · ',' · Tokens · ')+num(v.tokens)));chapter.append(line);}output.append(chapter);
  }
  const filters=el('div');filters.className='coverage-filters';const query=el('input');query.type='search';query.placeholder=t('Найти словоформу…','Find a word form…');query.setAttribute('aria-label',query.placeholder);query.id='coverage-filter';
  const kind=el('select');kind.id='coverage-kind';kind.setAttribute('aria-label',t('Тип совпадения','Match type'));kind.replaceChildren(option('all',t('Все формы','All forms')),option('none',t('Не найдено','Not found')),...(!r.morphology?[]:[option('candidate',t('Только кандидаты','Candidates only'))]),option('normalized',t('Только нормализованные','Normalized only')),option('unique',t('Только в одном словаре','Only one dictionary')),option('exact',t('Есть точное совпадение','Has literal match')));
  const source=el('select');source.id='coverage-dict-filter';source.setAttribute('aria-label',t('Фильтр по словарю','Filter by dictionary'));source.replaceChildren(option('',t('Все словари','All dictionaries')),...dicts.map((d,i)=>option(String(i),d.name)));
  const absent=el('select');absent.id='coverage-missing-dict';absent.setAttribute('aria-label',t('Нет в словаре','Absent from dictionary'));absent.replaceChildren(option('',t('Нет в словаре…','Absent from…')),...dicts.map((d,i)=>option(String(i),d.name)));
  const columns=el('select');columns.id='coverage-columns';columns.setAttribute('aria-label',t('Столбцы словарей','Dictionary columns'));for(let i=0;i<n;i+=8)columns.add(option(String(i),(i+1)+'–'+Math.min(i+8,n)+' / '+n));columns.hidden=n<=8;
  const sort=el('select');sort.setAttribute('aria-label',t('Сортировка','Sort'));sort.replaceChildren(option('freq',t('Частые сначала','Frequent first')),option('rare',t('Редкие сначала','Rare first')),option('alpha',t('По алфавиту','Alphabetical')));
  const csv=button('',()=>{},'coverage-export');
  const full=button(t('CSV · вся матрица · ','CSV · full matrix · ')+num(types),()=>exportCsv(r),'coverage-export-all');
  const make=button('',()=>{},'coverage-create-set');make.classList.add('coverage-primary');
  filters.append(query,kind,source,absent,columns,sort);
  const tools=el('div');tools.className='coverage-actions';
  if(actions.startDeck)tools.append(make);
  tools.append(csv,full);
  let compact:boolean|undefined;
  const view=button('',()=>{compact=!(compact??narrow.matches);renderRows();},'coverage-view');
  tools.append(view);
  const legend=el('p',codes.slice(!r.morphology?2:1).reverse().map((c,i)=>c+' '+meaning(3-i)).concat('— '+meaning(0)).join('  ·  '));legend.className='coverage-note';
  const detail=el('section');detail.id='coverage-detail';detail.hidden=true;
  const table=el('table');table.id='coverage-matrix';const body=el('tbody'),thead=el('thead');table.append(thead,body);
  const viewport=scroll(table);
  // Keep the full name available by touch and keyboard, including duplicate directions.
  const short=dicts.map(d=>{
   if(/^wordnet\b/i.test(d.name))return 'WordNet';
   if(d.to&&d.language&&d.to!==d.language&&d.language.length<=3&&d.to.length<=3)
    return d.language.toUpperCase()+' → '+d.to.toUpperCase();
   return d.name.length>20?d.name.slice(0,19)+'…':d.name;
  });
  const labels=short.map((name,i)=>short.indexOf(name)===short.lastIndexOf(name)?name:name+' · '+(i+1));
  const pageInfo=el('span');pageInfo.id='coverage-page';let page=0,activeWord=-1;const pageSize=50;
  const prev=button('‹',()=>{page--;renderRows();});const next=button('›',()=>{page++;renderRows();});const pages=el('div');pages.className='coverage-actions';pages.append(prev,pageInfo,next);
  const matchAt=(i:number,d:number)=>matrix[i*n+d];
  function renderRows(){
   if(result!==r)return;
   const q=query.value.toLocaleLowerCase().trim(),d=source.value===''?-1:Number(source.value),missing=absent.value===''?-1:Number(absent.value);
   let indices=corpus.words.map((_,i)=>i).filter(i=>{
    const row=corpus.words[i];if(q&&!row.word.includes(q))return false;
    const max=summary.best[i],found=summary.sourceCounts[i];
    if(d>=0&&!matchAt(i,d)||missing>=0&&matchAt(i,missing))return false;
    return kind.value==='none'?!max:kind.value==='candidate'?max===1:kind.value==='normalized'?max===2:kind.value==='unique'?found===1:kind.value==='exact'?max===3:true;
   });
   if(sort.value==='rare')indices.sort((a,b)=>corpus.words[a].count-corpus.words[b].count||corpus.words[a].word.localeCompare(corpus.words[b].word));else if(sort.value==='alpha')indices.sort((a,b)=>corpus.words[a].word.localeCompare(corpus.words[b].word));
   activeWord=-1;detail.hidden=true;detail.replaceChildren();
   const list=compact??narrow.matches;
   view.textContent=list?t('Матрица','Matrix'):t('Список','List');
   columns.hidden=list||n<=8;legend.hidden=list;
   viewport.classList.toggle('coverage-list',list);
   viewport.scrollTop=0;
   make.textContent=t('Создать набор · ','Create set · ')+num(indices.length);
   csv.textContent=t('CSV · отобрано · ','CSV · selected · ')+num(indices.length);
   csv.disabled=make.disabled=!indices.length;
   csv.onclick=()=>exportCsv(r,indices);
   full.hidden=indices.length===types&&sort.value==='freq';
   make.onclick=()=>void makeSet(indices.map(i=>corpus.words[i]),sections);
   page=Math.max(0,Math.min(page,Math.ceil(indices.length/pageSize)-1));columns.disabled=d>=0;const start=Number(columns.value)||0;const cols=d>=0?[d]:dicts.map((_,i)=>i).slice(start,start+8);
   const hr=el('tr');hr.append(el('th',t('Словоформа','Word form')),el('th',t('Частота','Frequency')));
   if(!list)for(const j of cols){
    const th=el('th'),name=el('details');
    name.append(el('summary',labels[j]),el('span',dicts[j].name));th.append(name);th.title=dicts[j].name;hr.append(th);
   }
   thead.replaceChildren(hr);body.replaceChildren();
   for(const i of indices.slice(page*pageSize,(page+1)*pageSize)){
    const row=corpus.words[i],tr=el('tr'),td=el('td'),word=button(row.word,()=>showDetail(i));word.className='coverage-word';td.append(word);tr.append(td,el('td',num(row.count)));
    if(list){
     const preview:string[]=[];
     const count=d>=0?1:summary.sourceCounts[i];
     for(let j=0;j<n&&preview.length<3;j++){
      if(d>=0&&j!==d)continue;
      const code=matchAt(i,j);if(code)preview.push(codes[code]+' '+labels[j]+' · '+meaning(code));
     }
     if(count>preview.length)preview.push('+'+num(count-preview.length));
     const info=el('small',count?preview.join('  /  '):t('Нет совпадений · 0 из ','No matches · 0 of ')+num(n));
     info.id='coverage-match-'+i;td.append(info);word.setAttribute('aria-describedby',info.id);
    }else for(const j of cols){
     const code=matchAt(i,j),cell=el('td');cell.className='coverage-cell';
     if(code){
      const b=button(codes[code],()=>showDetail(i,j));b.dataset.match=String(code);b.title=meaning(code)+' · '+dicts[j].name;b.setAttribute('aria-label',row.word+' · '+b.title);cell.append(b);
     }else cell.textContent='—';
     tr.append(cell);
    }
    body.append(tr);
   }
   if(!indices.length){
    const tr=el('tr'),empty=el('td',t('Нет форм с такими условиями.','No forms match these filters.'));
    empty.colSpan=hr.childElementCount;tr.append(empty);body.append(tr);
   }
   pageInfo.textContent=num(indices.length)+' · '+(indices.length?page+1:0)+'/'+Math.ceil(indices.length/pageSize);prev.disabled=page<=0;next.disabled=(page+1)*pageSize>=indices.length;
  }
  async function showDetail(i:number,focus?:number){
   activeWord=i;const row=corpus.words[i];detail.hidden=false;detail.replaceChildren(el('h4',row.word+' · '+num(row.count)));
   if(row.lemmas?.length)detail.append(el('p',t('Возможные леммы: ','Candidate lemmas: ')+row.lemmas.join(', ')));
   const contexts=el('details');contexts.append(el('summary',t('Контексты (могут содержать спойлеры)','Contexts (may contain spoilers)')));
   for(const c of row.contexts){const s=sections[c.section],p=el('p');p.append(el('small',s.title+' · '),document.createTextNode(s.text.slice(Math.max(0,c.start-85),c.start)),el('mark',s.text.slice(c.start,c.end)),document.createTextNode(s.text.slice(c.end,c.end+85)));if(s.id)p.append(' ',button(t('К разделу','Open section'),()=>{const part=s.parts?.slice().reverse().find(p=>p.start<=c.start);dialog.close();void actions.openSection(part?.id??s.id!,c.start-(part?.start??0)).then(ok=>{if(!ok){dialog.showModal();status.textContent=t('Не удалось открыть раздел.','Could not open section.');}}).catch(e=>{if(!dialog.open)dialog.showModal();status.textContent=String(e);});}));contexts.append(p);}
   detail.append(contexts);
   const grouped=el('div');grouped.className='coverage-detail-sources';detail.append(grouped);
   try{
    if(!dialog.open||result!==r||actions.generation()!==r.generation)throw Error(t('Библиотека изменилась. Повторите анализ.','Library changed. Run the analysis again.'));
    const found=await actions.lookup(r.generation,dicts.map(d=>d.id),[{word:row.word,lemmas:row.lemmas}],true);
    if(result!==r||activeWord!==i||!dialog.open)return;
    for(const j of dicts.map((_,i)=>i).sort((a,b)=>Number(b===focus)-Number(a===focus))){
     const code=matchAt(i,j),heading=found.headings?.[j];if(!code||!heading)continue;
     const line=el('div');line.className='coverage-detail-row';const text=el('span',dicts[j].name+' · '+heading);text.append(el('small',meaning(code)));
     const act=async(card:boolean)=>{try{if(result!==r||actions.generation()!==r.generation)throw Error(t('Библиотека изменилась.','Library changed.'));await actions.openWord(r.generation,dicts[j].id,heading,row.word,card,r.book.title);if(!card)dialog.close();}catch(e){status.textContent=String(e);}};
     line.append(text,button(t('Статья','Article'),()=>void act(false)));if(actions.cardsAvailable)line.append(button(t('Карточка','Card'),()=>void act(true)));grouped.append(line);
    }
    if(!grouped.children.length)grouped.append(el('p',t('В выбранных индексах не найдено.','Not found in selected indexes.')));
   }catch(e){if(activeWord===i)grouped.textContent=String(e);}
   detail.scrollIntoView({block:'nearest'});
  }
  for(const e of [query,kind,source,absent,columns,sort])e.addEventListener(e===query?'input':'change',()=>{page=0;renderRows();});
  const matrixHeading=el('h3',t('Лексическая матрица','Lexical matrix'));
  matrixHeading.className='coverage-matrix-title';
  output.append(matrixHeading,filters,tools,legend,detail,viewport,pages);renderRows();
  narrow.onchange=()=>{if(compact===undefined)renderRows();};
 }
 function exportCsv(r:Result,indices?:number[]){
  if(result!==r||indices?.length===0)return;
  const {dicts,corpus,matrix}=r,n=dicts.length,parts:BlobPart[]=['\ufeff'],rows=[['word_form','frequency',...dicts.map(d=>d.name+' ['+d.id+'] (0=absent;1=lemma;2=normalized;3=literal)')].map(csvCell).join(',')];
  const count=indices?.length??corpus.words.length;
  for(let row=0;row<count;row++){
   const i=indices?.[row]??row;
   rows.push([csvCell(corpus.words[i].word),String(corpus.words[i].count),...matrix.subarray(i*n,(i+1)*n)].join(','));
   if(rows.length>=500){parts.push(rows.join('\r\n')+'\r\n');rows.length=0;}
  }
  if(rows.length)parts.push(rows.join('\r\n')+'\r\n');
  const url=URL.createObjectURL(new Blob(parts,{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='lexical-coverage-'+(indices&&count<corpus.words.length?'selected-':'')+r.book.title.replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,70)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 // A queued close event can arrive after the dialog has already reopened.
 dialog.addEventListener('close',()=>{if(!dialog.open&&busy)stop();});
 return {open(fromReader=false){
  if(!dialog.open){if(busy)stop();dialog.showModal();}refreshBooks();refreshSources();
  const current=fromReader?actions.current():undefined;
  if(!available.length&&!actions.createCard)status.textContent=t('Сначала подключите словари и дождитесь индексации.','Connect dictionaries and wait for indexing first.');
  if(current){books.value=current.id;void load(current.id,current.group);}
  else if(!book&&books.options.length>1){books.selectedIndex=1;void load(books.value);}
 },close(){if(dialog.open)dialog.close();},dialog};
}
