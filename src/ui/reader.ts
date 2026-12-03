import './reader.css';
import { attachResearch } from './reader-research';
import { attachMobileReader } from './reader-mobile';
import { decodeReaderText, defaultLibrary, libraryKey, parseReaderLibrary, textKey, viewKey,
  type ReaderDocument, type ReaderLibrary } from './reader-files';

const preferencesKey = 'reader-preferences-v1';
const words = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’‘ʼ\-‐‑][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;

export function attachReader(lookup: (word: string, french: boolean, german: boolean) => void, closeProfile: () => void,
  resetLookup: () => void) {
  const get = <T extends HTMLElement>(id: string) => document.getElementById('reader-' + id) as T;
  const panel = get('panel'), workspace = panel.parentElement!;
  const trigger = get<HTMLButtonElement>('open'), editor = get<HTMLTextAreaElement>('text'), page = get('page');
  const edit = get<HTMLButtonElement>('edit'), file = get<HTMLInputElement>('file');
  const clear = get<HTMLButtonElement>('clear'), download = get<HTMLButtonElement>('export');
  const french = get<HTMLInputElement>('french'), german=get<HTMLInputElement>('german'), saveStatus = get('save'), error = get('error');
  const documents = get<HTMLSelectElement>('document'), count = get('count');
  const size = get<HTMLInputElement>('size'), width = get<HTMLInputElement>('width');
  const divider = get('resizer');
  const narrow = matchMedia('(max-width: 1030px)');
  const compact = () => narrow.matches || workspace.clientWidth < 740;
  let readingScroll = 0, editorScroll = 0, caret = 0, wordOffset = -1;
  let editing = true, opened = false, rendered: string | undefined;
  let textTimer = 0, positionTimer = 0, lookupTimer = 0, fileRequest = 0;
  let dirty = false, textError = '', viewError = '';
  let savedText = '';
  let wordsOnPage: HTMLElement[] = [], active = -1;
  let library = defaultLibrary, libraryRaw: string | null = null;
  let libraryReadable = true;
  const currentDocument = () => library.documents.find(doc => doc.id === library.active)!;
  const research=attachResearch(page,panel.querySelector('.reader-header')!,currentDocument,()=>editor.value,phrase=>{
    clearTimeout(lookupTimer);
    trackPosition();
    if(compact())setView('dictionary');
    lookup(phrase,french.checked,german.checked);
  },showError);
  const mobile=attachMobileReader(panel,research.bar);


  function notice() {
    const text = textError || viewError || (dirty ? 'Сохранение…' : 'Текст хранится в этом браузере.');
    if (saveStatus.textContent !== text) saveStatus.textContent = text;
    saveStatus.toggleAttribute("data-important",!!(textError||viewError||dirty));
  }
  function readDocument(id: string) {
    const text = localStorage.getItem(textKey(id)) ?? '';
    let state: Record<string, unknown> = {};
    try { state = JSON.parse(localStorage.getItem(viewKey(id)) ?? '{}') ?? {}; }
    catch { viewError = 'Не удалось восстановить позицию чтения.'; }
    return { text, state };
  }
  function applyDocument({ text, state }: ReturnType<typeof readDocument>) {
    savedText = text;
    editor.value = text;
    rendered = undefined;
    readingScroll = Math.max(0, Number(state.readingScroll) || 0);
    editorScroll = Math.max(0, Number(state.editorScroll) || 0);
    caret = Math.max(0, Number(state.caret) || 0);
    wordOffset = typeof state.wordOffset === 'number' && Number.isInteger(state.wordOffset) ? state.wordOffset : -1;
    editing = state.editing !== false || !editor.value;
    german.checked=state.german===true;
    french.checked = !german.checked && state.french !== false;
  }
  try {
    libraryRaw = localStorage.getItem(libraryKey);
    library = parseReaderLibrary(libraryRaw);
  } catch {
    libraryReadable = false;
    error.textContent = 'Не удалось восстановить список текстов.';
    error.hidden = false;
  }
  try {
    const { text, state } = readDocument(library.active);
    applyDocument({ text, state });
    opened = state.opened === true;
  } catch {
    textError = 'Не удалось восстановить текст или позицию чтения.';
  }
  function saveText() {
    clearTimeout(textTimer);
    if (!dirty) return true;
    updateCount();
    try {
      const key = textKey(library.active);
      if ((localStorage.getItem(key) ?? '') !== savedText) {
        textError = 'Текст изменился в другой вкладке. Скачайте свои изменения перед перезагрузкой.';
        notice();
        return false;
      }
      localStorage.setItem(key, editor.value);
      savedText = editor.value;
      dirty = false;
      textError = '';
    } catch (reason) {
      textError = reason instanceof DOMException && reason.name === 'QuotaExceededError'
        ? 'Хранилище заполнено. Скачайте текст, чтобы сохранить изменения.'
        : 'Не удалось сохранить текст. Скачайте TXT.';
    }
    notice();
    return !dirty;
  }
  function saveView() {
    clearTimeout(positionTimer);
    try {
      localStorage.setItem(viewKey(library.active), JSON.stringify({
        opened, editing, readingScroll, editorScroll, caret, wordOffset, french:french.checked,german:german.checked,
      }));
      viewError = '';
    } catch {
      viewError = 'Не удалось сохранить позицию чтения.';
    }
    notice();
    return !viewError;
  }
  function trackPosition() {
    if (opened && workspace.dataset.reader !== 'dictionary') {
      if (editing) { editorScroll = editor.scrollTop; caret = editor.selectionStart; }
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
    editor.lang = german.checked?'de':french.checked ? 'fr' : '';
    page.lang = editor.lang;
    editor.hidden = !editing;
    page.hidden = editing;
    edit.textContent = editing ? 'Читать' : 'Редактировать';
    edit.disabled = editing && !editor.value;
    download.disabled = clear.disabled = !editor.value;
    if (!editing) renderText();
    research.refresh();
  }
  function renderDocuments() {
    documents.replaceChildren(...library.documents.map(doc => new Option(doc.title, doc.id)));
    documents.value = library.active;
    documents.title = [currentDocument().title,currentDocument().author,currentDocument().source].filter(Boolean).join(" · ");
  }
  function updateCount() {
    let total = 0;
    for (const _ of editor.value.matchAll(words)) total++;
    count.textContent = 'Слов: ' + total.toLocaleString('ru');
  }
  function applyWidth() {
    workspace.style.setProperty('--reader-width', width.value + '%');
    divider.setAttribute('aria-valuemin',width.min);
    divider.setAttribute('aria-valuemax',width.max);
    divider.setAttribute('aria-valuenow',width.value);
    divider.setAttribute('aria-valuetext',width.value+'%');
  }
  size.value = getComputedStyle(panel).getPropertyValue('--fs').trim().replace(/px$/, '');
  const applySize = () => panel.style.setProperty('--reader-size', size.value + 'px');
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey) ?? '{}');
    if (Number.isFinite(saved?.size)) { size.value = String(saved.size); applySize(); }
    if (Number.isFinite(saved?.width)) width.value = String(saved.width);
  } catch { /* use the default controls */ }
  applyWidth();
  size.oninput = applySize;
  width.oninput = applyWidth;
  function savePreferences() {
    try { localStorage.setItem(preferencesKey, JSON.stringify({
      size: panel.style.getPropertyValue('--reader-size') ? size.valueAsNumber : null,
      width: width.valueAsNumber,
    })); }
    catch { showError('Не удалось сохранить настройки чтения.'); }
  }
  size.onchange = width.onchange = savePreferences;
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
    } else page.scrollTop = readingScroll;
  }
  function setView(view: 'off' | 'reading' | 'dictionary') {
    trackPosition();
    mobile.closeSettings();
    opened = view !== 'off';
    workspace.dataset.reader = view;
    panel.hidden = !opened;
    document.body.classList.remove('drawer');
    renderDivider();
    trigger.setAttribute('aria-expanded', String(opened && (view === 'reading' || !compact())));
    trigger.textContent = view === 'dictionary' ? 'К тексту' : 'Чтение';
    if (view === 'reading') restorePosition();
    else research.closeNotes();
    saveView();
  }
  function close() {
    clearTimeout(lookupTimer);
    fileRequest++;
    setView('off');
    resetLookup();
    trigger.focus({preventScroll:true});
  }
  function showReading() {
    const returning = workspace.dataset.reader === 'dictionary';
    closeProfile();
    setView('reading');
    const currentWord = returning ? wordsOnPage[active] : undefined;
    (editing ? editor : currentWord ?? get('title')).focus({preventScroll:true});
    restorePosition();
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
  editor.oninput = () => { changed(); trackPosition(); };
  editor.addEventListener('select', trackPosition);
  editor.addEventListener('scroll', trackPosition);
  page.addEventListener('scroll', trackPosition);
  window.addEventListener('pagehide', () => { trackPosition(); saveText(); saveView(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saveText(); saveView(); }
  });
  function languageChanged(active:HTMLInputElement,other:HTMLInputElement){
    if(active.checked)other.checked=false;
    clearTimeout(lookupTimer);resetLookup();renderMode();saveView();
  }
  french.onchange=()=>languageChanged(french,german);
  german.onchange=()=>languageChanged(german,french);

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
      if (!libraryReadable || localStorage.getItem(libraryKey) !== libraryRaw) {
        showError('Список текстов изменился. Скачайте несохранённый текст и перезагрузите страницу.');
        return false;
      }
      const raw = JSON.stringify(next);
      localStorage.setItem(libraryKey, raw);
      libraryRaw = raw;
      library = next;
      renderDocuments();
      return true;
    } catch {
      showError('Не удалось сохранить список текстов. Проверьте свободное место в хранилище браузера.');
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
  }
  function removeDocumentFiles(id: string) {
    try {
      localStorage.removeItem(textKey(id));
      localStorage.removeItem(viewKey(id));
    } catch { showError('Не удалось удалить данные текста из хранилища.'); }
  }
  function newDocument(title: string): ReaderDocument {
    return { id: crypto.randomUUID(), title };
  }
  function addDocument(title: string, text = '') {
    if (!flushDocument()) return;
    const doc = newDocument(title);
    try {
      if (text) localStorage.setItem(textKey(doc.id), text);
    } catch {
      showError('Не удалось сохранить новый текст. Проверьте свободное место в хранилище браузера.');
      return;
    }
    if (!saveLibrary({ active: doc.id, documents: [...library.documents, doc] })) {
      if (text) removeDocumentFiles(doc.id);
      return;
    }
    showDocument({ text, state: { editing: !text, french: french.checked,german:german.checked } });
    (editing ? editor : get('title')).focus({preventScroll:true});
  }
  documents.onchange = () => {
    const id = documents.value;
    documents.value = library.active;
    if (id === library.active || !library.documents.some(doc => doc.id === id) || !flushDocument()) return;
    let data: ReturnType<typeof readDocument>;
    try { data = readDocument(id); }
    catch { showError('Не удалось открыть сохранённый текст.'); return; }
    if (saveLibrary({ ...library, active: id })) showDocument(data);
  };
  get('add').onclick = () => {
    const title = prompt('Название нового текста', 'Текст для чтения')?.trim().slice(0, 120);
    if (title) addDocument(title);
  };
  function renameDocument(title: string) {
    return saveLibrary({ ...library, documents: library.documents.map(doc =>
      doc.id === library.active ? { ...doc, title } : doc) });
  }
  get('rename').onclick = () => {
    const title = prompt('Название текста', currentDocument().title)?.trim().slice(0, 120);
    if (title && title !== currentDocument().title && renameDocument(title)) error.hidden = true;
  };
  get('biblio').onclick = () => {
    const doc=currentDocument();
    const author=prompt('Автор',doc.author??'');if(author===null)return;
    const source=prompt('Источник, издание или библиографическая ссылка',doc.source??'');if(source===null)return;
    if(saveLibrary({...library,documents:library.documents.map(item=>item.id===doc.id?{...item,author:author.trim(),source:source.trim()}:item)}))research.refresh();
  };
  get('delete').onclick = () => {
    if (!confirm('Удалить текст «' + currentDocument().title + '»?')) return;
    const id = library.active;
    const remaining = library.documents.filter(doc => doc.id !== id);
    if (!remaining.length) remaining.push(newDocument('Текст для чтения'));
    const next = remaining[0].id;
    let data: ReturnType<typeof readDocument>;
    try { data = readDocument(next); }
    catch { showError('Не удалось открыть следующий текст.'); return; }
    if (!saveLibrary({ active: next, documents: remaining })) return;
    showDocument(data);
    removeDocumentFiles(id);
    documents.focus({preventScroll:true});
  };
  get('import').onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    const id = ++fileRequest;
    error.hidden = true;
    try {
      if (!/\.txt$/i.test(selected.name)) throw new Error('Unsupported file');
      const text = decodeReaderText(await selected.arrayBuffer());
      if (id !== fileRequest || !opened) return;
      const title = selected.name.replace(/\.txt$/i, '').trim().slice(0, 120) || 'Текст для чтения';
      if (!editor.value && libraryRaw === null && library.active === 'legacy') {
        replace(text, false);
        renameDocument(title);
      } else addDocument(title, text);
    } catch {
      if (id === fileRequest && opened) showError('Не удалось открыть файл. Выберите TXT в UTF-8 или UTF-16.');
    }
  };
  clear.onclick = () => {
    if (!confirm('Очистить сохранённый текст?')) return;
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
    lookup(word.textContent ?? '', french.checked,german.checked);
  }
  function target(event: Event) { return (event.target as HTMLElement).closest<HTMLElement>('.reader-word'); }
  page.onclick = event => {
    clearTimeout(lookupTimer);
    const word = target(event);
    if (!word || event.detail > 1 || event.shiftKey || event.ctrlKey || event.metaKey ||
      event.altKey || window.getSelection()?.toString()) return;
    // Let native double-click and drag selection finish before opening an article.
    const show = () => { if (!window.getSelection()?.toString()) openWord(word); };
    if (event.detail === 0) show();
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
    restorePosition();
    if (!editing && document.fonts.status !== 'loaded') void document.fonts.ready.then(() => {
      if (opened && !editing && workspace.dataset.reader === 'reading') restorePosition();
    });
  }
}
