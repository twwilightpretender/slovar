import {requestText} from './request-text';
import type {CoverageBook,CoverageSection} from '../core/coverage';
import type {MakeReadingCard,ReviewFragment} from './reading-actions';
import {attachAppearance,label,type Paper} from './reader-appearance';
import {tr} from './locale';
import {readerStorage} from './reader-storage';
import './reader.css';
import {bookLanguage,plainTextLanguage,type ReaderLanguage} from '../linguistics/languages';
import { rememberHomeDocument } from './home';
import { attachResearch } from './reader-research';
import { importPdfNotes } from './reader-research-store';
import type { ImportedPdf } from './reader-pdf';
import { attachMobileReader,readingTools } from './reader-mobile';
import { importEpub } from './reader-epub';
import { attachBookTools } from './reader-book-tools';
import { putBookSections, readBookSection, readPdfOriginal, putPdfOriginal } from './reader-book-store';
import {beginBookOperation,reconcileBookOperations,startReaderSession,withBookOperationLock} from './reader-book-journal';
import {attachResearchArchive} from './reader-archive';
import {shelfKey} from './reader-shelf-model';
import { decodeReaderText, defaultLibrary, libraryKey, parseReaderLibrary, textKey, viewKey,
  type ReaderDocument, type ReaderLibrary } from './reader-files';

import type {Edition} from '../editions';

const preferencesKey = 'reader-preferences-v1';
const words = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‘ʼ\-‐‑][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;

export async function attachReader(lookup: (word: string, language:ReaderLanguage) => void, closeProfile: () => void,
  resetLookup: () => void, privateReader=false,createCard?:MakeReadingCard,review?:ReviewFragment) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById('reader-' + id) as T;
  const panel = get('panel'), workspace = panel.parentElement!;
  const trigger = get<HTMLButtonElement>('open'), editor = get<HTMLTextAreaElement>('text'), page = get('page');
  // The public toolbar and Platinum launcher can request the reader while
  // the session lock or last chapter is still loading. Honour the first tap
  // once the document is ready. Private startup has its own openDocument.
  let openOnReady=false;
  if(!privateReader)trigger.onclick=()=>{openOnReady=true;};
  const edit = get<HTMLButtonElement>('edit'), file = get<HTMLInputElement>('file');
  const clear = get<HTMLButtonElement>('clear'), download = get<HTMLButtonElement>('export');
  const french = get<HTMLInputElement>('french'), german=get<HTMLInputElement>('german'), english=get<HTMLInputElement>('english'), saveStatus = get('save'), error = get('error');
  const documents = get<HTMLSelectElement>('document'), count = get('count');
  const controls={fr:french,de:german,en:english,la:get<HTMLInputElement>('la'),grc:get<HTMLInputElement>('grc')};
  const language=():ReaderLanguage=>controls.la.checked?'la':controls.grc.checked?'grc':english.checked?'en':german.checked?'de':french.checked?'fr':'none';
  const flags=(lang:ReaderLanguage)=>({french:lang==='fr',german:lang==='de',english:lang==='en',classical:lang==='la'||lang==='grc'?lang:undefined});
  const size = get<HTMLInputElement>('size'), width = get<HTMLInputElement>('width');
  const divider = get('resizer');
  const narrow = matchMedia('(max-width: 1030px)');
  let expanded=false;
  let parallel:ReturnType<typeof import('./reader-parallel').attachParallel>|undefined;
  const compact = () => expanded || !!parallel?.active() || narrow.matches || workspace.clientWidth < 740;
  let readingScroll = 0, editorScroll = 0, caret = 0, wordOffset = -1;
  let editing = true, opened = false, rendered: string | undefined;
  let textTimer = 0, positionTimer = 0, lookupTimer = 0, fileRequest = 0;
  let dirty = false, textError = '', viewError = '';
  let originalMode=false,pdfScroll=0,pdfLeft=0,zoom=1,pdfKey='',pdfSerial=0;
  let pendingPdf:Promise<void>|undefined;
  let pdfViewer:ReturnType<typeof import('./reader-pdf-original').createPdfOriginal>|undefined;
  let pdfBlob:Blob|undefined,pdfBlobId='';
  const pdfHost=document.createElement('div');pdfHost.id='reader-pdf-original';pdfHost.hidden=true;page.after(pdfHost);
  const quick=document.createElement('div');quick.className='reader-quick';
  const quickButton=(name:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:name});
  const openFile=quickButton(tr('Открыть книгу')),formats=document.createElement('span');
  formats.textContent='TXT · EPUB · PDF';
  openFile.onclick=()=>{if(!busy)get('import').click();};
  const smaller=quickButton('A−'),larger=quickButton('A+'),caption=document.createElement('span');
  smaller.setAttribute('aria-label',tr('Уменьшить шрифт'));
  larger.setAttribute('aria-label',tr('Увеличить шрифт'));
  caption.className='reader-quick-caption';
  const styleButton=quickButton('Aa'),expandButton=quickButton('⛶');
  styleButton.id='reader-appearance';expandButton.id='reader-expand';
  styleButton.title=label('Фон и оформление страницы','Page appearance');
  styleButton.setAttribute('aria-label',styleButton.title);
  styleButton.setAttribute('aria-controls','reader-settings');
  styleButton.onpointerdown=e=>e.preventDefault();
  styleButton.onclick=()=>{mobile.openSettings();appearance.show();};
  expandButton.onclick=()=>{
    setExpanded(!expanded);
    if(expanded&&document.fullscreenEnabled&&!document.fullscreenElement){
      // Keep native dialogs and the dictionary available above the page.
      void document.documentElement.requestFullscreen().catch(()=>{/* stay in wide view */});
    }
  };
  document.addEventListener('fullscreenchange',()=>{
    if(expanded&&!document.fullscreenElement)setExpanded(false);
  });
  quick.append(openFile,formats,caption,expandButton,styleButton,smaller,larger);editor.before(quick);
  let ocr:HTMLButtonElement|undefined;
  if(import.meta.env.MODE==='desktop'){
    const button=quickButton(label('Распознать','Recognize'));
    ocr=button;button.id='reader-ocr';
    button.title=label('Распознать текст отсканированных страниц PDF','Recognize text in scanned PDF pages');
    caption.after(button);
    button.onclick=async()=>{
      const doc=currentDocument(),book=doc.book;
      if(busy||book?.format!=='pdf')return;
      button.disabled=true;
      try{
        if(!originalMode)setPdfMode(true);
        const {showOcr}=await import('./reader-ocr');
        await pendingPdf;
        if(!opened||busy||doc.id!==library.active)return;
        const pdf=pdfViewer?.source(book.id);
        if(!pdf)throw Error(label('Для распознавания нужен оригинал PDF.','The original PDF is required for recognition.'));
        await showOcr({pdf,book,language:language(),create:addDocument});
      }catch(e){showError(String(e));}finally{button.disabled=false;}
    };
  }
  function updateQuick(){
    const empty=editing&&!editor.value&&!currentDocument().book;
    quick.hidden=busy||(!empty&&editing);
    openFile.hidden=formats.hidden=!empty;
    caption.hidden=styleButton.hidden=expandButton.hidden=empty;
    smaller.hidden=larger.hidden=empty||originalMode;
    expandButton.title=expanded?label('Вернуть словарь','Show dictionary'):label('На весь экран','Expand reader');
    expandButton.setAttribute('aria-label',expandButton.title);
    expandButton.setAttribute('aria-pressed',String(expanded));
    expandButton.textContent=expanded?'↙':'⛶';
    const doc=currentDocument();
    if(ocr)ocr.hidden=doc.book?.format!=='pdf';
    caption.textContent=caption.title=doc.book?.title??displayTitle(doc);
    smaller.disabled=size.valueAsNumber<=Number(size.min);
    larger.disabled=size.valueAsNumber>=Number(size.max);
  }
  let savedText = '';
  let wordsOnPage: HTMLElement[] = [], active = -1;
  let library = defaultLibrary, libraryRaw: string | null = null;
  // The legacy blank document is also the archive's empty-profile marker.
  // Localise its display only, leaving stored documents and their titles intact.
  function displayTitle(doc:ReaderDocument){
    return doc===defaultLibrary.documents[0]?tr('Текст для чтения'):doc.title;
  }
  let libraryReadable = true, busy = false, importStatus = '';
  if(privateReader){
    const help=document.createElement('p');help.className='reader-local-notice';
    help.textContent=tr('Книги, позиция и заметки сохраняются только в этом браузере, отдельно для аккаунта. При поиске выбранное слово или фраза отправляется словарному серверу. На общем компьютере используйте отдельный профиль браузера.');
    get('settings').append(help);
    // Always permit an explicit return to the text from compact dictionary mode.
    const back=Object.assign(document.createElement('button'),{type:'button',className:'chip pd-reader-return',textContent:tr('К тексту')});
    back.onclick=()=>showReading();document.querySelector('.search')?.before(back);
  }
  let shelf:ReturnType<typeof import('./reader-shelf').attachShelf>|undefined;
  attachResearchArchive(get('settings'),()=>{shelf?.flush();return !busy&&flushDocument();},showError);
  try{await startReaderSession();if(readerStorage.keys().some(k=>k.startsWith('reader-book-operation-v1:')))await withBookOperationLock(reconcileBookOperations);}catch(e){showError(String(e));}
  const currentDocument = () => library.documents.find(doc => doc.id === library.active)!;
  function updateHome(remember=false){
    if(remember&&libraryReadable&&(currentDocument().book||editor.value.trim()))rememberHomeDocument(currentDocument(),library.documents);
    window.dispatchEvent(new Event('reader-home-changed'));
  }
  const research=attachResearch(page,panel.querySelector('.reader-header')!,currentDocument,()=>editor.value,phrase=>{
    clearTimeout(lookupTimer);
    trackPosition();
    if(compact())setView('dictionary');
    if(privateReader&&phrase.length>256){showError(tr('Для словарного поиска выделите слово или короткую фразу (до 256 символов).'));return;}
    lookup(phrase,language());
  },showError,()=>library.documents,switchDocument,{selection:()=>pdfViewer?.selection(),visible:()=>originalMode&&!pdfHost.hidden,range:(a,b)=>pdfViewer?.range(a,b),wait:async()=>{await pendingPdf;}},
    createCard?(draft,added)=>{clearTimeout(lookupTimer);trackPosition();createCard(draft,added);}:undefined,review,()=>pdfViewer?.markup);
  const mobile=attachMobileReader(panel,research.bar);
  const tools=readingTools(panel,page,reflow);
  const connect=quickButton(label('Подключить словари','Connect dictionaries'));
  connect.id='reader-connect';
  connect.setAttribute('aria-controls','out');
  connect.setAttribute('aria-expanded','false');
  document.getElementById('out')?.before(connect);
  connect.onclick=()=>{
    const show=connect.getAttribute('aria-expanded')!=='true';
    connect.setAttribute('aria-expanded',String(show));
    connect.textContent=show?label('Скрыть способы подключения','Hide connection options'):label('Подключить словари','Connect dictionaries');
  };
  const tabs=import.meta.env.MODE==='desktop'
    ?(await import('./reader-desktop-tabs')).attachDesktopTabs(panel,()=>library,switchDocument,()=>get('import').click())
    :undefined;
  research.grammar.view('reading');
  const languages=document.createElement('div');languages.className='reader-tools reader-languages';
  const languageLabel=document.createElement('h3');languageLabel.className='reader-menu-label';
  languageLabel.textContent=label('Язык текста','Text language');
  for(const input of Object.values(controls))languages.append(input.closest('label')!);
  get('settings').prepend(languageLabel,languages);
  let paper:Paper;
  const appearance=attachAppearance(panel,size,currentDocument,()=>applySize(),value=>{
    paper=value;pdfViewer?.setPaper(value);
  },showError);
  if(import.meta.env.MODE==='desktop'){
    (await import('./reader-study-highlight')).attachStudyHighlight({page,pdfHost,language,pdfRange:(a,b)=>pdfViewer?.range(a,b)});
    parallel=(await import('./reader-parallel')).attachParallel({
      panel,page,pdfHost,quick,words,current:currentDocument,documents:()=>library.documents,
      read:readImportedDocument,report:showError,
      async importTranslation(selected){
        if(busy||!opened)return;
        const id=library.active,previous=library.documents;
        await importFile(selected);
        const imported=currentDocument();
        if(!opened||previous.some(d=>d.id===imported.id))return;
        if(await switchDocument(id))return imported;
      },
      lookup(word,lang){
        clearTimeout(lookupTimer);trackPosition();
        if(compact())setView('dictionary');
        lookup(word,lang);
      },
      layout(change,manual){
        reflow(()=>{
          change();
          workspace.toggleAttribute('data-reader-compact',compact());
          renderDivider();
        });
        if(manual&&opened&&workspace.dataset.reader==='reading')trackPosition();
      }
    });
  }
  size.value=getComputedStyle(panel).getPropertyValue('--fs').trim().replace(/px$/, '');
  let defaultSize=size.valueAsNumber;
  try {
    const saved=JSON.parse(readerStorage.getItem(preferencesKey)??'{}');
    if(Number.isFinite(saved?.size))defaultSize=saved.size;
    if(Number.isFinite(saved?.width))width.value=String(saved.width);
  }catch{/* use defaults */}
  const bookNav=document.createElement('div');bookNav.className='reader-tools reader-book-nav';bookNav.hidden=true;
  const bookButton=(label:string)=>Object.assign(document.createElement('button'),{type:'button',className:'chip',textContent:label});
  const previous=bookButton('‹'),next=bookButton('›'),bookProgress=document.createElement('span');
  previous.setAttribute('aria-label',tr('Предыдущий раздел книги'));next.setAttribute('aria-label',tr('Следующий раздел книги'));
  bookProgress.setAttribute('aria-live','polite');bookNav.append(previous,bookProgress,next);
  panel.querySelector('.reader-header')!.append(bookNav);
  const bookTools=attachBookTools(panel,bookNav,page,currentDocument,()=>library.documents,switchDocument,jumpToOffset,showError,()=>originalMode?(pdfViewer?.visibleOffset()??0):undefined);
  const pdfBar=document.createElement('div');pdfBar.className='reader-tools reader-pdf-bar';pdfBar.hidden=true;
  const originalBtn=bookButton(tr('Оригинал PDF')),textBtn=bookButton(tr('Текст')),minus=bookButton('−'),fit=bookButton('100%'),plus=bookButton('+');
  originalBtn.id='reader-pdf-mode';textBtn.id='reader-pdf-text';minus.id='reader-pdf-minus';fit.id='reader-pdf-fit';plus.id='reader-pdf-plus';
  minus.setAttribute('aria-label',tr('Уменьшить страницу PDF'));plus.setAttribute('aria-label',tr('Увеличить страницу PDF'));fit.setAttribute('aria-label',tr('Подогнать PDF по ширине'));
  const attach=Object.assign(document.createElement('input'),{type:'file',accept:'.pdf,application/pdf',hidden:true});
  const viewMenu=document.createElement('div');viewMenu.className='reader-tools reader-pdf-zoom';viewMenu.hidden=true;
  const zoomLabel=document.createElement('h3');zoomLabel.className='reader-menu-label';zoomLabel.textContent=tr('Масштаб PDF');zoomLabel.hidden=true;
  viewMenu.append(minus,fit,plus,attach);panel.querySelector('.reader-preferences')!.before(zoomLabel,viewMenu);
  pdfBar.append(originalBtn,textBtn);bookNav.insertBefore(pdfBar,next);
  originalBtn.title=tr('Показать оригинальную страницу PDF');textBtn.title=tr('Переключиться в текстовый режим');
  originalBtn.onclick=()=>setPdfMode(true);textBtn.onclick=()=>setPdfMode(false);
  minus.onclick=()=>setZoom(Math.max(.75,zoom-.25));plus.onclick=()=>setZoom(Math.min(3,zoom+.25));fit.onclick=()=>setZoom(1);
  function setZoom(value:number){
    if(zoom===value)return;
    pdfScroll=pdfHost.scrollTop*value/zoom;
    pdfLeft=pdfHost.scrollLeft*value/zoom;
    zoom=value;appearance.saveZoom(value);void syncPdf();saveView();
  }
  function setPdfMode(value:boolean){
    if(currentDocument().book?.format!=='pdf')return;
    if(originalMode!==value){trackPosition();originalMode=value;try{readerStorage.setItem('reader-pdf-mode:'+currentDocument().book!.id,value?'original':'text');}catch{/* optional */}}
    renderMode();restorePosition();saveView();
  }
  function syncPdf(){
    const doc=currentDocument(),book=doc.book;
    const visible=book?.format==='pdf'&&originalMode&&!editing;
    // Visibility is independent of the cached render promise.
    pdfHost.hidden=!visible;page.hidden=editing||visible;
    pdfBar.hidden=book?.format!=='pdf';originalBtn.hidden=!!visible;textBtn.hidden=!visible;
    viewMenu.hidden=zoomLabel.hidden=!visible;
    appearance.mode(!!visible);
    minus.disabled=zoom<=.75;plus.disabled=zoom>=3;
    originalBtn.setAttribute('aria-pressed',String(visible));textBtn.setAttribute('aria-pressed',String(!visible));
    fit.textContent=Math.round(zoom*100)+'%';
    const key=doc.id+':'+zoom+':'+pdfHost.clientWidth;
    if(originalMode&&!pdfHost.hidden&&pdfKey===key&&pendingPdf)return pendingPdf;
    const promise=updatePdf();pendingPdf=promise;return promise;
  }
  async function updatePdf(){
    const doc=currentDocument(),book=doc.book;
    const visible=!!book&&book.format==='pdf'&&originalMode&&!editing;
    if(!visible){pdfSerial++;pdfKey='';if(pdfViewer){void pdfViewer.close();pdfViewer=undefined;}pdfBlob=undefined;pdfBlobId='';pdfHost.replaceChildren();return;}
    if(!opened||workspace.dataset.reader==='dictionary'||pdfHost.clientWidth<=0)return;
    const key=doc.id+':'+zoom+':'+pdfHost.clientWidth;
    if(key===pdfKey)return;
    const scroll=pdfScroll,left=pdfLeft;
    pdfKey=key;const request=++pdfSerial;
    try{
      if(pdfBlobId!==book.id){const blob=await readPdfOriginal(book.id);if(request!==pdfSerial)return;pdfBlob=blob;pdfBlobId=book.id;}
      if(!pdfBlob){
        pdfViewer?.clear();
        const p=document.createElement('p');p.className='reader-pdf-status';p.textContent=tr('Эта книга была импортирована без исходного PDF. Подключите тот же файл, чтобы показать оригинальные страницы.');
        const button=bookButton(tr('Подключить исходный PDF'));button.id='reader-pdf-attach';button.onclick=()=>attach.click();pdfHost.replaceChildren(p,button);return;
      }
      const module=await import('./reader-pdf-original');if(request!==pdfSerial)return;
      pdfViewer??=module.createPdfOriginal(pdfHost,(word:string,offset?:number)=>{
        trackPosition();if(compact())setView('dictionary');research.grammar.lookup(offset);lookup(word,language());
      },()=>{research.refresh();},{doc:currentDocument,language,error:showError,reload:research.reload});
      const showing=pdfViewer.show(pdfBlob,book,doc.id,editor.value,zoom);
      pdfViewer.setPaper(paper);
      await showing;
      if(request===pdfSerial){
        pdfHost.scrollTo({top:scroll,left,behavior:'instant'});
        pdfScroll=pdfHost.scrollTop;pdfLeft=pdfHost.scrollLeft;
      }
    }catch(e){if(request===pdfSerial){pdfKey='';showError(tr('Не удалось открыть оригинал: ')+String(e));}}
  }
  async function indexPdfNotes(pdf:ImportedPdf,docs:ReaderDocument[],lang:string){
    try{
      await importPdfNotes(docs,lang,pdf.annotations);
      research.refresh();
      if(pdf.incomplete)throw Error();
    }catch{showError(label('Не все комментарии PDF удалось добавить в поиск. Они остались в оригинале.','Some PDF comments could not be indexed. They remain in the original file.'));}
  }
  attach.onchange=async()=>{
    const selected=attach.files?.[0];attach.value='';const book=currentDocument().book;if(!selected||!book||busy)return;
    const request=++fileRequest;setBusy(true);
    try{
      const imported=await (await import('./reader-pdf')).importPdf(selected,(done,total)=>{importStatus=tr('Проверка исходного PDF: ')+done+' / '+total;notice();},()=>request!==fileRequest);
      const old=library.documents.filter(d=>d.book?.id===book.id).sort((a,b)=>a.book!.number-b.book!.number);
      if(old.length!==imported.parts.length)throw new Error(tr('Количество разделов отличается. Импортируйте файл как новую книгу.'));
      for(let i=0;i<old.length;i++){const part=imported.parts[i];if(old[i].book!.page!==part.page||old[i].book!.pageLabel!==part.pageLabel||await readBookSection(old[i].id,book.id)!==part.text)throw new Error(tr('Текст или метки страниц отличаются. Импортируйте файл как новую книгу.'));}
      if(request!==fileRequest)return;
      if(!confirm(tr('Текст и страницы совпадают. Это тот же PDF и то же издание?')))return;
      if(request!==fileRequest||currentDocument().book?.id!==book.id)return;
      await withBookOperationLock(async()=>{
        if(readerStorage.getItem(libraryKey)!==libraryRaw)throw new Error(tr('Каталог изменился. Перезагрузите страницу.'));
        await putPdfOriginal(book.id,selected);
      });pdfBlob=selected;pdfBlobId=book.id;pdfKey='';error.hidden=true;
      await indexPdfNotes(imported,old,language());
    }catch(e){showError(tr('Не удалось подключить исходный PDF: ')+(e instanceof Error?e.message:String(e)));}
    finally{setBusy(false);}
  };
  let pdfResizeTimer=0;
  function resizePdf(){
    if(originalMode&&!pdfViewer?.markup?.deferResize(resizePdf))void syncPdf();
  }
  new ResizeObserver(()=>{clearTimeout(pdfResizeTimer);pdfResizeTimer=window.setTimeout(resizePdf,160);}).observe(pdfHost);
  file.accept='.txt,.epub,.pdf,text/plain,application/epub+zip,application/pdf';
  get('import').textContent=tr('Открыть TXT / EPUB / PDF');editor.placeholder=tr('Вставьте текст или откройте TXT, EPUB или PDF…');
  function adjacent(delta:number){
    const doc=currentDocument();if(!doc.book)return;
    const target=library.documents.find(d=>d.book?.id===doc.book!.id&&d.book.number===doc.book!.number+delta);
    if(target)switchDocument(target.id);
  }
  previous.onclick=()=>adjacent(-1);next.onclick=()=>adjacent(1);
  function renderBookNav(){
    const book=currentDocument().book;
    const coverage=document.getElementById('reader-coverage') as HTMLButtonElement|null;if(coverage)coverage.disabled=busy;
    bookNav.hidden=!book;
    if(!book)return;
    previous.disabled=busy||book.number<=1;next.disabled=busy||book.number>=book.total;
    bookProgress.title=book.title+' · '+book.path;
    bookProgress.textContent=book.format==='pdf'?String(book.page)+' / '+String(library.documents.filter(d=>d.book?.id===book.id).at(-1)?.book?.page??book.total)+(book.totalParts>1?' · '+book.part+'/'+book.totalParts:''):book.number+' / '+book.total;
  }
  async function jumpToOffset(offset:number,length=0){
    if(originalMode){
      await pendingPdf;
      const r=pdfViewer?.range(offset,offset+Math.max(1,length));
      if(r){research.showPassage(r,!!length);trackPosition();return true;}
      if(offset||length)showError(tr('Страница открыта. Точное выделение недоступно в оригинале; при необходимости выберите «Текст».'));
      return true;
    }
    if(editing||page.hidden||!Number.isInteger(offset)||offset<0||offset>editor.value.length||offset+length>editor.value.length)return false;
    const walker=document.createTreeWalker(page,NodeFilter.SHOW_TEXT);let start=0,a:Node|undefined,b:Node|undefined,ao=0,bo=0;
    for(let n=walker.nextNode();n;n=walker.nextNode()){const len=n.textContent?.length??0;
      if(!a&&offset>=start&&offset<=start+len){a=n;ao=offset-start;}
      if(offset+length>=start&&offset+length<=start+len){b=n;bo=offset+length-start;break;}start+=len;}
    if(!a||!b)return offset===0&&!editor.value;
    const r=document.createRange();r.setStart(a,ao);r.setEnd(b,bo);
    research.showPassage(r,!!length);
    trackPosition();return true;
  }
  function setBusy(value:boolean){
    busy=value;
    tabs?.busy(value);parallel?.busy(value);
    updateQuick();
    for(const id of ['document','add','delete','rename','biblio','import','clear','edit','export','file','all-books','book-tools'])
      get<HTMLButtonElement>(id).disabled=value;
    editor.readOnly=value;
    originalBtn.disabled=textBtn.disabled=attach.disabled=value;
    if(!value){importStatus='';renderMode();}else renderBookNav();
    notice();
  }


  function notice() {
    const text = busy ? (importStatus||tr('Загрузка книги…')) : textError || viewError || (dirty ? tr('Сохранение…') : currentDocument().book?tr('Раздел книги хранится в этом браузере.'):tr('Текст хранится в этом браузере.'));
    if (saveStatus.textContent !== text) saveStatus.textContent = text;
    saveStatus.toggleAttribute("data-important",!!(busy||textError||viewError||dirty));
  }
  function readDocument(id: string) {
    const text = readerStorage.getItem(textKey(id)) ?? '';
    let state: Record<string, unknown> = {};
    try { state = JSON.parse(readerStorage.getItem(viewKey(id)) ?? '{}') ?? {}; }
    catch { viewError = tr('Не удалось восстановить позицию чтения.'); }
    return { text, state };
  }
  async function readImportedDocument(doc:ReaderDocument){
    if(!doc.book)return readDocument(doc.id);
    const {state}=readDocument(doc.id);
    const lang=bookLanguage(doc.book.language);
    const saved=readerStorage.getItem('reader-book-language-v1:'+doc.book.id);
    const text=await readBookSection(doc.id,doc.book.id);
    const legacyChoice=state.classical===undefined&&[state.english,state.french,state.german].some(v=>typeof v==='boolean')?{classical:undefined,english:state.english===true}:{};
    return {text,state:{editing:false,...flags(lang),...state,...legacyChoice,...(saved!==null?flags(bookLanguage(saved)):{})}};
  }
  function applyDocument({ text, state }: ReturnType<typeof readDocument>) {
    savedText = text;
    editor.value = text;
    rendered = undefined;
    readingScroll = Math.max(0, Number(state.readingScroll) || 0);
    pdfScroll=Math.max(0,Number(state.pdfScroll)||0);pdfLeft=Math.max(0,Number(state.pdfLeft)||0);zoom=Math.max(.75,Math.min(3,Number(state.pdfZoom)||1));
    zoom=appearance.load(defaultSize,zoom);
    const book=currentDocument().book;originalMode=book?.format==='pdf'&&(readerStorage.getItem('reader-pdf-mode:'+book.id)==='original');pdfKey='';
    editorScroll = Math.max(0, Number(state.editorScroll) || 0);
    caret = Math.max(0, Number(state.caret) || 0);
    wordOffset = typeof state.wordOffset === 'number' && Number.isInteger(state.wordOffset) ? state.wordOffset : -1;
    editing = !currentDocument().book && (state.editing !== false || !editor.value);
    controls.la.checked=state.classical==='la';
    controls.grc.checked=state.classical==='grc';
    english.checked=state.english===true;
    german.checked=!english.checked&&state.german===true;
    french.checked = !english.checked&&!german.checked&&state.french !== false;
    if(controls.la.checked||controls.grc.checked)french.checked=german.checked=english.checked=false;
  }
  try {
    libraryRaw = readerStorage.getItem(libraryKey);
    library = parseReaderLibrary(libraryRaw);
  } catch {
    libraryReadable = false;
    error.textContent = tr('Не удалось восстановить список текстов.');
    error.hidden = false;
  }
  try {
    if(privateReader&&currentDocument().book)trigger.disabled=true;
    const { text, state } = currentDocument().book?await readImportedDocument(currentDocument()):readDocument(library.active);
    applyDocument({ text, state });
    opened = !privateReader&&state.opened === true;
  } catch {
    textError = tr('Не удалось восстановить текст или позицию чтения.');
    if(currentDocument().book)editing=false;
  }finally{trigger.disabled=false;}
  function saveText() {
    clearTimeout(textTimer);
    if (!dirty) return true;
    if(currentDocument().book){textError=tr('Раздел книги доступен только для чтения.');notice();return false;}
    updateCount();
    try {
      const key = textKey(library.active);
      if ((readerStorage.getItem(key) ?? '') !== savedText) {
        textError = tr('Текст изменился в другой вкладке. Скачайте свои изменения перед перезагрузкой.');
        notice();
        return false;
      }
      readerStorage.setItem(key, editor.value);
      if(editor.value!==savedText){
        if(shelf)shelf.changed(library.active);
        else if(readerStorage.getItem(shelfKey+library.active)!==null){
          // An edited desktop edition restored on the web no longer matches its lesson.
          readerStorage.removeItem(shelfKey+library.active);
        }
      }
      if(library.active==='legacy'&&!savedText&&editor.value)tabs?.refresh();
      savedText = editor.value;
      dirty = false;
      textError = '';
    } catch (reason) {
      textError = reason instanceof DOMException && reason.name === 'QuotaExceededError'
        ? tr('Хранилище заполнено. Скачайте текст, чтобы сохранить изменения.')
        : tr('Не удалось сохранить текст. Скачайте TXT.');
    }
    notice();
    if(!dirty)updateHome(true);
    return !dirty;
  }
  function saveView() {
    clearTimeout(positionTimer);
    try {
      readerStorage.setItem(viewKey(library.active), JSON.stringify({
        opened, editing, readingScroll, editorScroll, caret, wordOffset, pdfScroll,...(pdfLeft?{pdfLeft}:{}),pdfZoom:zoom,...flags(language()),
      }));
      viewError = '';
      const scrollHost=originalMode?pdfHost:page;
      const available=scrollHost.scrollHeight-scrollHost.clientHeight;
      const fraction=available>0?(originalMode?pdfScroll:readingScroll)/available:0;
      if(!shelf||opened&&workspace.dataset.reader==='reading'&&!editing&&scrollHost.clientHeight>0){
        bookTools.remember(currentDocument(),fraction);
        if(editor.value||currentDocument().book)shelf?.remember(currentDocument(),fraction);
      }
    } catch {
      viewError = tr('Не удалось сохранить позицию чтения.');
    }
    notice();
    return !viewError;
  }
  function trackPosition() {
    if (opened && workspace.dataset.reader !== 'dictionary') {
      if (editing) { editorScroll = editor.scrollTop; caret = editor.selectionStart; }
      else if(originalMode){
        if(pdfViewer?.ready()&&pdfHost.clientWidth){pdfScroll=pdfHost.scrollTop;pdfLeft=pdfHost.scrollLeft;}
      }
      else readingScroll = page.scrollTop;
    }
    clearTimeout(positionTimer);
    positionTimer = window.setTimeout(saveView, 150);
  }
  function select(index: number, focus = false) {
    if (index < 0 || index >= wordsOnPage.length) return;
    if (active >= 0) wordsOnPage[active].tabIndex = -1;
    active = index;
    const word = wordsOnPage[index];
    word.tabIndex = 0;
    wordOffset = Number(word.dataset.offset);
    if (focus) word.focus();
  }
  function renderText() {
    if (rendered === editor.value) return;
    const fragment = document.createDocumentFragment();
    const source = editor.value;
    wordsOnPage = [];
    active = -1;
    let position = 0;
    for (const match of source.matchAll(words)) {
      fragment.append(document.createTextNode(source.slice(position, match.index)));
      const word = document.createElement('span');
      word.className = 'reader-word';
      word.setAttribute('role', 'button');
      word.tabIndex = -1;
      word.dataset.index = String(wordsOnPage.length);
      word.dataset.offset = String(match.index);
      word.textContent = match[0];
      wordsOnPage.push(word);
      fragment.append(word);
      position = match.index + match[0].length;
    }
    fragment.append(document.createTextNode(source.slice(position)));
    page.replaceChildren(fragment);
    select(Math.max(0, wordsOnPage.findIndex(word => Number(word.dataset.offset) === wordOffset)));
    rendered = source;
  }
  function renderMode() {
    tools.show();
    updateQuick();
    editor.lang = language()==='none'?'':language();
    page.lang = editor.lang;
    editor.hidden = !editing;
    page.hidden = editing||(currentDocument().book?.format==='pdf'&&originalMode);
    edit.textContent = editing ? tr('Читать') : tr('Редактировать');
    const book=currentDocument().book;
    page.toggleAttribute('data-empty-pdf',book?.format==='pdf'&&!editor.value);
    edit.hidden=!!book;edit.disabled=busy||!!book||(editing&&!editor.value);
    download.textContent=book?tr('Скачать раздел TXT'):tr('Скачать TXT');
    download.disabled=busy||!editor.value;
    clear.disabled=busy||!!book||!editor.value;
    get<HTMLButtonElement>('rename').disabled=busy;
    renderBookNav();
    if (!editing) renderText();
    parallel?.refresh(editing);
    void syncPdf();research.refresh();
  }
  function renderDocuments() {
    if(libraryReadable)tabs?.refresh();
    updateQuick();
    const groups=new Map<string,HTMLOptGroupElement>();
    documents.replaceChildren();
    for(const doc of library.documents){
      if(!doc.book){documents.add(new Option(displayTitle(doc),doc.id));continue;}
      let group=groups.get(doc.book.id);
      if(!group){group=document.createElement('optgroup');group.label=doc.book.title;groups.set(doc.book.id,group);documents.append(group);}
      group.append(new Option(doc.book.number+'. '+doc.book.chapter+(doc.book.totalParts>1?' · '+doc.book.part+'/'+doc.book.totalParts:''),doc.id));
    }
    documents.value = library.active;
    documents.title = [displayTitle(currentDocument()),currentDocument().author,currentDocument().source].filter(Boolean).join(" · ");
  }
  function updateCount() {
    let total = 0;
    for (const _ of editor.value.matchAll(words)) total++;
    const value=document.createElement('span');value.className='pd-value';value.textContent=total.toLocaleString('ru');
    count.replaceChildren(tr('Слов: '),value);
  }
  function applyWidth() {
    workspace.style.setProperty('--reader-width', width.value + '%');
    divider.setAttribute('aria-valuemin',width.min);
    divider.setAttribute('aria-valuemax',width.max);
    divider.setAttribute('aria-valuenow',width.value);
    divider.setAttribute('aria-valuetext',width.value+'%');
  }
  function reflow(change:()=>void){
    // Keep the first visible word in place when reflowing long chapters.
    let anchor:HTMLElement|undefined;
    const top=page.getBoundingClientRect().top;
    if(!page.hidden&&page.clientHeight&&page.scrollTop>0){
      let a=0,b=wordsOnPage.length;
      while(a<b){
        const mid=(a+b)>>>1;
        if(wordsOnPage[mid].getBoundingClientRect().bottom<=top)a=mid+1;else b=mid;
      }
      anchor=wordsOnPage[a];
    }
    // Measure against the viewport of the text, since opening a toolbar can
    // also move that viewport down without changing the text layout.
    const before=anchor?anchor.getBoundingClientRect().top-top:undefined;
    change();
    if(anchor&&before!==undefined)page.scrollTop+=anchor.getBoundingClientRect().top-page.getBoundingClientRect().top-before;
  }
  function applySize(){
    reflow(()=>{
      panel.style.setProperty('--reader-size',size.value+'px');
      appearance.apply();
    });
    updateQuick();
  }
  applyWidth();
  size.oninput = applySize;
  width.oninput = applyWidth;
  function savePreferences() {
    try { readerStorage.setItem(preferencesKey, JSON.stringify({
      size: defaultSize,
      width: width.valueAsNumber,
    })); }
    catch { showError(tr('Не удалось сохранить настройки чтения.')); }
  }
  function saveSize(){
    appearance.save();
    // Existing TXT users also have a default size for unconfigured texts.
    if(!currentDocument().book){defaultSize=size.valueAsNumber;savePreferences();}
  }
  size.onchange=saveSize;
  width.onchange=savePreferences;
  smaller.onclick=()=>{size.stepDown();applySize();saveSize();};
  larger.onclick=()=>{size.stepUp();applySize();saveSize();};
  let drag: {pointer:number;x:number;percent:number;space:number}|undefined;
  function setWidth(percent:number,save=false){
    width.value=String(Math.round(Math.min(Number(width.max),Math.max(Number(width.min),percent))));
    applyWidth();if(save)savePreferences();
  }
  function finishDrag(){
    if(!drag)return;
    const {pointer}=drag;drag=undefined;
    if(divider.hasPointerCapture(pointer))divider.releasePointerCapture(pointer);
    divider.classList.remove('drag');
    document.body.classList.remove('reader-resizing');
    savePreferences();
  }
  divider.addEventListener('pointerdown',event=>{
    if(event.button!==0||!event.isPrimary||divider.hidden)return;
    event.preventDefault();divider.focus({preventScroll:true});
    drag={pointer:event.pointerId,x:event.clientX,percent:Number(width.value),space:workspace.clientWidth};
    divider.setPointerCapture(event.pointerId);
    divider.classList.add('drag');document.body.classList.add('reader-resizing');
  });
  document.addEventListener('pointermove',event=>{
    if(drag?.pointer===event.pointerId)setWidth(drag.percent+(event.clientX-drag.x)*100/drag.space);
  },true);
  for(const type of ['pointerup','pointercancel'] as const)document.addEventListener(type,event=>{
    if(drag?.pointer===event.pointerId)finishDrag();
  },true);
  divider.addEventListener('lostpointercapture',finishDrag);
  window.addEventListener('blur',finishDrag);
  divider.addEventListener('dblclick',()=>setWidth(45,true));
  divider.addEventListener('keydown',event=>{
    const value=Number(width.value);
    if(event.key==='ArrowLeft')setWidth(value-2,true);
    else if(event.key==='ArrowRight')setWidth(value+2,true);
    else if(event.key==='Home')setWidth(45,true);
    else if(event.key==='End')setWidth(Number(width.max),true);
    else return;
    event.preventDefault();
  });
  function renderDivider(){
    divider.hidden=!opened||compact()||workspace.dataset.reader!=='reading';
    if(divider.hidden)finishDrag();
  }
  function restorePosition() {
    if (editing) {
      editor.setSelectionRange(caret, caret);
      editor.scrollTop = editorScroll;
    } else if(originalMode){
      if(pdfViewer?.ready())pdfHost.scrollTo({top:pdfScroll,left:pdfLeft,behavior:'instant'});
    }
    else {page.scrollTop = readingScroll;tools.sync();}
  }
  function setExpanded(value:boolean,quiet=false){
    expanded=value;
    if(!value&&document.fullscreenElement===document.documentElement)void document.exitFullscreen().catch(()=>{});
    reflow(()=>{
      if(import.meta.env.MODE==='desktop'&&import.meta.env.VITE_PLATINUM_NEXT!=='0')panel.toggleAttribute('data-reader-focus',quiet);
      workspace.toggleAttribute('data-reader-expanded',value);
      workspace.toggleAttribute('data-reader-compact',compact());
      renderDivider();
      updateQuick();
    });
    trackPosition();
  }
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&expanded&&workspace.dataset.reader==='reading'&&
      !document.querySelector('dialog[open],body.drawer,[data-reader-settings-open],.reader-notes:not([hidden])')){
      setExpanded(false);
    }
  },true);
  function setView(view: 'off' | 'reading' | 'dictionary') {
    tools.show();
    trackPosition();
    if(shelf&&opened&&workspace.dataset.reader==='reading'&&view!=='reading'){
      saveView();shelf.pause();
    }
    mobile.closeSettings();
    bookTools.close();
    opened = view !== 'off';
    workspace.dataset.reader = view;
    research.grammar.view(view);
    if(view==='off'&&expanded)setExpanded(false);
    panel.hidden = !opened;
    document.body.classList.remove('drawer');
    renderDivider();
    trigger.setAttribute('aria-expanded', String(opened && (view === 'reading' || !compact())));
    trigger.textContent = view === 'dictionary' ? tr('К тексту') : tr('Чтение');
    if (view === 'reading') {restorePosition();void syncPdf();}
    else {research.closeNotes();if(view==='off'){pdfSerial++;pdfKey='';if(pdfViewer){void pdfViewer.close();pdfViewer=undefined;}pdfBlob=undefined;pdfBlobId='';}}
    saveView();
    if(view==='reading')shelf?.tick(true);
  }
  function close() {
    clearTimeout(lookupTimer);
    fileRequest++;
    setView('off');
    resetLookup();
    trigger.focus({preventScroll:true});
    updateHome();
  }
  function showReading() {
    const returning = workspace.dataset.reader === 'dictionary';
    closeProfile();
    setView('reading');
    const currentWord = returning ? wordsOnPage[active] : undefined;
    (editing ? editor : currentWord ?? get('title')).focus({preventScroll:true});
    restorePosition();
    updateHome(true);
  }
  trigger.onclick = () => {
    if (opened && workspace.dataset.reader === 'reading') close();
    else showReading();
  };
  get('close').onclick = close;
  get('dictionary').onclick = () => {
    clearTimeout(lookupTimer);
    setView('dictionary');
    window.scrollTo({top:0, behavior:'instant'});
    trigger.focus({preventScroll:true});
  };
  function resize() {
    tools.show();
    const narrowLayout = compact();
    workspace.toggleAttribute('data-reader-compact', narrowLayout);
    renderDivider();
    if (!narrowLayout && workspace.dataset.reader === 'dictionary') setView('reading');
    else if (opened && workspace.dataset.reader === 'reading') restorePosition();
  }
  narrow.addEventListener('change', resize);
  let lastWidth = workspace.clientWidth;
  new ResizeObserver(() => {
    const width = workspace.clientWidth;
    if (width === lastWidth) return;
    lastWidth = width;
    resize();
  }).observe(workspace);
  resize();
  edit.onclick = () => {
    if(busy||currentDocument().book)return;
    clearTimeout(lookupTimer);
    trackPosition();
    editing = !editing;
    saveText();
    renderMode();
    (editing ? editor : wordsOnPage[active] ?? get('title')).focus({preventScroll:true});
    restorePosition();
    saveView();
  };
  function changed() {
    dirty = true;
    download.disabled = clear.disabled = edit.disabled = !editor.value;
    clearTimeout(textTimer);
    textTimer = window.setTimeout(saveText, 250);
    notice();
  }
  editor.oninput = () => { if(!busy&&!currentDocument().book){changed();updateQuick();trackPosition();} };
  editor.addEventListener('select', trackPosition);
  editor.addEventListener('scroll', trackPosition);
  page.addEventListener('scroll', trackPosition);
  pdfHost.addEventListener('scroll',trackPosition);
  window.addEventListener('pagehide', () => { trackPosition(); saveText(); saveView(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveText(); saveView(); }
  });
  function languageChanged(active:HTMLInputElement){
    if(active.checked)for(const other of Object.values(controls))if(other!==active)other.checked=false;
    clearTimeout(lookupTimer);resetLookup();
    const book=currentDocument().book;if(book)try{readerStorage.setItem('reader-book-language-v1:'+book.id,language());}catch{/* section language remains saved */}
    renderMode();saveView();
  }
  for(const control of Object.values(controls))control.onchange=()=>languageChanged(control);

  function replace(text: string, editMode: boolean) {
    clearTimeout(lookupTimer);
    resetLookup();
    editor.value = text;
    editing = editMode || !editor.value;
    editorScroll = readingScroll = caret = 0;
    wordOffset = -1;
    rendered = undefined;
    changed();
    renderMode();
    (editing ? editor : get('title')).focus({preventScroll:true});
    restorePosition();
    saveText();
    saveView();
  }
  function showError(message: string) {
    error.textContent = message;
    error.hidden = false;
  }
  function saveLibrary(next: ReaderLibrary) {
    try {
      if (!libraryReadable || readerStorage.getItem(libraryKey) !== libraryRaw) {
        showError(tr('Список текстов изменился. Скачайте несохранённый текст и перезагрузите страницу.'));
        return false;
      }
      const raw = JSON.stringify(next);
      readerStorage.setItem(libraryKey, raw);
      libraryRaw = raw;
      library = next;
      renderDocuments();
      updateHome();
      return true;
    } catch {
      showError(tr('Не удалось сохранить список текстов. Проверьте свободное место в хранилище браузера.'));
      return false;
    }
  }
  function flushDocument() {
    trackPosition();
    return saveText() && saveView();
  }
  function showDocument(data: ReturnType<typeof readDocument>) {
    clearTimeout(textTimer);
    clearTimeout(positionTimer);
    clearTimeout(lookupTimer);
    fileRequest++;
    dirty = false;
    textError = '';
    error.hidden = true;
    resetLookup();
    applyDocument(data);
    renderMode();
    updateCount();
    restorePosition();
    saveView();
    if(opened&&(editor.value||currentDocument().book))shelf?.visited(currentDocument());
    updateHome(opened);
  }
  function removeDocumentFiles(id: string) {
    try {
      readerStorage.removeItem(textKey(id));
      readerStorage.removeItem(viewKey(id));
    } catch { showError(tr('Не удалось удалить данные текста из хранилища.')); }
  }
  function newDocument(title: string): ReaderDocument {
    return { id: crypto.randomUUID(), title };
  }
  function addDocument(title: string, text = '',lang=language(),edition?:Edition) {
    if (busy||!flushDocument()) return false;
    const doc = newDocument(title);
    if(edition){doc.author=edition.author;doc.source=edition.source;}
    try {
      if (text) readerStorage.setItem(textKey(doc.id), text);
    } catch {
      showError(tr('Не удалось сохранить новый текст. Проверьте свободное место в хранилище браузера.'));
      return false;
    }
    if (!saveLibrary({ active: doc.id, documents: [...library.documents, doc] })) {
      if (text) removeDocumentFiles(doc.id);
      return false;
    }
    showDocument({ text, state: { editing: !text,...flags(lang) } });
    (editing ? editor : get('title')).focus({preventScroll:true});
    return true;
  }
  async function switchDocument(id:string):Promise<boolean>{
    documents.value=library.active;
    const doc=library.documents.find(d=>d.id===id);
    if(busy||!doc)return false;
    if(id===library.active)return true;
    if(!flushDocument())return false;
    const apply=(data:ReturnType<typeof readDocument>)=>{
      if(!saveLibrary({...library,active:id}))return false;
      showDocument(data);return true;
    };
    if(!doc.book){
      try{return apply(readDocument(id));}catch{showError(tr('Не удалось открыть сохранённый текст.'));return false;}
    }
    const request=++fileRequest;
    setBusy(true);
    try{
      const data=await readImportedDocument(doc);
      return request===fileRequest&&opened?apply(data):false;
    }catch(e){showError(tr('Не удалось открыть раздел книги: ')+String(e));return false;}
    finally{
      setBusy(false);
      // The busy indicator changes the page height while the chapter loads.
      if(library.active===id&&!originalMode){restorePosition();saveView();}
    }
  }
  documents.onchange=()=>switchDocument(documents.value);
  get('add').onclick = async () => {
    const title = (await requestText(tr('Название нового текста'), tr('Текст для чтения')))?.trim().slice(0, 120);
    if (title) addDocument(title);
  };
  function renameDocument(title: string) {
    return saveLibrary({ ...library, documents: library.documents.map(doc =>
      doc.id === library.active ? { ...doc, title } : doc) });
  }
  get('rename').onclick = async () => {
    const doc=currentDocument(),book=doc.book;
    const title=(await requestText(book?tr('Название книги'):tr('Название текста'),book?.title??doc.title))?.trim().slice(0,240);
    if(!title||doc.id!==library.active)return;
    if(book){
      if(saveLibrary({...library,documents:library.documents.map(d=>d.book?.id===book.id?{...d,title:title+' — '+d.book.chapter+(d.book.totalParts>1?' · '+d.book.part+'/'+d.book.totalParts:''),book:{...d.book,title}}:d)})){renderBookNav();research.refresh();error.hidden=true;}
    }else if(title!==doc.title&&renameDocument(title))error.hidden=true;
  };
  get('biblio').onclick = async () => {
    const doc=currentDocument();
    const author=await requestText(tr('Автор'),doc.author??'');if(author===null||doc.id!==library.active)return;
    const book=doc.book;
    const source=await requestText(tr('Источник, издание или библиографическая ссылка'),book?(book.publication??book.sourceName??doc.source?.split(' · ')[0]??''):(doc.source??''));if(source===null||doc.id!==library.active)return;
    const updated=library.documents.map(item=>{
      if(!book)return item.id===doc.id?{...item,author:author.trim(),source:source.trim()}:item;
      if(item.book?.id!==book.id)return item;
      const b=item.book,locator=(b.format==='pdf'?b.chapter:b.path)+(b.totalParts>1?' · часть '+b.part+'/'+b.totalParts:'');
      return {...item,author:author.trim(),source:[source.trim()||b.sourceName,locator].filter(Boolean).join(' · '),book:{...b,publication:source.trim()}};
    });
    if(saveLibrary({...library,documents:updated}))research.refresh();
  };
  get('delete').onclick = async () => {
    if(busy)return;
    const doc=currentDocument(),book=doc.book;
    if(!confirm(book?tr('Удалить книгу «')+book.title+tr('» со всеми разделами? Цитаты сохранятся.'):tr('Удалить текст «')+doc.title+tr('»?')))return;
    const removed=library.documents.filter(d=>book?d.book?.id===book.id:d.id===doc.id);
    const ids=new Set(removed.map(d=>d.id));
    const remaining=library.documents.filter(d=>!ids.has(d.id));
    if(!remaining.length)remaining.push(newDocument(tr('Текст для чтения')));
    const target=remaining[0];
    const apply=async(data:ReturnType<typeof readDocument>)=>{
      if(book)beginBookOperation('delete',book.id,[...ids]);
      if(!saveLibrary({active:target.id,documents:remaining})){if(book)await reconcileBookOperations();return;}
      showDocument(data);
      for(const id of ids)removeDocumentFiles(id);
      appearance.forget(doc);parallel?.forget(doc);
      readerStorage.removeItem(shelfKey+(book?.id??doc.id));
      if(book){bookTools.forget(book.id);try{readerStorage.removeItem('reader-book-language-v1:'+book.id);readerStorage.removeItem('reader-pdf-mode:'+book.id);}catch{/* ignore */}
        await reconcileBookOperations();}
      documents.focus({preventScroll:true});
    };
    setBusy(true);
    const remove=async()=>{if(book)await reconcileBookOperations();await apply(target.book?await readImportedDocument(target):readDocument(target.id));};
    try{if(book)await withBookOperationLock(remove);else await remove();}catch(e){showError(tr('Удаление остановлено: ')+String(e));}finally{setBusy(false);}
  };
  get('import').onclick = () => file.click();
  async function addBook(selected:File,request:number){
    if(busy||!flushDocument())return;
    setBusy(true);
    await withBookOperationLock(async()=>{
    let ids:string[]=[];
    try{
      const pdf=/\.pdf$/i.test(selected.name);
      const cancelled=()=>request!==fileRequest||!opened;
      const book=pdf?await (await import('./reader-pdf')).importPdf(selected,(done,total)=>{importStatus=tr('Извлечение текста PDF: ')+done+' / '+total;notice();},cancelled)
        :await importEpub(selected,()=>{if(cancelled())throw new DOMException(tr('Импорт отменён.'),'AbortError');});
      if(cancelled())return;
      await reconcileBookOperations();
      if(cancelled())return;
      if(libraryRaw===null&&!saveLibrary(library))return;
      const bookId=crypto.randomUUID();
      const docs:ReaderDocument[]=book.parts.map((p,i)=>({
        id:crypto.randomUUID(),title:book.title+' — '+p.title,author:book.author,
        source:selected.name+' · '+(p.page?p.chapter:p.path)+(p.totalParts>1?' · часть '+p.part+'/'+p.totalParts:''),
        book:{id:bookId,title:book.title,chapter:p.chapter,path:p.path,part:p.part,totalParts:p.totalParts,number:i+1,total:book.parts.length,language:book.language,format:book.format??'epub',page:p.page,pageLabel:p.pageLabel,sourceName:selected.name}
      }));
      ids=docs.map(d=>d.id);
      beginBookOperation('import',bookId,ids);
      await putBookSections(docs.map((d,i)=>({id:d.id,bookId,text:book.parts[i].text})),pdf?selected:undefined);
      if(cancelled())return;
      if(!saveLibrary({active:docs[0].id,documents:[...library.documents,...docs]}))return;
      if(pdf)try{readerStorage.setItem('reader-pdf-mode:'+bookId,'original');}catch{/* manual toggle */}
      const lang=bookLanguage(book.language);
      showDocument({text:book.parts[0].text,state:{editing:false,...flags(lang)}});
      if(pdf)await indexPdfNotes(book as ImportedPdf,docs,lang);
      get('title').focus({preventScroll:true});
    }catch(e){if(request===fileRequest&&opened)showError(tr('Не удалось открыть книгу: ')+(e instanceof Error?e.message:String(e)));}
    finally{
      try{await reconcileBookOperations();}catch{showError(tr('Незавершённая операция сохранена в журнале; автоматическая очистка остановлена.'));}
    }
    }).catch(e=>showError(String(e))).finally(()=>setBusy(false));
  }
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (selected&&!busy)await importFile(selected);
  };
  async function importFile(selected:File){
    if(import.meta.env.MODE==='desktop'&&selected.size>100*1024*1024){
      showError(label('Выберите книгу до 100 МиБ.','Choose a book up to 100 MiB.'));
      return;
    }
    const id = ++fileRequest;
    error.hidden = true;
    if(/\.(epub|pdf)$/i.test(selected.name)){await addBook(selected,id);return;}
    try {
      if (!/\.txt$/i.test(selected.name)) throw new Error('Unsupported file');
      const text = decodeReaderText(await selected.arrayBuffer());
      if (id !== fileRequest || !opened) return;
      const title = selected.name.replace(/\.txt$/i, '').trim().slice(0, 120) || tr('Текст для чтения');
      const detected=plainTextLanguage(text);
      if (!editor.value && libraryRaw === null && library.active === 'legacy') {
        if(detected){controls[detected].checked=true;languageChanged(controls[detected]);}
        replace(text, false);
        renameDocument(title);
      } else addDocument(title,text,detected??language());
    } catch {
      if (id === fileRequest && opened) showError(tr('Не удалось открыть файл. Выберите PDF, EPUB без DRM или TXT в UTF-8/UTF-16.'));
    }
  }
  clear.onclick = () => {
    if (busy||currentDocument().book||!confirm(tr('Очистить сохранённый текст?'))) return;
    fileRequest++;
    error.hidden = true;
    replace('', true);
  };
  download.onclick = () => {
    const url = URL.createObjectURL(new Blob([editor.value], {type:'text/plain;charset=utf-8'}));
    const title = currentDocument().title.replace(/[<>:"/\\|?*\p{Cc}]/gu, '_').replace(/[. ]+$/, '');
    Object.assign(document.createElement('a'), {href:url, download:(title || 'slovar-reader') + '.txt'}).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  function openWord(word: HTMLElement) {
    const index = Number(word.dataset.index);
    if (!word.isConnected || wordsOnPage[index] !== word) return;
    select(index);
    trackPosition();
    if (compact()) {
      setView('dictionary');
      trigger.focus({preventScroll:true});
    }
    research.grammar.lookup(wordOffset);
    lookup(word.textContent ?? '',language());
  }
  function target(event: Event) { return (event.target as HTMLElement).closest<HTMLElement>('.reader-word'); }
  page.onclick = event => {
    clearTimeout(lookupTimer);
    const word = target(event);
    if (!word || event.detail > 1 || event.shiftKey || event.ctrlKey || event.metaKey ||
      event.altKey || window.getSelection()?.toString()) return;
    // Let native double-click and drag selection finish before opening an article.
    const show = () => { if (!window.getSelection()?.toString()) openWord(word); };
    // A native touch tap arrives after gesture recognition. Keep the
    // double-click selection window only for mouse input.
    if (event.detail === 0 || (event as PointerEvent).pointerType === 'touch') show();
    else lookupTimer = window.setTimeout(show, 350);
  };
  page.ondblclick = () => clearTimeout(lookupTimer);
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target as Node)) clearTimeout(lookupTimer);
  });
  page.onkeydown = event => {
    const word = target(event);
    if (!word || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const index = Number(word.dataset.index);
    if (event.key === 'Enter' || event.key === ' ') openWord(word);
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      select(index + (event.key === 'ArrowRight' ? 1 : -1), true);
      trackPosition();
    } else return;
    event.preventDefault();
  };
  notice();
  renderDocuments();
  updateCount();
  renderMode();
  workspace.dataset.reader = opened ? 'reading' : 'off';
  panel.hidden = !opened;
  renderDivider();
  trigger.setAttribute('aria-expanded', String(opened));
  if (opened) {
    restorePosition();void syncPdf();
    if (!editing && document.fonts.status !== 'loaded') void document.fonts.ready.then(() => {
      if (opened && !editing && workspace.dataset.reader === 'reading') restorePosition();
    });
  }
  function snapshot(){
    if(busy||!libraryReadable||readerStorage.getItem(libraryKey)!==libraryRaw||!flushDocument())return;
    return structuredClone(library);
  }
  if(import.meta.env.MODE==='desktop'){
    shelf=(await import('./reader-shelf')).attachShelf({
      panel,snapshot,report:showError,
      inView:()=>opened&&!busy&&!editing&&workspace.dataset.reader==='reading'&&
        (originalMode?pdfHost.querySelector('canvas'):editor.value)?currentDocument():undefined,
      async visit(id){
        if(busy||!libraryReadable||readerStorage.getItem(libraryKey)!==libraryRaw)return false;
        showReading();
        if(!await switchDocument(id))return false;
        if(editing&&editor.value){editing=false;renderMode();restorePosition();saveView();}
        return true;
      },
      importFile(){showReading();get('import').click();}
    });
  }
  if(import.meta.env.MODE==='desktop'&&import.meta.env.VITE_PLATINUM_NEXT!=='0'){
    const {attachChapter}=await import('./reader-chapter');
    attachChapter({
      panel,page,snapshot,language,review,report:showError,
      valid:id=>!busy&&opened&&library.active===id&&readerStorage.getItem(libraryKey)===libraryRaw,
      source:()=>editor.value,
      offset(){
        if(editing)return editor.selectionStart;
        const top=page.getBoundingClientRect().top;
        let lo=0,hi=wordsOnPage.length;
        while(lo<hi){
          const mid=(lo+hi)>>>1;
          if(wordsOnPage[mid].getBoundingClientRect().bottom<=top)lo=mid+1;else hi=mid;
        }
        return Number(wordsOnPage[lo]?.dataset.offset??0);
      },
      async visit(id,offset,length){
        if(!await switchDocument(id))return false;
        if(editing&&editor.value){editing=false;renderMode();restorePosition();}
        return offset===undefined||await jumpToOffset(offset,length);
      },
      focusMode(on){
        setExpanded(on,on);
      }
    });
  }
  if(openOnReady&&!opened)showReading();
  else updateHome(opened);
  return {
    snapshot,
    async openShelf(view:'books'|'stats'='books'){shelf?.open(view);},
    async openEdition(edition:Edition,withTranslation=false):Promise<boolean>{
      if(!shelf||!snapshot()||!edition.text.trim())return false;
      const text=edition.text.replace(/\r\n?/g,'\n');
      const match=library.documents.find(d=>!d.book&&d.source===edition.source&&readerStorage.getItem(textKey(d.id))===text);
      showReading();
      const ok=match?await switchDocument(match.id):addDocument(edition.title,text,edition.language,edition);
      if(!ok)return false;
      if(editing&&editor.value){editing=false;renderMode();restorePosition();saveView();}
      shelf.assign(library.active,edition.id);
      if(withTranslation&&edition.translation&&parallel){
        // Keep the paired translation editable. An existing edited copy is
        // never overwritten and reopening an unchanged pair is idempotent.
        const translated=edition.translation.replace(/\r\n?/g,'\n');
        const source=library.active;
        let other=library.documents.find(d=>!d.book&&d.id!==source&&d.source===edition.source&&readerStorage.getItem(textKey(d.id))===translated);
        if(!other){
          if(!addDocument(edition.title+' · RU',translated,'none',edition))return false;
          other=currentDocument();
          if(!await switchDocument(source))return false;
        }
        return parallel.pairWith(other.id);
      }
      return true;
    },
    async openFile(selected:File){
      if(busy)throw Error(tr('Дождитесь завершения импорта.'));
      showReading();
      await importFile(selected);
    },
    coverageLibrary(){
      if(busy||!libraryReadable)return [];
      const seen=new Set<string>();
      return library.documents.flatMap(d=>{const id=d.book?.id??d.id;if(seen.has(id))return [];seen.add(id);return [{id,title:d.book?.title??displayTitle(d),author:d.author,language:d.book?.language}];});
    },
    coverageCurrent(){if(busy||!libraryReadable)return;const d=currentDocument();return {id:d.book?.id??d.id,group:d.book?.path};},
    setCoverageLanguage(id:string,code:string){
      const doc=currentDocument(),lang=bookLanguage(code);
      if(busy||!libraryReadable||id!==(doc.book?.id??doc.id)||lang==='none')return false;
      if(lang!==language()){
        controls[lang].checked=true;languageChanged(controls[lang]);
      }
      return true;
    },
    async coverageBook(id:string,check:()=>void):Promise<CoverageBook>{
      if(busy||!libraryReadable||readerStorage.getItem(libraryKey)!==libraryRaw)throw Error(tr('Библиотека изменилась в другой вкладке. Перезагрузите страницу.'));
      const snapshot=libraryRaw,docs=library.documents.filter(d=>(d.book?.id??d.id)===id).sort((a,b)=>(a.book?.number??0)-(b.book?.number??0));
      if(!docs.length)throw Error(label('Книга недоступна.','Book unavailable.'));
      const first=docs[0],sections:CoverageSection[]=[];
      if(first.book&&(docs.length!==first.book.total||docs.some((d,i)=>d.book?.number!==i+1)))throw Error('Book has missing sections');
      let chars=0;
      for(const d of docs){
        check();if(readerStorage.getItem(libraryKey)!==snapshot)throw Error('Reader library changed');
        const text=d.book?await readBookSection(d.id,d.book.id):d.id===library.active?editor.value:readDocument(d.id).text;
        chars+=text.length;if(chars>20000000)throw Error('Text exceeds 20 million characters');
        const last=sections.at(-1),b=d.book;
        if(b&&b.part>1&&last?.group===b.path){last.parts!.push({id:d.id,start:last.text.length});last.text+=text;}else sections.push({title:b?.chapter??displayTitle(d),id:d.id,group:b?.path,text,parts:[{id:d.id,start:0}]});
      }
      check();if(readerStorage.getItem(libraryKey)!==snapshot)throw Error('Reader library changed');
      const current=docs.some(d=>d.id===library.active);
      const selected=current?language():first.book?readerStorage.getItem('reader-book-language-v1:'+first.book.id):undefined;
      return {title:first.book?.title??displayTitle(first),author:first.author,language:selected&&selected!=='none'?selected:first.book?.language,sections};
    },
    async openDocument(id?:string,offset?:number,quote?:string){
    if(busy||!libraryReadable)return false;
    if(id&&!library.documents.some(d=>d.id===id))return false;
    if(readerStorage.getItem(libraryKey)!==libraryRaw){showReading();showError(tr('Библиотека изменилась в другой вкладке. Перезагрузите страницу.'));return false;}
    showReading();
    const ok=id?await switchDocument(id):true;
    if(quote!==undefined){
      if(!ok||offset===undefined||!quote||editor.value.slice(offset,offset+quote.length)!==quote)return false;
      research.closeNotes();
      if(editing){editing=false;renderMode();}
      const jumped=await jumpToOffset(offset,quote.length);
      saveView();
      return jumped;
    }
    if(ok&&offset!==undefined&&Number.isSafeInteger(offset)&&offset>=0&&offset<=editor.value.length){
      if(originalMode)await jumpToOffset(offset);
      else if(editing){caret=offset;editor.setSelectionRange(offset,offset);editor.focus({preventScroll:true});}
      else{renderText();let i=wordsOnPage.findIndex(w=>Number(w.dataset.offset)+(w.textContent?.length??0)>offset);if(i<0)i=wordsOnPage.length-1;if(i>=0){select(i,true);wordsOnPage[i].scrollIntoView({block:'center'});}}
      trackPosition();saveView();
    }
    return ok;
  }};
}
